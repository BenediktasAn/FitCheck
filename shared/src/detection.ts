export interface DetectorConfig {
  slouchThresholdCm: number;
  slouchDurationSec: number;
  presenceMaxCm: number;
  absenceGraceSec?: number;
  windowSize?: number;
}

export type DetectorEvent =
  | { type: "slouch_start"; at: number; distanceCm: number }
  | { type: "slouch_end"; at: number; durationSec: number; minDistanceCm: number }
  | { type: "present"; at: number }
  | { type: "absent"; at: number };

export interface DetectorState {
  filteredCm: number | null;
  present: boolean;
  slouching: boolean;
  belowSince: number | null;
}

const SERIAL_FORMATS = [/^\s*D:\s*(-?\d+(?:\.\d+)?)\s*$/i, /^\s*(-?\d+(?:\.\d+)?)\s*(?:cm)?\s*$/i];

export function parseSerialLine(line: string): number | null {
  const match = SERIAL_FORMATS.map((re) => re.exec(line)).find((m) => m !== null);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0 || value > 400) return null;
  return value;
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export class PostureDetector {
  private window: number[] = [];
  private config: Required<DetectorConfig>;
  private state: DetectorState = { filteredCm: null, present: false, slouching: false, belowSince: null };
  private slouchStartedAt: number | null = null;
  private minDistance = Infinity;
  private lastInRangeAt: number | null = null;

  constructor(config: DetectorConfig) {
    this.config = { absenceGraceSec: 10, windowSize: 5, ...config };
  }

  updateConfig(config: Partial<DetectorConfig>): void {
    this.config = { ...this.config, ...config };
  }

  getState(): DetectorState {
    return { ...this.state };
  }

  feed(distanceCm: number | null, at: number): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    const rawInRange = distanceCm !== null && distanceCm <= this.config.presenceMaxCm;
    if (rawInRange) {
      this.window.push(distanceCm);
      if (this.window.length > this.config.windowSize) this.window.shift();
    }
    const filtered = this.window.length > 0 ? median(this.window) : null;
    this.state.filteredCm = filtered;

    const inRange = rawInRange && filtered !== null;
    if (inRange) {
      this.lastInRangeAt = at;
      if (!this.state.present) {
        this.state.present = true;
        events.push({ type: "present", at });
      }
    } else if (this.state.present) {
      const since = this.lastInRangeAt ?? at;
      if ((at - since) / 1000 >= this.config.absenceGraceSec) {
        this.state.present = false;
        events.push({ type: "absent", at });
        this.window = [];
        this.state.filteredCm = null;
      }
    }

    const below = this.state.present && filtered !== null && filtered < this.config.slouchThresholdCm;
    if (below) {
      if (this.state.belowSince === null) this.state.belowSince = at;
      this.minDistance = Math.min(this.minDistance, filtered);
      if (!this.state.slouching && (at - this.state.belowSince) / 1000 >= this.config.slouchDurationSec) {
        this.state.slouching = true;
        this.slouchStartedAt = this.state.belowSince;
        events.push({ type: "slouch_start", at, distanceCm: filtered });
      }
    } else {
      if (this.state.slouching && this.slouchStartedAt !== null) {
        events.push({
          type: "slouch_end",
          at,
          durationSec: Math.round((at - this.slouchStartedAt) / 1000),
          minDistanceCm: Math.round(this.minDistance * 10) / 10
        });
      }
      this.state.slouching = false;
      this.state.belowSince = null;
      this.slouchStartedAt = null;
      this.minDistance = Infinity;
    }
    return events;
  }

  reset(at: number): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    if (this.state.slouching && this.slouchStartedAt !== null) {
      events.push({
        type: "slouch_end",
        at,
        durationSec: Math.round((at - this.slouchStartedAt) / 1000),
        minDistanceCm: Math.round(this.minDistance * 10) / 10
      });
    }
    this.window = [];
    this.state = { filteredCm: null, present: false, slouching: false, belowSince: null };
    this.slouchStartedAt = null;
    this.minDistance = Infinity;
    this.lastInRangeAt = null;
    return events;
  }
}

export interface ActivityClock {
  activeSeconds: number;
  idleSeconds: number;
  continuousActiveSeconds: number;
  awaySeconds: number;
}

export interface ClockTickResult {
  clock: ActivityClock;
  breakDue: boolean;
  autoBreak: boolean;
}

export function tickClock(
  clock: ActivityClock,
  present: boolean,
  elapsedSec: number,
  settings: { workMinutes: number; breakMinutes: number; idleTimeoutSec: number }
): ClockTickResult {
  const next = { ...clock };
  let autoBreak = false;
  if (present) {
    next.activeSeconds += elapsedSec;
    next.continuousActiveSeconds += elapsedSec;
    next.awaySeconds = 0;
  } else {
    next.awaySeconds += elapsedSec;
    if (next.awaySeconds <= settings.idleTimeoutSec) {
      next.activeSeconds += elapsedSec;
    } else {
      next.idleSeconds += elapsedSec;
    }
    if (next.awaySeconds >= settings.breakMinutes * 60 && next.continuousActiveSeconds > 0) {
      next.continuousActiveSeconds = 0;
      autoBreak = true;
    }
  }
  const breakDue = present && next.continuousActiveSeconds >= settings.workMinutes * 60;
  return { clock: next, breakDue, autoBreak };
}
