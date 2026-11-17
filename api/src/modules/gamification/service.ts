import { BADGES, MOOD_POINTS, type ActivityKind, type BadgeDto, type GamificationDto } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { addDays, dayKey, startOfLocalDay } from "../../lib/dates.js";
import { badgeDto, computeStreak, eligibleBadges } from "./logic.js";

async function userOffset(uid: string): Promise<number> {
  const user = await prisma.user.findUnique({ where: { id: uid }, select: { tzOffsetMinutes: true } });
  return user?.tzOffsetMinutes ?? 0;
}

async function activityDays(uid: string, tz: number) {
  const since = addDays(new Date(), -120);
  const [activities, moods] = await Promise.all([
    prisma.activityLog.findMany({ where: { userId: uid, createdAt: { gte: since } }, select: { kind: true, createdAt: true } }),
    prisma.moodEntry.findMany({ where: { userId: uid, createdAt: { gte: since } }, select: { createdAt: true } })
  ]);
  const byKind: Record<ActivityKind, Set<string>> = { HYDRATION: new Set(), BREAK: new Set(), STANDING: new Set() };
  const hydrationPerDay = new Map<string, number>();
  const all = new Set<string>();
  for (const a of activities) {
    const key = dayKey(a.createdAt, tz);
    byKind[a.kind].add(key);
    all.add(key);
    if (a.kind === "HYDRATION") hydrationPerDay.set(key, (hydrationPerDay.get(key) ?? 0) + 1);
  }
  for (const m of moods) all.add(dayKey(m.createdAt, tz));
  return { byKind, all, hydrationPerDay };
}

async function totalPoints(uid: string, since?: Date): Promise<number> {
  const where = { userId: uid, ...(since ? { createdAt: { gte: since } } : {}) };
  const [agg, moodCount] = await Promise.all([
    prisma.activityLog.aggregate({ where, _sum: { points: true } }),
    prisma.moodEntry.count({ where })
  ]);
  return (agg._sum.points ?? 0) + moodCount * MOOD_POINTS;
}

async function hasCleanLongSession(uid: string): Promise<boolean> {
  const sessions = await prisma.workSession.findMany({
    where: { userId: uid, endedAt: { not: null }, activeSeconds: { gte: 45 * 60 } },
    orderBy: { startedAt: "desc" },
    take: 10,
    select: { id: true, source: true, _count: { select: { sensorEvents: { where: { kind: "SLOUCH" } } } } }
  });
  return sessions.some((s) => s.source === "SENSOR" && s._count.sensorEvents === 0);
}

export async function evaluateBadges(uid: string): Promise<BadgeDto[]> {
  const tz = await userOffset(uid);
  const today = new Date(`${dayKey(new Date(), tz)}T12:00:00Z`);
  const [days, points, breakCount, standingCount, moodCount, clean, owned] = await Promise.all([
    activityDays(uid, tz),
    totalPoints(uid),
    prisma.activityLog.count({ where: { userId: uid, kind: "BREAK" } }),
    prisma.activityLog.count({ where: { userId: uid, kind: "STANDING" } }),
    prisma.moodEntry.count({ where: { userId: uid } }),
    hasCleanLongSession(uid),
    prisma.userBadge.findMany({ where: { userId: uid }, select: { code: true } })
  ]);
  const ownedCodes = new Set(owned.map((b) => b.code));
  const codes = eligibleBadges({
    breakCount,
    standingCount,
    moodCount,
    maxHydrationInDay: Math.max(0, ...days.hydrationPerDay.values()),
    hydrationStreak: computeStreak(days.byKind.HYDRATION, today),
    overallStreak: computeStreak(days.all, today),
    totalPoints: points,
    cleanLongSession: clean
  }).filter((c) => !ownedCodes.has(c));
  const awarded: BadgeDto[] = [];
  for (const code of codes) {
    const badge = await prisma.userBadge.upsert({
      where: { userId_code: { userId: uid, code } },
      create: { userId: uid, code },
      update: {}
    });
    awarded.push(badgeDto(code, badge.awardedAt));
  }
  return awarded;
}

export async function getGamification(uid: string): Promise<GamificationDto> {
  const tz = await userOffset(uid);
  const today = startOfLocalDay(new Date(), tz);
  const todayNoon = new Date(`${dayKey(new Date(), tz)}T12:00:00Z`);
  const [days, total, todayTotal, owned, todayActivities] = await Promise.all([
    activityDays(uid, tz),
    totalPoints(uid),
    totalPoints(uid, today),
    prisma.userBadge.findMany({ where: { userId: uid } }),
    prisma.activityLog.groupBy({ by: ["kind"], where: { userId: uid, createdAt: { gte: today } }, _count: true })
  ]);
  const ownedMap = new Map(owned.map((b) => [b.code, b.awardedAt]));
  const todayCounts: Record<ActivityKind, number> = { HYDRATION: 0, BREAK: 0, STANDING: 0 };
  for (const row of todayActivities) todayCounts[row.kind] = row._count;
  return {
    totalPoints: total,
    todayPoints: todayTotal,
    streaks: {
      overall: computeStreak(days.all, todayNoon),
      hydration: computeStreak(days.byKind.HYDRATION, todayNoon),
      breaks: computeStreak(days.byKind.BREAK, todayNoon),
      standing: computeStreak(days.byKind.STANDING, todayNoon)
    },
    badges: BADGES.map((b) => badgeDto(b.code, ownedMap.get(b.code) ?? null)),
    todayCounts
  };
}
