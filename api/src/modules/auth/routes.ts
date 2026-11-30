import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../../db.js";
import { HttpError, parse, userId } from "../../lib/http.js";
import { toUserDto } from "../../lib/users.js";
import { requireAuth, signToken } from "../../middleware/auth.js";
import type { AuthResponse } from "@fitcheck/shared";

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128)
    .regex(/[A-Za-z]/, "Password must contain a letter")
    .regex(/\d/, "Password must contain a number"),
  displayName: z.string().trim().min(1).max(60)
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128)
});

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 1000 : Number(process.env.AUTH_RATE_LIMIT ?? 30),
  standardHeaders: "draft-7",
  legacyHeaders: false
});

export const authRouter = Router();

authRouter.post("/register", limiter, async (req, res) => {
  const body = parse(registerSchema, req.body);
  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) throw new HttpError(409, "An account with this email already exists");
  const passwordHash = await bcrypt.hash(body.password, 12);
  const user = await prisma.user.create({
    data: { email: body.email, passwordHash, displayName: body.displayName }
  });
  const response: AuthResponse = { token: signToken(user.id), user: toUserDto(user) };
  res.status(201).json(response);
});

authRouter.post("/login", limiter, async (req, res) => {
  const body = parse(loginSchema, req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  const valid = user ? await bcrypt.compare(body.password, user.passwordHash) : false;
  if (!user || !valid) throw new HttpError(401, "Incorrect email or password");
  const response: AuthResponse = { token: signToken(user.id), user: toUserDto(user) };
  res.json(response);
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: userId(req) } });
  if (!user) throw new HttpError(401, "Account no longer exists");
  res.json(toUserDto(user));
});
