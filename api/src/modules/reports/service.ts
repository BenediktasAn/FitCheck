import type { Prisma } from "@prisma/client";
import type { WeeklyReportData, WeeklyReportDto } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { addDays, dayKey, startOfWeekLocal } from "../../lib/dates.js";
import { buildDailyStats, summarize } from "../analytics/aggregate.js";
import { loadRawData } from "../analytics/service.js";
import { buildHighlights } from "./highlights.js";
import { mailEnabled, sendWeeklyEmail } from "./mailer.js";

export async function buildWeeklyData(uid: string, weekStart: Date, tz: number): Promise<WeeklyReportData> {
  const weekEnd = addDays(weekStart, 7);
  const raw = await loadRawData(uid, weekStart, weekEnd);
  const days = buildDailyStats(weekStart, 7, raw, tz);
  const totals = summarize(days);
  const prevStart = addDays(weekStart, -7);
  const prevRaw = await loadRawData(uid, prevStart, weekStart);
  const prevTotals = summarize(buildDailyStats(prevStart, 7, prevRaw, tz));
  const previousWeek = prevRaw.sessions.length
    ? { activeMinutes: prevTotals.activeMinutes, slouchMinutes: prevTotals.slouchMinutes, averageMood: prevTotals.averageMood }
    : null;
  const longest = raw.sessions.reduce((max, s) => Math.max(max, s.activeSeconds), 0);
  const slouchShare = totals.activeMinutes > 0 ? Math.min(1, totals.slouchMinutes / totals.activeMinutes) : 0;
  return {
    weekStart: dayKey(weekStart, tz),
    weekEnd: dayKey(addDays(weekStart, 6), tz),
    days,
    totals,
    sessionCount: raw.sessions.length,
    longestSessionMinutes: Math.round(longest / 60),
    slouchShare: Math.round(slouchShare * 1000) / 1000,
    previousWeek,
    highlights: buildHighlights(totals, raw.sessions.length, slouchShare, previousWeek)
  };
}

export function toReportDto(r: { id: string; weekStart: Date; createdAt: Date; data: Prisma.JsonValue }): WeeklyReportDto {
  return { id: r.id, weekStart: dayKey(r.weekStart), createdAt: r.createdAt.toISOString(), data: r.data as unknown as WeeklyReportData };
}

export function weekStartFor(now: Date, tz: number, weeksBack: number): { start: Date; key: Date } {
  const start = addDays(startOfWeekLocal(now, tz), -7 * weeksBack);
  return { start, key: new Date(`${dayKey(start, tz)}T00:00:00Z`) };
}

export async function generateReport(uid: string, weeksBack: number, now = new Date()): Promise<WeeklyReportDto> {
  const { tzOffsetMinutes: tz } = await prisma.user.findUniqueOrThrow({ where: { id: uid }, select: { tzOffsetMinutes: true } });
  const { start, key: weekStart } = weekStartFor(now, tz, weeksBack);
  const data = await buildWeeklyData(uid, start, tz);
  const json = data as unknown as Prisma.InputJsonValue;
  const report = await prisma.weeklyReport.upsert({
    where: { userId_weekStart: { userId: uid, weekStart } },
    create: { userId: uid, weekStart, data: json },
    update: { data: json }
  });
  return toReportDto(report);
}

export async function generateAllPreviousWeek(now = new Date()): Promise<number> {
  const users = await prisma.user.findMany({ select: { id: true, email: true, displayName: true, weeklyEmail: true } });
  let count = 0;
  for (const user of users) {
    try {
      const report = await generateReport(user.id, 1, now);
      count += 1;
      if (user.weeklyEmail && mailEnabled()) {
        await sendWeeklyEmail(user.email, user.displayName, report.data);
        await prisma.weeklyReport.update({ where: { id: report.id }, data: { emailedAt: new Date() } });
      }
    } catch (err) {
      console.error(`Weekly report failed for ${user.id}`, err);
    }
  }
  return count;
}
