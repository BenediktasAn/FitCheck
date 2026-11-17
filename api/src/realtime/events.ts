import { Redis } from "ioredis";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { sendToUser } from "./socket.js";

export const EVENTS_CHANNEL = "fitcheck:events";

const eventSchema = z.object({
  type: z.literal("presence"),
  user_id: z.string().uuid(),
  session_id: z.string().uuid().nullable().optional(),
  present: z.boolean()
});

export async function handleEvent(raw: string): Promise<void> {
  let parsed;
  try {
    parsed = eventSchema.safeParse(JSON.parse(raw));
  } catch {
    return;
  }
  if (!parsed.success) return;
  const event = parsed.data;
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
