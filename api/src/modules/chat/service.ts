import type { TipReason } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { decryptOrNull, encrypt } from "../../lib/crypto.js";
import { callMl } from "../../lib/ml.js";
import { startOfLocalDay } from "../../lib/dates.js";

export interface WellnessContext {
  display_name: string;
  mood_score: number | null;
  mood_age_minutes: number | null;
  session_active: boolean;
  session_minutes: number;
  continuous_minutes_hint: number;
  slouch_events_last_hour: number;
  slouch_minutes_today: number;
  breaks_today: number;
  hydration_today: number;
  standing_today: number;
  work_minutes_setting: number;
}

export async function buildContext(uid: string): Promise<WellnessContext> {
  const now = Date.now();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: uid },
    select: { displayName: true, workMinutes: true, tzOffsetMinutes: true }
  });
  const today = startOfLocalDay(new Date(), user.tzOffsetMinutes);
  const [mood, session, slouchHour, slouchToday, activities, lastBreak] = await Promise.all([
    prisma.moodEntry.findFirst({ where: { userId: uid }, orderBy: { createdAt: "desc" } }),
    prisma.workSession.findFirst({ where: { userId: uid, endedAt: null }, orderBy: { startedAt: "desc" } }),
    prisma.sensorEvent.count({ where: { userId: uid, kind: "SLOUCH", occurredAt: { gte: new Date(now - 3600000) } } }),
    prisma.sensorEvent.aggregate({ where: { userId: uid, kind: "SLOUCH", occurredAt: { gte: today } }, _sum: { durationSec: true } }),
    prisma.activityLog.groupBy({ by: ["kind"], where: { userId: uid, createdAt: { gte: today } }, _count: true }),
    prisma.activityLog.findFirst({ where: { userId: uid, kind: "BREAK" }, orderBy: { createdAt: "desc" } })
  ]);
  const counts: Record<string, number> = {};
  for (const a of activities) counts[a.kind] = a._count;
  const sessionMinutes = session ? Math.round(session.activeSeconds / 60) : 0;
  const sinceBreak = session ? Math.round((now - Math.max(session.startedAt.getTime(), lastBreak?.createdAt.getTime() ?? 0)) / 60000) : 0;
  return {
    display_name: user.displayName,
    mood_score: mood?.score ?? null,
    mood_age_minutes: mood ? Math.round((now - mood.createdAt.getTime()) / 60000) : null,
    session_active: Boolean(session),
    session_minutes: sessionMinutes,
    continuous_minutes_hint: Math.min(sinceBreak, sessionMinutes),
    slouch_events_last_hour: slouchHour,
    slouch_minutes_today: Math.round((slouchToday._sum.durationSec ?? 0) / 60),
    breaks_today: counts.BREAK ?? 0,
    hydration_today: counts.HYDRATION ?? 0,
    standing_today: counts.STANDING ?? 0,
    work_minutes_setting: user.workMinutes
  };
}

async function history(uid: string) {
  const recent = await prisma.chatMessage.findMany({ where: { userId: uid }, orderBy: { createdAt: "desc" }, take: 10 });
  return recent
    .reverse()
    .map((m) => ({ role: m.role, content: decryptOrNull(m.contentEnc) ?? "" }))
    .filter((m) => m.content);
}

export async function handleChat(uid: string, text: string): Promise<void> {
  const previous = await history(uid);
  await prisma.chatMessage.create({ data: { userId: uid, role: "user", contentEnc: encrypt(text) } });
  const context = await buildContext(uid);
  await callMl("/chat", { user_id: uid, mode: "chat", message: text, history: previous, context });
}

export async function handleTip(uid: string, reason: TipReason): Promise<void> {
  const context = await buildContext(uid);
  await callMl("/chat", { user_id: uid, mode: "tip", reason, message: null, history: [], context });
}
