import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { z } from "zod";
import type { BadgeDto, ServerSocketMessage } from "@fitcheck/shared";
import { verifyToken } from "../middleware/auth.js";
import { handleChat, handleTip } from "../modules/chat/service.js";

const messageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("chat"), text: z.string().trim().min(1).max(1000) }),
  z.object({ type: z.literal("tip"), reason: z.enum(["break", "slouch", "mood", "manual"]) }),
  z.object({ type: z.literal("ping") })
]);

const MIN_MESSAGE_GAP_MS = 1500;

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
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16 * 1024 });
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

    let lastMessageAt = 0;
    const reply = (message: ServerSocketMessage) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(message));

    ws.on("message", async (raw) => {
      let parsed;
      try {
        parsed = messageSchema.safeParse(JSON.parse(raw.toString()));
      } catch {
        return;
      }
      if (!parsed.success) return;
      const msg = parsed.data;
      if (msg.type === "ping") {
        reply({ type: "pong" });
        return;
      }
      const now = Date.now();
      if (now - lastMessageAt < MIN_MESSAGE_GAP_MS) {
        reply({ type: "chat.error", error: "You're sending messages too quickly." });
        return;
      }
      lastMessageAt = now;
      sendToUser(uid, { type: "chat.pending" });
      try {
        if (msg.type === "chat") await handleChat(uid, msg.text);
        else await handleTip(uid, msg.reason);
      } catch (err) {
        reply({ type: "chat.error", error: err instanceof Error ? err.message : "Something went wrong" });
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
