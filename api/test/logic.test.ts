import { describe, expect, it } from "vitest";
import { computeStreak, eligibleBadges } from "../src/modules/gamification/logic.js";
import { buildDailyStats, summarize } from "../src/modules/analytics/aggregate.js";
import { buildHighlights } from "../src/modules/reports/highlights.js";
import { startOfWeekUtc } from "../src/lib/dates.js";

describe("computeStreak", () => {
  const today = new Date("2026-11-13T12:00:00Z");
  it("counts consecutive days ending today", () => {
    expect(computeStreak(["2026-11-13", "2026-11-12", "2026-11-11"], today)).toBe(3);
  });
  it("keeps a streak alive when today has no activity yet", () => {
    expect(computeStreak(["2026-11-12", "2026-11-11"], today)).toBe(2);
  });
  it("breaks on gaps", () => {
    expect(computeStreak(["2026-11-13", "2026-11-11"], today)).toBe(1);
    expect(computeStreak([], today)).toBe(0);
  });
});

describe("eligibleBadges", () => {
  it("awards badges once thresholds are met", () => {
    const codes = eligibleBadges({
      breakCount: 1,
      standingCount: 10,
      moodCount: 3,
      maxHydrationInDay: 6,
      hydrationStreak: 2,
      overallStreak: 3,
      totalPoints: 120,
      cleanLongSession: true
    });
    expect(codes).toEqual(expect.arrayContaining(["FIRST_BREAK", "STAND_UP_10", "HYDRATED_DAY", "STREAK_3", "CENTURY", "POSTURE_PRO"]));
    expect(codes).not.toContain("STREAK_7");
    expect(codes).not.toContain("MOOD_TRACKER");
  });
});

describe("buildDailyStats", () => {
  const from = new Date("2026-11-09T00:00:00Z");
  const stats = buildDailyStats(from, 7, {
    sessions: [{ startedAt: new Date("2026-11-09T09:00:00Z"), activeSeconds: 3600, idleSeconds: 600 }],
    moods: [
      { createdAt: new Date("2026-11-09T10:00:00Z"), score: 4 },
      { createdAt: new Date("2026-11-09T15:00:00Z"), score: 2 }
    ],
    sensor: [
      { occurredAt: new Date("2026-11-09T09:30:00Z"), kind: "SLOUCH", distanceCm: null, durationSec: 300 },
      { occurredAt: new Date("2026-11-09T09:31:00Z"), kind: "READING", distanceCm: 50, durationSec: null },
      { occurredAt: new Date("2026-11-09T09:32:00Z"), kind: "READING", distanceCm: 60, durationSec: null },
      { occurredAt: new Date("2026-12-01T09:32:00Z"), kind: "SLOUCH", distanceCm: null, durationSec: 999 }
    ],
    activities: [
      { createdAt: new Date("2026-11-10T09:00:00Z"), kind: "HYDRATION" },
      { createdAt: new Date("2026-11-10T10:00:00Z"), kind: "BREAK" }
    ]
  });

  it("produces one entry per day", () => {
    expect(stats).toHaveLength(7);
    expect(stats[0].date).toBe("2026-11-09");
  });

  it("aggregates per day and ignores out-of-range data", () => {
    expect(stats[0]).toMatchObject({
      activeMinutes: 60,
      idleMinutes: 10,
      averageMood: 3,
      moodCount: 2,
      slouchCount: 1,
      slouchMinutes: 5,
      averageDistanceCm: 55
    });
    expect(stats[1]).toMatchObject({ hydration: 1, breaks: 1, averageMood: null });
  });

  it("summarizes totals with weighted mood", () => {
    const totals = summarize(stats);
    expect(totals).toMatchObject({ activeMinutes: 60, slouchMinutes: 5, slouchCount: 1, averageMood: 3, breaks: 1, hydration: 1 });
  });
});

describe("buildHighlights", () => {
  const totals = { activeMinutes: 600, slouchMinutes: 180, slouchCount: 20, averageMood: 2, breaks: 1, hydration: 3, standing: 0 };
  it("explains an empty week", () => {
    expect(buildHighlights(totals, 0, 0, null)[0]).toMatch(/No work sessions/);
  });
  it("flags heavy slouching, few breaks, low hydration and low mood", () => {
    const h = buildHighlights(totals, 5, 0.3, { activeMinutes: 500, slouchMinutes: 100, averageMood: 3 }).join(" ");
    expect(h).toMatch(/30%/);
    expect(h).toMatch(/fewer breaks/);
    expect(h).toMatch(/logged water 3 times/);
    expect(h).toMatch(/mood was lower/);
    expect(h).toMatch(/80 more minutes slouching/);
  });
});

describe("startOfWeekUtc", () => {
  it("returns Monday", () => {
    expect(startOfWeekUtc(new Date("2026-11-13T12:00:00Z")).toISOString()).toBe("2026-11-09T00:00:00.000Z");
    expect(startOfWeekUtc(new Date("2026-11-15T23:00:00Z")).toISOString()).toBe("2026-11-09T00:00:00.000Z");
  });
});

describe("timezone-aware days", async () => {
  const { dayKey, startOfLocalDay, startOfWeekLocal } = await import("../src/lib/dates.js");
  it("puts early morning in Korea on the local day", () => {
    const kstMorning = new Date("2026-11-12T23:30:00Z");
    expect(dayKey(kstMorning, 540)).toBe("2026-11-13");
    expect(startOfLocalDay(kstMorning, 540).toISOString()).toBe("2026-11-12T15:00:00.000Z");
  });
  it("starts the local week on Monday", () => {
    expect(startOfWeekLocal(new Date("2026-11-15T16:00:00Z"), 540).toISOString()).toBe("2026-11-15T15:00:00.000Z");
  });
});

describe("team anonymization", async () => {
  const { anonymize } = await import("../src/modules/teams/insights.js");
  const day = {
    date: "2026-11-30",
    activeMinutes: 300,
    idleMinutes: 0,
    averageMood: 3.5,
    moodCount: 2,
    slouchCount: 4,
    slouchMinutes: 30,
    averageDistanceCm: 55,
    hydration: 6,
    breaks: 9,
    standing: 3
  };
  it("averages per member", () => {
    const [d] = anonymize([day], 3);
    expect(d).toMatchObject({ averageActiveMinutes: 100, averageSlouchMinutes: 10, averageBreaks: 3 });
  });
  it("hides mood when too few people checked in that day", () => {
    expect(anonymize([day], 3)[0].averageMood).toBeNull();
    expect(anonymize([{ ...day, moodCount: 3 }], 3)[0].averageMood).toBe(3.5);
  });
});
