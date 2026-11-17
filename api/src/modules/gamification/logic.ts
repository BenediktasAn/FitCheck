import { BADGES, type BadgeCode, type BadgeDto } from "@fitcheck/shared";
import { addDays, dayKey, startOfDayUtc } from "../../lib/dates.js";

export function computeStreak(days: Iterable<string>, today: Date = new Date()): number {
  const set = new Set(days);
  let cursor = startOfDayUtc(today);
  if (!set.has(dayKey(cursor))) cursor = addDays(cursor, -1);
  let streak = 0;
  while (set.has(dayKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export interface BadgeFacts {
  breakCount: number;
  standingCount: number;
  moodCount: number;
  maxHydrationInDay: number;
  hydrationStreak: number;
  overallStreak: number;
  totalPoints: number;
  cleanLongSession: boolean;
}

export function eligibleBadges(f: BadgeFacts): BadgeCode[] {
  const codes: BadgeCode[] = [];
  if (f.breakCount >= 1) codes.push("FIRST_BREAK");
  if (f.maxHydrationInDay >= 6) codes.push("HYDRATED_DAY");
  if (f.hydrationStreak >= 7) codes.push("HYDRATION_STREAK_7");
  if (f.standingCount >= 10) codes.push("STAND_UP_10");
  if (f.overallStreak >= 3) codes.push("STREAK_3");
  if (f.overallStreak >= 7) codes.push("STREAK_7");
  if (f.moodCount >= 10) codes.push("MOOD_TRACKER");
  if (f.cleanLongSession) codes.push("POSTURE_PRO");
  if (f.totalPoints >= 100) codes.push("CENTURY");
  return codes;
}

export function badgeDto(code: string, awardedAt: Date | null): BadgeDto {
  const def = BADGES.find((b) => b.code === code);
  return {
    code,
    title: def?.title ?? code,
    description: def?.description ?? "",
    awardedAt: awardedAt?.toISOString() ?? null
  };
}
