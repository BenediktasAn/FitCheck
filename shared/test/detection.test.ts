import { describe, expect, it } from "vitest";
import { PostureDetector, parseSerialLine, tickClock, median } from "../src/detection.js";

const config = { slouchThresholdCm: 45, slouchDurationSec: 5, presenceMaxCm: 110, absenceGraceSec: 10 };

function run(detector: PostureDetector, readings: (number | null)[], stepMs = 1000, start = 0) {
  const events = [];
  for (let i = 0; i < readings.length; i++) events.push(...detector.feed(readings[i], start + i * stepMs));
  return events;
}

describe("parseSerialLine", () => {
  it("parses valid distance lines", () => {
    expect(parseSerialLine("D:52.3")).toBe(52.3);
    expect(parseSerialLine(" D: 40 \r")).toBe(40);
  });
  it("parses plain centimetre lines from the team sketch", () => {
    expect(parseSerialLine("54.23 cm")).toBe(54.23);
    expect(parseSerialLine("54.23 cm\r")).toBe(54.23);
    expect(parseSerialLine("40")).toBe(40);
  });
  it("treats error lines as no reading", () => {
    expect(parseSerialLine("error")).toBeNull();
    expect(parseSerialLine("0.00 cm")).toBeNull();
  });
  it("rejects timeouts and garbage", () => {
    expect(parseSerialLine("D:-1")).toBeNull();
    expect(parseSerialLine("D:0")).toBeNull();
    expect(parseSerialLine("hello")).toBeNull();
    expect(parseSerialLine("D:900")).toBeNull();
  });
});

describe("median", () => {
  it("handles odd and even lengths", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe("PostureDetector", () => {
  it("reports presence when the user is in range", () => {
    const detector = new PostureDetector(config);
    const events = run(detector, [60]);
    expect(events).toEqual([{ type: "present", at: 0 }]);
  });

  it("detects slouching after the configured duration", () => {
    const detector = new PostureDetector(config);
    const events = run(detector, [60, 40, 40, 40, 40, 40, 40, 40, 40, 40]);
    const start = events.find((e) => e.type === "slouch_start");
    expect(start).toBeDefined();
    expect(start!.at).toBeLessThanOrEqual(10000);
  });

  it("ignores single noisy spikes thanks to median filtering", () => {
    const detector = new PostureDetector(config);
    const events = run(detector, [60, 60, 20, 60, 60, 20, 60, 60, 60, 60, 60]);
    expect(events.some((e) => e.type === "slouch_start")).toBe(false);
  });

  it("ends slouching and reports duration", () => {
    const detector = new PostureDetector(config);
    const readings = [60, ...Array(12).fill(38), 60, 60, 60, 60];
    const events = run(detector, readings);
    const end = events.find((e) => e.type === "slouch_end");
    expect(end).toBeDefined();
    if (end && end.type === "slouch_end") {
      expect(end.durationSec).toBeGreaterThanOrEqual(5);
      expect(end.minDistanceCm).toBe(38);
    }
  });

  it("marks the user absent only after the grace period", () => {
    const detector = new PostureDetector(config);
    const readings = [60, ...Array(8).fill(null), 150];
    const early = run(detector, readings);
    expect(early.some((e) => e.type === "absent")).toBe(false);
    const late = detector.feed(null, 12000);
    expect(late).toEqual([{ type: "absent", at: 12000 }]);
  });

  it("closes an open slouch on reset", () => {
    const detector = new PostureDetector(config);
    run(detector, [40, 40, 40, 40, 40, 40, 40]);
    const events = detector.reset(8000);
    expect(events[0]?.type).toBe("slouch_end");
  });
});

describe("tickClock", () => {
  const settings = { workMinutes: 1, breakMinutes: 1, idleTimeoutSec: 10 };
  const empty = { activeSeconds: 0, idleSeconds: 0, continuousActiveSeconds: 0, awaySeconds: 0 };

  it("signals a break after the work period", () => {
    let clock = empty;
    let due = false;
    for (let i = 0; i < 60; i++) {
      const r = tickClock(clock, true, 1, settings);
      clock = r.clock;
      due = r.breakDue;
    }
    expect(due).toBe(true);
    expect(clock.activeSeconds).toBe(60);
  });

  it("counts idle time after the timeout and auto-registers breaks", () => {
    let clock = { ...empty, continuousActiveSeconds: 30, activeSeconds: 30 };
    let autoBreak = false;
    for (let i = 0; i < 60; i++) {
      const r = tickClock(clock, false, 1, settings);
      clock = r.clock;
      autoBreak = autoBreak || r.autoBreak;
    }
    expect(clock.idleSeconds).toBe(50);
    expect(clock.activeSeconds).toBe(40);
    expect(autoBreak).toBe(true);
    expect(clock.continuousActiveSeconds).toBe(0);
  });
});
