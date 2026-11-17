import { Router } from "express";
import { z } from "zod";
import { SETTINGS_LIMITS } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { parse, userId } from "../../lib/http.js";
import { toSettings } from "../../lib/users.js";

const bounded = (key: keyof typeof SETTINGS_LIMITS) =>
  z.number().int().min(SETTINGS_LIMITS[key][0]).max(SETTINGS_LIMITS[key][1]);

export const settingsSchema = z
  .object({
    workMinutes: bounded("workMinutes"),
    breakMinutes: bounded("breakMinutes"),
    slouchThresholdCm: bounded("slouchThresholdCm"),
    slouchDurationSec: bounded("slouchDurationSec"),
    presenceMaxCm: bounded("presenceMaxCm"),
    idleTimeoutSec: bounded("idleTimeoutSec"),
    alertCooldownSec: bounded("alertCooldownSec"),
    tzOffsetMinutes: bounded("tzOffsetMinutes"),
    cameraConsent: z.boolean(),
    notificationsEnabled: z.boolean(),
    weeklyEmail: z.boolean()
  })
  .partial()
  .refine(
    (s) => s.slouchThresholdCm === undefined || s.presenceMaxCm === undefined || s.slouchThresholdCm < s.presenceMaxCm,
    { message: "Slouch threshold must be closer than the presence range" }
  );

export const settingsRouter = Router();

settingsRouter.get("/", async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId(req) } });
  res.json(toSettings(user));
});

settingsRouter.put("/", async (req, res) => {
  const body = parse(settingsSchema, req.body);
  const user = await prisma.user.update({ where: { id: userId(req) }, data: body });
  res.json(toSettings(user));
});
