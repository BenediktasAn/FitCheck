import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db.js";
import { parse, userId } from "../../lib/http.js";
import { generateReport, toReportDto } from "./service.js";

export const reportsRouter = Router();

reportsRouter.get("/", async (req, res) => {
  const reports = await prisma.weeklyReport.findMany({
    where: { userId: userId(req) },
    orderBy: { weekStart: "desc" },
    take: 13
  });
  res.json(reports.map(toReportDto));
});

reportsRouter.post("/generate", async (req, res) => {
  const { week } = parse(z.object({ week: z.enum(["current", "previous"]).default("current") }), req.body ?? {});
  res.status(201).json(await generateReport(userId(req), week === "current" ? 0 : 1));
});
