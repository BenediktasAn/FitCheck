import { Router } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { TEAM_MIN_MEMBERS, type TeamDto, type TeamInsightsDto } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { HttpError, parse, userId } from "../../lib/http.js";
import { addDays, startOfLocalDay } from "../../lib/dates.js";
import { buildDailyStats } from "../analytics/aggregate.js";
import { loadRawData } from "../analytics/service.js";
import { anonymize } from "./insights.js";

const INSIGHT_DAYS = 14;

export async function removeEmptyTeams(): Promise<void> {
  await prisma.team.deleteMany({ where: { members: { none: {} } } });
}

async function teamDto(teamId: string): Promise<TeamDto> {
  const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId }, include: { _count: { select: { members: true } } } });
  return { id: team.id, name: team.name, joinCode: team.joinCode, memberCount: team._count.members };
}

export const teamsRouter = Router();

teamsRouter.get("/me", async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId(req) } });
  res.json(user.teamId ? await teamDto(user.teamId) : null);
});

teamsRouter.post("/", async (req, res) => {
  const uid = userId(req);
  const { name } = parse(z.object({ name: z.string().trim().min(2).max(60) }), req.body);
  const team = await prisma.team.create({ data: { name, joinCode: randomBytes(4).toString("hex").toUpperCase() } });
  await prisma.user.update({ where: { id: uid }, data: { teamId: team.id } });
  res.status(201).json(await teamDto(team.id));
});

teamsRouter.post("/join", async (req, res) => {
  const uid = userId(req);
  const { code } = parse(z.object({ code: z.string().trim().toUpperCase().length(8) }), req.body);
  const team = await prisma.team.findUnique({ where: { joinCode: code } });
  if (!team) throw new HttpError(404, "No team found with that code");
  await prisma.user.update({ where: { id: uid }, data: { teamId: team.id } });
  await removeEmptyTeams();
  res.json(await teamDto(team.id));
});

teamsRouter.post("/leave", async (req, res) => {
  await prisma.user.update({ where: { id: userId(req) }, data: { teamId: null } });
  await removeEmptyTeams();
  res.status(204).end();
});

teamsRouter.get("/me/insights", async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId(req) } });
  if (!user.teamId) throw new HttpError(404, "You are not in a team");
  const members = await prisma.user.findMany({ where: { teamId: user.teamId }, select: { id: true } });
  const dto: TeamInsightsDto = { available: false, minimumMembers: TEAM_MIN_MEMBERS, memberCount: members.length, days: [] };
  if (members.length >= TEAM_MIN_MEMBERS) {
    const tz = user.tzOffsetMinutes;
    const today = startOfLocalDay(new Date(), tz);
    const from = addDays(today, -(INSIGHT_DAYS - 1));
    const stats = buildDailyStats(from, INSIGHT_DAYS, await loadRawData(members.map((m) => m.id), from, addDays(today, 1)), tz);
    dto.available = true;
    dto.days = anonymize(stats, members.length);
  }
  res.json(dto);
});
