import cron from "node-cron";
import { generateAllPreviousWeek } from "./modules/reports/service.js";
import { prisma } from "./db.js";

export function startScheduler(): void {
  cron.schedule(
    "0 6 * * 1",
    async () => {
      const count = await generateAllPreviousWeek();
      console.log(`Generated ${count} weekly reports`);
    },
    { timezone: "UTC" }
  );
  cron.schedule("*/10 * * * *", async () => {
    const cutoff = new Date(Date.now() - 15 * 60 * 1000);
    const stale = await prisma.workSession.findMany({ where: { endedAt: null, lastBeatAt: { lt: cutoff } }, select: { id: true, lastBeatAt: true } });
    for (const s of stale) await prisma.workSession.update({ where: { id: s.id }, data: { endedAt: s.lastBeatAt } });
  });
}
