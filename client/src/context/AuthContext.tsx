import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { LoginRequest, RegisterRequest, UserDto, UserSettings } from "@fitcheck/shared";
import { api, getToken, onUnauthorized, setToken } from "../lib/api";

interface AuthValue {
  user: UserDto | null;
  token: string | null;
  loading: boolean;
  login: (body: LoginRequest) => Promise<void>;
  register: (body: RegisterRequest) => Promise<void>;
  logout: () => void;
  updateSettings: (patch: Partial<UserSettings>) => Promise<UserSettings>;
  setUser: (user: UserDto) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

function localOffset(): number {
  return -new Date().getTimezoneOffset();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getToken());
  const [user, setUser] = useState<UserDto | null>(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  const logout = useCallback(() => {
    setToken(null);
    setTokenState(null);
    setUser(null);
  }, []);

  useEffect(() => onUnauthorized(logout), [logout]);

  const syncTimezone = useCallback(async (u: UserDto) => {
    const offset = localOffset();
    if (u.settings.tzOffsetMinutes === offset) return u;
    const settings = await api.updateSettings({ tzOffsetMinutes: offset });
    return { ...u, settings };
  }, []);

  const refresh = useCallback(async () => {
    const me = await api.me();
    setUser(await syncTimezone(me));
  }, [syncTimezone]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    api
      .me()
      .then(syncTimezone)
      .then((u) => !cancelled && setUser(u))
      .catch(() => !cancelled && logout())
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [token, logout, syncTimezone]);

  const accept = useCallback(
    async (res: { token: string; user: UserDto }) => {
      setToken(res.token);
      setTokenState(res.token);
      setUser(await syncTimezone(res.user));
    },
    [syncTimezone]
  );

  const login = useCallback(async (body: LoginRequest) => accept(await api.login(body)), [accept]);
  const register = useCallback(async (body: RegisterRequest) => accept(await api.register(body)), [accept]);

  const updateSettings = useCallback(async (patch: Partial<UserSettings>) => {
    const settings = await api.updateSettings(patch);
    setUser((u) => (u ? { ...u, settings } : u));
    return settings;
  }, []);

  const value = useMemo(
    () => ({ user, token, loading, login, register, logout, updateSettings, setUser, refresh }),
    [user, token, loading, login, register, logout, updateSettings, refresh]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function useUser(): UserDto {
  const { user } = useAuth();
  if (!user) throw new Error("No user");
  return user;
}
