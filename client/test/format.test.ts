import { describe, expect, it } from "vitest";
import { formatDuration, formatMinutes } from "../src/lib/format";

describe("formatDuration", () => {
  it("formats minutes and seconds", () => {
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(0)).toBe("0:00");
  });
  it("formats hours", () => {
    expect(formatDuration(3725)).toBe("1h 02m");
  });
});

describe("formatMinutes", () => {
  it("formats short and long durations", () => {
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(60)).toBe("1h");
    expect(formatMinutes(95)).toBe("1h 35m");
  });
});
