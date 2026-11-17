import { Router } from "express";
import { z } from "zod";
import { ACTIVITY_POINTS, type ActivityResponse } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { HttpError, parse, userId } from "../../lib/http.js";
import { evaluateBadges, getGamification } from "./service.js";
import { notifyBadges } from "../../realtime/socket.js";

const activitySchema = z.object({ kind: z.enum(["HYDRATION", "BREAK", "STANDING"]) });
const MIN_GAP_MS = 60 * 1000;

export const activitiesRouter = Router();

activitiesRouter.post("/", async (req, res) => {
  const uid = userId(req);
  const { kind } = parse(activitySchema, req.body);
  const recent = await prisma.activityLog.findFirst({
    where: { userId: uid, kind, createdAt: { gte: new Date(Date.now() - MIN_GAP_MS) } }
  });
  if (recent) throw new HttpError(429, "You just logged this. Try again in a minute.");
  const activity = await prisma.activityLog.create({ data: { userId: uid, kind, points: ACTIVITY_POINTS[kind] } });
  const newBadges = await evaluateBadges(uid);
  notifyBadges(uid, newBadges);
  const response: ActivityResponse = {
    activity: { id: activity.id, kind: activity.kind, points: activity.points, createdAt: activity.createdAt.toISOString() },
    newBadges
  };
  res.status(201).json(response);
});

activitiesRouter.get("/", async (req, res) => {
  const uid = userId(req);
  const activities = await prisma.activityLog.findMany({ where: { userId: uid }, orderBy: { createdAt: "desc" }, take: 50 });
  res.json(activities.map((a) => ({ id: a.id, kind: a.kind, points: a.points, createdAt: a.createdAt.toISOString() })));
});

export const gamificationRouter = Router();

gamificationRouter.get("/", async (req, res) => {
  res.json(await getGamification(userId(req)));
});
