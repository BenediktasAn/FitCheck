export type ActivityKind = "HYDRATION" | "BREAK" | "STANDING";
export type SessionSource = "SENSOR" | "CAMERA" | "MANUAL";
export type SensorEventKind = "READING" | "SLOUCH" | "CONNECT" | "DISCONNECT";
export type ChatRole = "user" | "assistant";
export type TipReason = "break" | "slouch" | "mood" | "manual";

export interface UserSettings {
  workMinutes: number;
  breakMinutes: number;
  slouchThresholdCm: number;
  slouchDurationSec: number;
  presenceMaxCm: number;
  idleTimeoutSec: number;
  cameraConsent: boolean;
  notificationsEnabled: boolean;
  alertCooldownSec: number;
  weeklyEmail: boolean;
  tzOffsetMinutes: number;
}

export interface UserDto {
  id: string;
  email: string;
  displayName: string;
  teamId: string | null;
  createdAt: string;
  settings: UserSettings;
}

export interface AuthResponse {
  token: string;
  user: UserDto;
}

export interface RegisterRequest {
  email: string;
  password: string;
  displayName: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface WorkSessionDto {
  id: string;
  startedAt: string;
  endedAt: string | null;
  activeSeconds: number;
  idleSeconds: number;
  source: SessionSource;
}

export interface HeartbeatRequest {
  activeDelta: number;
  idleDelta: number;
  source?: SessionSource;
}

export interface MoodEntryDto {
  id: string;
  score: number;
  note: string | null;
  createdAt: string;
}

export interface MoodRequest {
  score: number;
  note?: string;
}

export interface SensorEventInput {
  kind: SensorEventKind;
  distanceCm?: number;
  durationSec?: number;
  occurredAt: string;
  sessionId?: string;
}

export interface SensorBatchRequest {
  events: SensorEventInput[];
}

export interface ActivityDto {
  id: string;
  kind: ActivityKind;
  points: number;
  createdAt: string;
}

export interface BadgeDto {
  code: string;
  title: string;
  description: string;
  awardedAt: string | null;
}

export interface GamificationDto {
  totalPoints: number;
  todayPoints: number;
  streaks: { overall: number; hydration: number; breaks: number; standing: number };
  badges: BadgeDto[];
  todayCounts: Record<ActivityKind, number>;
}

export interface ActivityResponse {
  activity: ActivityDto;
  newBadges: BadgeDto[];
}

export interface DailyStat {
  date: string;
  activeMinutes: number;
  idleMinutes: number;
  averageMood: number | null;
  moodCount: number;
  slouchCount: number;
  slouchMinutes: number;
  averageDistanceCm: number | null;
  hydration: number;
  breaks: number;
  standing: number;
}

export interface DashboardDto {
  days: DailyStat[];
  totals: {
    activeMinutes: number;
    slouchMinutes: number;
    slouchCount: number;
    averageMood: number | null;
    breaks: number;
    hydration: number;
    standing: number;
  };
}

export interface WeeklyReportData {
  weekStart: string;
  weekEnd: string;
  days: DailyStat[];
  totals: DashboardDto["totals"];
  sessionCount: number;
  longestSessionMinutes: number;
  slouchShare: number;
  previousWeek: { activeMinutes: number; slouchMinutes: number; averageMood: number | null } | null;
  highlights: string[];
}

export interface WeeklyReportDto {
  id: string;
  weekStart: string;
  createdAt: string;
  data: WeeklyReportData;
}

export interface ChatMessageDto {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
}

export interface TeamDto {
  id: string;
  name: string;
  joinCode: string;
  memberCount: number;
}

export interface TeamDayDto {
  date: string;
  averageMood: number | null;
  averageActiveMinutes: number;
  averageSlouchMinutes: number;
  averageBreaks: number;
}

export interface TeamInsightsDto {
  available: boolean;
  minimumMembers: number;
  memberCount: number;
  days: TeamDayDto[];
}

export type ClientSocketMessage =
  | { type: "chat"; text: string }
  | { type: "tip"; reason: TipReason }
  | { type: "ping" };

export type ServerSocketMessage =
  | { type: "chat.pending" }
  | { type: "chat.reply"; message: ChatMessageDto }
  | { type: "chat.error"; error: string }
  | { type: "presence"; present: boolean; at: string }
  | { type: "badge"; badge: BadgeDto }
  | { type: "pong" };
