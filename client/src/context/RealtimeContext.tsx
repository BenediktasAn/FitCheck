import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { RealtimeSocket } from "../lib/socket";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";

interface RealtimeValue {
  socket: RealtimeSocket | null;
  connected: boolean;
}

const RealtimeContext = createContext<RealtimeValue>({ socket: null, connected: false });

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { token, user } = useAuth();
  const toast = useToast();
  const [socket, setSocket] = useState<RealtimeSocket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token || !user) return;
    const s = new RealtimeSocket(token);
    const offStatus = s.onStatus(setConnected);
    const offBadge = s.subscribe((m) => {
      if (m.type === "badge") toast("success", `Badge unlocked: ${m.badge.title}`, m.badge.description);
    });
    s.connect();
    setSocket(s);
    return () => {
      offStatus();
      offBadge();
      s.close();
      setSocket(null);
      setConnected(false);
    };
  }, [token, user?.id, toast]);

  return <RealtimeContext.Provider value={{ socket, connected }}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeValue {
  return useContext(RealtimeContext);
}
