import type { ActivityKind, DailyStat, DashboardDto } from "@fitcheck/shared";
import { dayKey, dayKeys } from "../../lib/dates.js";

export interface RawData {
  sessions: { startedAt: Date; activeSeconds: number; idleSeconds: number }[];
  moods: { createdAt: Date; score: number }[];
  sensor: { occurredAt: Date; kind: string; distanceCm: number | null; durationSec: number | null }[];
  activities: { createdAt: Date; kind: ActivityKind }[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function buildDailyStats(from: Date, days: number, data: RawData, offset = 0): DailyStat[] {
  const map = new Map<string, DailyStat & { moodSum: number; distSum: number; distCount: number; activeSec: number; idleSec: number; slouchSec: number }>();
  for (const key of dayKeys(from, days, offset)) {
    map.set(key, {
      date: key,
      activeMinutes: 0,
      idleMinutes: 0,
      averageMood: null,
      moodCount: 0,
      slouchCount: 0,
      slouchMinutes: 0,
      averageDistanceCm: null,
      hydration: 0,
      breaks: 0,
      standing: 0,
      moodSum: 0,
      distSum: 0,
      distCount: 0,
      activeSec: 0,
      idleSec: 0,
      slouchSec: 0
    });
  }
  for (const s of data.sessions) {
    const d = map.get(dayKey(s.startedAt, offset));
    if (!d) continue;
    d.activeSec += s.activeSeconds;
    d.idleSec += s.idleSeconds;
  }
  for (const m of data.moods) {
    const d = map.get(dayKey(m.createdAt, offset));
    if (!d) continue;
    d.moodSum += m.score;
    d.moodCount += 1;
  }
  for (const e of data.sensor) {
    const d = map.get(dayKey(e.occurredAt, offset));
    if (!d) continue;
    if (e.kind === "SLOUCH") {
      d.slouchCount += 1;
      d.slouchSec += e.durationSec ?? 0;
    } else if (e.kind === "READING" && e.distanceCm !== null) {
      d.distSum += e.distanceCm;
      d.distCount += 1;
    }
  }
  for (const a of data.activities) {
    const d = map.get(dayKey(a.createdAt, offset));
    if (!d) continue;
    if (a.kind === "HYDRATION") d.hydration += 1;
    if (a.kind === "BREAK") d.breaks += 1;
    if (a.kind === "STANDING") d.standing += 1;
  }
  return [...map.values()].map((d) => ({
    date: d.date,
    activeMinutes: round1(d.activeSec / 60),
    idleMinutes: round1(d.idleSec / 60),
    averageMood: d.moodCount ? round1(d.moodSum / d.moodCount) : null,
    moodCount: d.moodCount,
    slouchCount: d.slouchCount,
    slouchMinutes: round1(d.slouchSec / 60),
    averageDistanceCm: d.distCount ? round1(d.distSum / d.distCount) : null,
    hydration: d.hydration,
    breaks: d.breaks,
    standing: d.standing
  }));
}

export function summarize(days: DailyStat[]): DashboardDto["totals"] {
  let moodSum = 0;
  let moodCount = 0;
  const totals = { activeMinutes: 0, slouchMinutes: 0, slouchCount: 0, averageMood: null as number | null, breaks: 0, hydration: 0, standing: 0 };
  for (const d of days) {
    totals.activeMinutes += d.activeMinutes;
    totals.slouchMinutes += d.slouchMinutes;
    totals.slouchCount += d.slouchCount;
    totals.breaks += d.breaks;
    totals.hydration += d.hydration;
    totals.standing += d.standing;
    if (d.averageMood !== null) {
      moodSum += d.averageMood * d.moodCount;
      moodCount += d.moodCount;
    }
  }
  totals.activeMinutes = round1(totals.activeMinutes);
  totals.slouchMinutes = round1(totals.slouchMinutes);
  totals.averageMood = moodCount ? round1(moodSum / moodCount) : null;
  return totals;
}
