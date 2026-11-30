import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../db.js";
import { decryptOrNull } from "../../lib/crypto.js";
import { HttpError, parse, userId } from "../../lib/http.js";
import { toUserDto } from "../../lib/users.js";
import { removeEmptyTeams } from "../teams/routes.js";

export const accountRouter = Router();

accountRouter.patch("/", async (req, res) => {
  const body = parse(z.object({ displayName: z.string().trim().min(1).max(60) }), req.body);
  const user = await prisma.user.update({ where: { id: userId(req) }, data: body });
  res.json(toUserDto(user));
});

accountRouter.get("/export", async (req, res) => {
  const uid = userId(req);
  const [user, sessions, moods, sensor, activities, badges, chat] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: uid } }),
    prisma.workSession.findMany({ where: { userId: uid } }),
    prisma.moodEntry.findMany({ where: { userId: uid } }),
    prisma.sensorEvent.findMany({ where: { userId: uid } }),
    prisma.activityLog.findMany({ where: { userId: uid } }),
    prisma.userBadge.findMany({ where: { userId: uid } }),
    prisma.chatMessage.findMany({ where: { userId: uid }, orderBy: { createdAt: "asc" } })
  ]);
  res.setHeader("content-disposition", 'attachment; filename="fitcheck-export.json"');
  res.json({
    user: toUserDto(user),
    sessions,
    moods: moods.map((m) => ({ id: m.id, score: m.score, note: decryptOrNull(m.noteEnc), createdAt: m.createdAt })),
    sensorEvents: sensor,
    activities,
    badges,
    chat: chat.map((c) => ({ role: c.role, content: decryptOrNull(c.contentEnc), createdAt: c.createdAt }))
  });
});

accountRouter.delete("/", async (req, res) => {
  const uid = userId(req);
  const { password } = parse(z.object({ password: z.string().min(1) }), req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: uid } });
  if (!(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(403, "Incorrect password");
  await prisma.user.delete({ where: { id: uid } });
  await removeEmptyTeams();
  res.status(204).end();
});
