import type { ActivityKind, UserSettings } from "./types.js";

export const DEFAULT_SETTINGS: UserSettings = {
  workMinutes: 50,
  breakMinutes: 10,
  slouchThresholdCm: 45,
  slouchDurationSec: 5,
  presenceMaxCm: 110,
  idleTimeoutSec: 60,
  cameraConsent: false,
  notificationsEnabled: true,
  alertCooldownSec: 300,
  weeklyEmail: false,
  tzOffsetMinutes: 0
};

export const SETTINGS_LIMITS: Record<keyof Omit<UserSettings, "cameraConsent" | "notificationsEnabled" | "weeklyEmail">, [number, number]> = {
  workMinutes: [15, 120],
  breakMinutes: [2, 30],
  slouchThresholdCm: [20, 80],
  slouchDurationSec: [2, 8],
  presenceMaxCm: [60, 200],
  idleTimeoutSec: [15, 600],
  alertCooldownSec: [30, 1800],
  tzOffsetMinutes: [-720, 840]
};

export const ACTIVITY_POINTS: Record<ActivityKind, number> = {
  HYDRATION: 5,
  BREAK: 10,
  STANDING: 10
};

export const MOOD_POINTS = 3;

export const MOOD_LABELS: Record<number, string> = {
  1: "Very low",
  2: "Low",
  3: "Okay",
  4: "Good",
  5: "Great"
};

export const BADGES = [
  { code: "FIRST_BREAK", title: "First Step Away", description: "Took your first break." },
  { code: "HYDRATED_DAY", title: "Well Watered", description: "Logged water 6 times in one day." },
  { code: "HYDRATION_STREAK_7", title: "Hydration Habit", description: "Logged water 7 days in a row." },
  { code: "STAND_UP_10", title: "Stand Up Citizen", description: "Logged 10 standing intervals." },
  { code: "STREAK_3", title: "On a Roll", description: "Stayed active 3 days in a row." },
  { code: "STREAK_7", title: "Week Warrior", description: "Stayed active 7 days in a row." },
  { code: "MOOD_TRACKER", title: "Self Aware", description: "Completed 10 mood check-ins." },
  { code: "POSTURE_PRO", title: "Posture Pro", description: "Finished a 45+ minute session without slouching." },
  { code: "CENTURY", title: "Centurion", description: "Earned 100 points." }
] as const;

export type BadgeCode = (typeof BADGES)[number]["code"];

export const TEAM_MIN_MEMBERS = 3;
export const RETENTION_DAYS = 90;
export const SENSOR_SAMPLE_INTERVAL_SEC = 30;
