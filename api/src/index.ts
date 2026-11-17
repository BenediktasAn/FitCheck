import { createServer } from "node:http";
import { config } from "./config.js";
import { createApp } from "./app.js";
import { prisma } from "./db.js";
import { attachSocketServer } from "./realtime/socket.js";
import { startEventSubscriber } from "./realtime/events.js";
import { startScheduler } from "./scheduler.js";

const server = createServer(createApp());
attachSocketServer(server);
const subscriber = startEventSubscriber();
if (config.schedulerEnabled) startScheduler();

server.listen(config.port, config.host, () => {
  console.log(`FitCheck API listening on ${config.host}:${config.port}`);
});

async function shutdown() {
  server.close();
  subscriber.disconnect();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
