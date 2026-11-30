import { Redis } from "ioredis";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { encrypt } from "../lib/crypto.js";
import { sendToUser } from "./socket.js";

export const EVENTS_CHANNEL = "fitcheck:events";

const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("chat.reply"), user_id: z.string().uuid(), content: z.string().min(1).max(4000) }),
  z.object({ type: z.literal("chat.error"), user_id: z.string().uuid(), error: z.string().max(500) }),
  z.object({
    type: z.literal("presence"),
    user_id: z.string().uuid(),
    session_id: z.string().uuid().nullable().optional(),
    present: z.boolean()
  })
]);

export async function handleEvent(raw: string): Promise<void> {
  let parsed;
  try {
    parsed = eventSchema.safeParse(JSON.parse(raw));
  } catch {
    return;
  }
  if (!parsed.success) return;
  const event = parsed.data;
  if (event.type === "chat.reply") {
    const message = await prisma.chatMessage.create({
      data: { userId: event.user_id, role: "assistant", contentEnc: encrypt(event.content) }
    });
    sendToUser(event.user_id, {
      type: "chat.reply",
      message: { id: message.id, role: "assistant", content: event.content, createdAt: message.createdAt.toISOString() }
    });
    return;
  }
  if (event.type === "chat.error") {
    sendToUser(event.user_id, { type: "chat.error", error: event.error });
    return;
  }
  const at = new Date();
  await prisma.presenceEvent.create({
    data: { userId: event.user_id, sessionId: event.session_id ?? null, present: event.present, source: "CAMERA", occurredAt: at }
  });
  sendToUser(event.user_id, { type: "presence", present: event.present, at: at.toISOString() });
}

export function startEventSubscriber(): Redis {
  const sub = new Redis(config.redisUrl, { maxRetriesPerRequest: null });
  sub.on("error", (err) => console.error("Redis subscriber error", err.message));
  sub.subscribe(EVENTS_CHANNEL).catch((err) => console.error("Redis subscribe failed", err));
  sub.on("message", (_channel, message) => {
    handleEvent(message).catch((err) => console.error("Event handling failed", err));
  });
  return sub;
}
