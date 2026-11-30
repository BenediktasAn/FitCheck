import type {
  ActivityDto,
  ActivityKind,
  ActivityResponse,
  AuthResponse,
  ChatMessageDto,
  DashboardDto,
  GamificationDto,
  HeartbeatRequest,
  LoginRequest,
  MoodEntryDto,
  MoodRequest,
  RegisterRequest,
  SensorEventInput,
  SessionSource,
  TeamDto,
  TeamInsightsDto,
  UserDto,
  UserSettings,
  WeeklyReportDto,
  WorkSessionDto
} from "@fitcheck/shared";

const TOKEN_KEY = "fitcheck.token";

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: { path: string; message: string }[]) {
    super(message);
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function onUnauthorized(handler: () => void): void {
  unauthorizedHandler = handler;
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    return;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection.");
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token && unauthorizedHandler) unauthorizedHandler();
    throw new ApiError(response.status, data.error ?? "Request failed", data.details);
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.details?.length) return err.details.map((d) => d.message).join(". ");
    return err.message;
  }
  return err instanceof Error ? err.message : "Something went wrong";
}

export const api = {
  register: (body: RegisterRequest) => request<AuthResponse>("POST", "/auth/register", body),
  login: (body: LoginRequest) => request<AuthResponse>("POST", "/auth/login", body),
  me: () => request<UserDto>("GET", "/auth/me"),

  getSettings: () => request<UserSettings>("GET", "/settings"),
  updateSettings: (body: Partial<UserSettings>) => request<UserSettings>("PUT", "/settings", body),

  activeSession: () => request<WorkSessionDto | null>("GET", "/sessions/active"),
  listSessions: (days = 7) => request<WorkSessionDto[]>("GET", `/sessions?days=${days}`),
  startSession: (source: SessionSource) => request<WorkSessionDto>("POST", "/sessions/start", { source }),
  heartbeat: (id: string, body: HeartbeatRequest) => request<WorkSessionDto>("POST", `/sessions/${id}/heartbeat`, body),
  stopSession: (id: string, body: Partial<HeartbeatRequest>) => request<WorkSessionDto>("POST", `/sessions/${id}/stop`, body),

  addMood: (body: MoodRequest) => request<MoodEntryDto>("POST", "/moods", body),
  listMoods: (days = 30) => request<MoodEntryDto[]>("GET", `/moods?days=${days}`),
  latestMood: () => request<MoodEntryDto | null>("GET", "/moods/latest"),

  sendSensorEvents: (events: SensorEventInput[]) => request<{ stored: number }>("POST", "/sensor/events", { events }),
  sendFrame: (image: string, sessionId?: string) => request<{ taskId: string }>("POST", "/presence/frame", { image, sessionId }),

  logActivity: (kind: ActivityKind) => request<ActivityResponse>("POST", "/activities", { kind }),
  listActivities: () => request<ActivityDto[]>("GET", "/activities"),
  gamification: () => request<GamificationDto>("GET", "/gamification"),

  dashboard: (days = 7) => request<DashboardDto>("GET", `/dashboard?days=${days}`),
  reports: () => request<WeeklyReportDto[]>("GET", "/reports"),
  generateReport: (week: "current" | "previous") => request<WeeklyReportDto>("POST", "/reports/generate", { week }),

  chatHistory: () => request<ChatMessageDto[]>("GET", "/chat/messages"),
  clearChat: () => request<void>("DELETE", "/chat/messages"),

  myTeam: () => request<TeamDto | null>("GET", "/teams/me"),
  createTeam: (name: string) => request<TeamDto>("POST", "/teams", { name }),
  joinTeam: (code: string) => request<TeamDto>("POST", "/teams/join", { code }),
  leaveTeam: () => request<void>("POST", "/teams/leave"),
  teamInsights: () => request<TeamInsightsDto>("GET", "/teams/me/insights"),

  updateProfile: (displayName: string) => request<UserDto>("PATCH", "/account", { displayName }),
  exportData: () => request<unknown>("GET", "/account/export"),
  deleteAccount: (password: string) => request<void>("DELETE", "/account", { password })
};
