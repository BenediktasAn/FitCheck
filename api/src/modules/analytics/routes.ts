import { Router } from "express";
import { z } from "zod";
import type { DashboardDto } from "@fitcheck/shared";
import { parse, userId } from "../../lib/http.js";
import { addDays, startOfLocalDay } from "../../lib/dates.js";
import { prisma } from "../../db.js";
import { buildDailyStats, summarize } from "./aggregate.js";
import { loadRawData } from "./service.js";

export const dashboardRouter = Router();

dashboardRouter.get("/", async (req, res) => {
  const uid = userId(req);
  const { days } = parse(z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }), req.query);
  const { tzOffsetMinutes: tz } = await prisma.user.findUniqueOrThrow({ where: { id: uid }, select: { tzOffsetMinutes: true } });
  const today = startOfLocalDay(new Date(), tz);
  const from = addDays(today, -(days - 1));
  const to = addDays(today, 1);
  const stats = buildDailyStats(from, days, await loadRawData(uid, from, to), tz);
  const dto: DashboardDto = { days: stats, totals: summarize(stats) };
  res.json(dto);
});
