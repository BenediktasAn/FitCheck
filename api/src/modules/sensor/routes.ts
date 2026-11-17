import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { HttpError, parse, userId } from "../../lib/http.js";

const eventSchema = z.object({
  kind: z.enum(["READING", "SLOUCH", "CONNECT", "DISCONNECT"]),
  distanceCm: z.number().min(0).max(500).optional(),
  durationSec: z.number().int().min(0).max(86400).optional(),
  occurredAt: z.string().datetime(),
  sessionId: z.string().uuid().optional()
});

const batchSchema = z.object({ events: z.array(eventSchema).min(1).max(500) });

export const sensorRouter = Router();

sensorRouter.post("/events", async (req, res) => {
  const uid = userId(req);
  const { events } = parse(batchSchema, req.body);
  const sessionIds = [...new Set(events.map((e) => e.sessionId).filter((id): id is string => Boolean(id)))];
  if (sessionIds.length > 0) {
    const owned = await prisma.workSession.count({ where: { id: { in: sessionIds }, userId: uid } });
    if (owned !== sessionIds.length) throw new HttpError(403, "Unknown session");
  }
  const now = Date.now();
  const result = await prisma.sensorEvent.createMany({
    data: events
      .filter((e) => Math.abs(new Date(e.occurredAt).getTime() - now) < 7 * 86400000)
      .map((e) => ({
        userId: uid,
        sessionId: e.sessionId ?? null,
        kind: e.kind,
        distanceCm: e.distanceCm ?? null,
        durationSec: e.durationSec ?? null,
        occurredAt: new Date(e.occurredAt)
      }))
  });
  res.status(201).json({ stored: result.count });
});

sensorRouter.get("/recent", async (req, res) => {
  const uid = userId(req);
  const query = parse(z.object({ minutes: z.coerce.number().int().min(1).max(1440).default(60) }), req.query);
  const events = await prisma.sensorEvent.findMany({
    where: { userId: uid, occurredAt: { gte: new Date(Date.now() - query.minutes * 60000) } },
    orderBy: { occurredAt: "asc" }
  });
  res.json(
    events.map((e) => ({
      kind: e.kind,
      distanceCm: e.distanceCm,
      durationSec: e.durationSec,
      occurredAt: e.occurredAt.toISOString()
    }))
  );
});
