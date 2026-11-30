import { TEAM_MIN_MEMBERS, type DailyStat, type TeamDayDto } from "@fitcheck/shared";

const round1 = (n: number) => Math.round(n * 10) / 10;

export function anonymize(days: DailyStat[], memberCount: number): TeamDayDto[] {
  return days.map((d) => ({
    date: d.date,
    averageMood: d.moodCount >= TEAM_MIN_MEMBERS ? d.averageMood : null,
    averageActiveMinutes: round1(d.activeMinutes / memberCount),
    averageSlouchMinutes: round1(d.slouchMinutes / memberCount),
    averageBreaks: round1(d.breaks / memberCount)
  }));
}
