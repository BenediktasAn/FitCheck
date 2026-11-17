import { Router } from "express";
import { z } from "zod";
import type { MoodEntryDto } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { decryptOrNull, encrypt } from "../../lib/crypto.js";
import { parse, userId } from "../../lib/http.js";
import { addDays } from "../../lib/dates.js";
import { evaluateBadges } from "../gamification/service.js";
import { notifyBadges } from "../../realtime/socket.js";

const moodSchema = z.object({
  score: z.number().int().min(1).max(5),
  note: z.string().trim().max(500).optional()
});

export const moodsRouter = Router();

moodsRouter.post("/", async (req, res) => {
  const uid = userId(req);
  const body = parse(moodSchema, req.body);
  const entry = await prisma.moodEntry.create({
    data: { userId: uid, score: body.score, noteEnc: body.note ? encrypt(body.note) : null }
  });
  notifyBadges(uid, await evaluateBadges(uid));
  const dto: MoodEntryDto = { id: entry.id, score: entry.score, note: body.note ?? null, createdAt: entry.createdAt.toISOString() };
  res.status(201).json(dto);
});

moodsRouter.get("/", async (req, res) => {
  const uid = userId(req);
  const query = parse(z.object({ days: z.coerce.number().int().min(1).max(90).default(30) }), req.query);
  const entries = await prisma.moodEntry.findMany({
    where: { userId: uid, createdAt: { gte: addDays(new Date(), -query.days) } },
    orderBy: { createdAt: "desc" }
  });
  const dtos: MoodEntryDto[] = entries.map((e) => ({
    id: e.id,
    score: e.score,
    note: decryptOrNull(e.noteEnc),
    createdAt: e.createdAt.toISOString()
  }));
  res.json(dtos);
});

moodsRouter.get("/latest", async (req, res) => {
  const entry = await prisma.moodEntry.findFirst({ where: { userId: userId(req) }, orderBy: { createdAt: "desc" } });
  res.json(entry ? { id: entry.id, score: entry.score, note: decryptOrNull(entry.noteEnc), createdAt: entry.createdAt.toISOString() } : null);
});
