import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import type { BadgeDto, ServerSocketMessage } from "@fitcheck/shared";
import { verifyToken } from "../middleware/auth.js";

const clients = new Map<string, Set<WebSocket>>();

export function sendToUser(uid: string, message: ServerSocketMessage): void {
  const set = clients.get(uid);
  if (!set) return;
  const payload = JSON.stringify(message);
  for (const ws of set) if (ws.readyState === WebSocket.OPEN) ws.send(payload);
}

export function notifyBadges(uid: string, badges: BadgeDto[]): void {
  for (const badge of badges) sendToUser(uid, { type: "badge", badge });
}

export function attachSocketServer(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 4 * 1024 });
  wss.on("connection", (ws, req) => {
    const url = new URL(req.url ?? "", "http://localhost");
    let uid: string;
    try {
      uid = verifyToken(url.searchParams.get("token") ?? "");
    } catch {
      ws.close(4401, "Unauthorized");
      return;
    }
    const set = clients.get(uid) ?? new Set();
    set.add(ws);
    clients.set(uid, set);
    let alive = true;
    ws.on("pong", () => (alive = true));
    const heartbeat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 30000);

    ws.on("message", (raw) => {
      try {
        if (JSON.parse(raw.toString())?.type === "ping") ws.send(JSON.stringify({ type: "pong" } satisfies ServerSocketMessage));
      } catch {
        return;
      }
    });

    ws.on("close", () => {
      clearInterval(heartbeat);
      set.delete(ws);
      if (set.size === 0) clients.delete(uid);
    });
  });
  return wss;
}
