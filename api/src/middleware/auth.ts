import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { HttpError } from "../lib/http.js";

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: config.jwtExpiresIn as jwt.SignOptions["expiresIn"] });
}

export function verifyToken(token: string): string {
  const payload = jwt.verify(token, config.jwtSecret);
  if (typeof payload === "string" || typeof payload.sub !== "string") throw new Error("Invalid token");
  return payload.sub;
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next(new HttpError(401, "Not authenticated"));
  try {
    req.userId = verifyToken(header.slice(7));
    next();
  } catch {
    next(new HttpError(401, "Session expired, please log in again"));
  }
}

export function requireInternal(req: Request, _res: Response, next: NextFunction): void {
  if (req.headers["x-internal-token"] !== config.internalToken) return next(new HttpError(403, "Forbidden"));
  next();
}
