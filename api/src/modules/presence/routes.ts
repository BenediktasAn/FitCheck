import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { HttpError, parse, userId } from "../../lib/http.js";
import { callMl } from "../../lib/ml.js";

const frameSchema = z.object({
  image: z
    .string()
    .max(600_000)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Image must be a base64 data URL"),
  sessionId: z.string().uuid().optional()
});

const manualSchema = z.object({ present: z.boolean(), sessionId: z.string().uuid().optional() });

export const presenceRouter = Router();

presenceRouter.post("/frame", async (req, res) => {
  const uid = userId(req);
  const body = parse(frameSchema, req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: uid }, select: { cameraConsent: true } });
  if (!user.cameraConsent) throw new HttpError(403, "Camera use is turned off in your settings");
  if (body.sessionId) {
    const owned = await prisma.workSession.count({ where: { id: body.sessionId, userId: uid } });
    if (!owned) throw new HttpError(403, "Unknown session");
  }
  const result = await callMl<{ task_id: string }>("/presence", {
    user_id: uid,
    session_id: body.sessionId ?? null,
    image: body.image
  });
  res.status(202).json({ taskId: result.task_id });
});

presenceRouter.post("/", async (req, res) => {
  const uid = userId(req);
  const body = parse(manualSchema, req.body);
  if (body.sessionId) {
    const owned = await prisma.workSession.count({ where: { id: body.sessionId, userId: uid } });
    if (!owned) throw new HttpError(403, "Unknown session");
  }
  await prisma.presenceEvent.create({
    data: { userId: uid, sessionId: body.sessionId ?? null, present: body.present, source: "SENSOR" }
  });
  res.status(201).json({ ok: true });
});
