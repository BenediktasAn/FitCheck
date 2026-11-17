import { prisma } from "../../db.js";
import type { RawData } from "./aggregate.js";

export async function loadRawData(userIds: string | string[], from: Date, to: Date): Promise<RawData> {
  const userFilter = Array.isArray(userIds) ? { in: userIds } : userIds;
  const [sessions, moods, sensor, activities] = await Promise.all([
    prisma.workSession.findMany({
      where: { userId: userFilter, startedAt: { gte: from, lt: to } },
      select: { startedAt: true, activeSeconds: true, idleSeconds: true }
    }),
    prisma.moodEntry.findMany({ where: { userId: userFilter, createdAt: { gte: from, lt: to } }, select: { createdAt: true, score: true } }),
    prisma.sensorEvent.findMany({
      where: { userId: userFilter, occurredAt: { gte: from, lt: to }, kind: { in: ["SLOUCH", "READING"] } },
      select: { occurredAt: true, kind: true, distanceCm: true, durationSec: true }
    }),
    prisma.activityLog.findMany({ where: { userId: userFilter, createdAt: { gte: from, lt: to } }, select: { createdAt: true, kind: true } })
  ]);
  return { sessions, moods, sensor, activities };
}
