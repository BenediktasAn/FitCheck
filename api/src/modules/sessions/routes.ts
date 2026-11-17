import { Router } from "express";
import { z } from "zod";
import type { WorkSession } from "@prisma/client";
import type { WorkSessionDto } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { HttpError, parse, userId } from "../../lib/http.js";
import { addDays } from "../../lib/dates.js";
import { evaluateBadges } from "../gamification/service.js";
import { notifyBadges } from "../../realtime/socket.js";

const sourceSchema = z.enum(["SENSOR", "CAMERA", "MANUAL"]);

const heartbeatSchema = z.object({
  activeDelta: z.number().int().min(0).max(600),
  idleDelta: z.number().int().min(0).max(600),
  source: sourceSchema.optional()
});

const STALE_AFTER_MS = 15 * 60 * 1000;

export function toSessionDto(s: WorkSession): WorkSessionDto {
  return {
    id: s.id,
    startedAt: s.startedAt.toISOString(),
    endedAt: s.endedAt?.toISOString() ?? null,
    activeSeconds: s.activeSeconds,
    idleSeconds: s.idleSeconds,
    source: s.source
  };
}

async function closeStale(uid: string): Promise<void> {
  const open = await prisma.workSession.findMany({ where: { userId: uid, endedAt: null } });
  const now = Date.now();
  for (const s of open) {
    if (now - s.lastBeatAt.getTime() > STALE_AFTER_MS) {
      await prisma.workSession.update({ where: { id: s.id }, data: { endedAt: s.lastBeatAt } });
    }
  }
}

async function findOwned(uid: string, id: string): Promise<WorkSession> {
  const session = await prisma.workSession.findFirst({ where: { id, userId: uid } });
  if (!session) throw new HttpError(404, "Session not found");
  return session;
}

export const sessionsRouter = Router();

sessionsRouter.get("/active", async (req, res) => {
  const uid = userId(req);
  await closeStale(uid);
  const session = await prisma.workSession.findFirst({ where: { userId: uid, endedAt: null }, orderBy: { startedAt: "desc" } });
  res.json(session ? toSessionDto(session) : null);
});

sessionsRouter.get("/", async (req, res) => {
  const uid = userId(req);
  const query = parse(z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }), req.query);
  const sessions = await prisma.workSession.findMany({
    where: { userId: uid, startedAt: { gte: addDays(new Date(), -query.days) } },
    orderBy: { startedAt: "desc" }
  });
  res.json(sessions.map(toSessionDto));
});

sessionsRouter.post("/start", async (req, res) => {
  const uid = userId(req);
  const body = parse(z.object({ source: sourceSchema.default("SENSOR") }), req.body ?? {});
  await closeStale(uid);
  const existing = await prisma.workSession.findFirst({ where: { userId: uid, endedAt: null } });
  if (existing) {
    res.json(toSessionDto(existing));
    return;
  }
  const session = await prisma.workSession.create({ data: { userId: uid, source: body.source } });
  res.status(201).json(toSessionDto(session));
});

sessionsRouter.post("/:id/heartbeat", async (req, res) => {
  const uid = userId(req);
  const body = parse(heartbeatSchema, req.body);
  const session = await findOwned(uid, String(req.params.id));
  if (session.endedAt) throw new HttpError(409, "Session already ended");
  const updated = await prisma.workSession.update({
    where: { id: session.id },
    data: {
      activeSeconds: { increment: body.activeDelta },
      idleSeconds: { increment: body.idleDelta },
      lastBeatAt: new Date(),
      ...(body.source ? { source: body.source } : {})
    }
  });
  res.json(toSessionDto(updated));
});

sessionsRouter.post("/:id/stop", async (req, res) => {
  const uid = userId(req);
  const body = parse(heartbeatSchema.partial(), req.body ?? {});
  const session = await findOwned(uid, String(req.params.id));
  if (session.endedAt) {
    res.json(toSessionDto(session));
    return;
  }
  const updated = await prisma.workSession.update({
    where: { id: session.id },
    data: {
      endedAt: new Date(),
      lastBeatAt: new Date(),
      activeSeconds: { increment: body.activeDelta ?? 0 },
      idleSeconds: { increment: body.idleDelta ?? 0 }
    }
  });
  const badges = await evaluateBadges(uid);
  notifyBadges(uid, badges);
  res.json(toSessionDto(updated));
});
