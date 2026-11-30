import express, { Router } from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { requireAuth } from "./middleware/auth.js";
import { errorHandler, notFound } from "./middleware/error.js";
import { authRouter } from "./modules/auth/routes.js";
import { settingsRouter } from "./modules/settings/routes.js";
import { sessionsRouter } from "./modules/sessions/routes.js";
import { moodsRouter } from "./modules/moods/routes.js";
import { sensorRouter } from "./modules/sensor/routes.js";
import { presenceRouter } from "./modules/presence/routes.js";
import { activitiesRouter, gamificationRouter } from "./modules/gamification/routes.js";
import { dashboardRouter } from "./modules/analytics/routes.js";
import { reportsRouter } from "./modules/reports/routes.js";
import { accountRouter } from "./modules/account/routes.js";
import { chatRouter } from "./modules/chat/routes.js";
import { teamsRouter } from "./modules/teams/routes.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: false }));
  app.use(express.json({ limit: "1mb" }));

  const api = Router();
  api.get("/health", async (_req, res) => {
    let database = "ok";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = "unavailable";
    }
    res.json({ status: "ok", database });
  });
  api.use("/auth", authRouter);

  const secured = Router();
  secured.use(requireAuth);
  secured.use("/settings", settingsRouter);
  secured.use("/sessions", sessionsRouter);
  secured.use("/moods", moodsRouter);
  secured.use("/sensor", sensorRouter);
  secured.use("/presence", presenceRouter);
  secured.use("/activities", activitiesRouter);
  secured.use("/gamification", gamificationRouter);
  secured.use("/dashboard", dashboardRouter);
  secured.use("/reports", reportsRouter);
  secured.use("/account", accountRouter);
  secured.use("/chat", chatRouter);
  secured.use("/teams", teamsRouter);
  api.use(secured);

  app.use("/api", api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
