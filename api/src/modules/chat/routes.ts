import { Router } from "express";
import type { ChatMessageDto } from "@fitcheck/shared";
import { prisma } from "../../db.js";
import { decryptOrNull } from "../../lib/crypto.js";
import { userId } from "../../lib/http.js";

export const chatRouter = Router();

chatRouter.get("/messages", async (req, res) => {
  const messages = await prisma.chatMessage.findMany({ where: { userId: userId(req) }, orderBy: { createdAt: "desc" }, take: 50 });
  const dtos: ChatMessageDto[] = messages.reverse().map((m) => ({
    id: m.id,
    role: m.role,
    content: decryptOrNull(m.contentEnc) ?? "",
    createdAt: m.createdAt.toISOString()
  }));
  res.json(dtos);
});

chatRouter.delete("/messages", async (req, res) => {
  await prisma.chatMessage.deleteMany({ where: { userId: userId(req) } });
  res.status(204).end();
});
