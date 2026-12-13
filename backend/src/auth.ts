import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { User } from "@prisma/client";
import { config, HttpError, prisma } from "./lib.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export function signToken(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: "30d" });
}

/** Public shape of a user (never expose passwordHash). */
export function publicUser(u: User) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    lastSyncAt: u.lastSyncAt,
    avatarUrl: u.avatarUrl,
    hasPassword: !!u.passwordHash,
    hasGoogle: !!u.googleId,
  };
}

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) throw new HttpError(401, "Not logged in");
    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    } catch {
      throw new HttpError(401, "Session expired, please log in again");
    }
    const user = await prisma.user.findUnique({ where: { id: String(payload.sub) } });
    if (!user || !user.active) throw new HttpError(401, "Account not found or disabled");
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
}

/** Logging and personal analysis are for members; the admin login is a dashboard only. */
export function requireMember(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role === "ADMIN") return next(new HttpError(403, "The admin dashboard can't log entries. Log in as a member."));
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== "ADMIN") return next(new HttpError(403, "Admins only"));
  next();
}

/**
 * For the iPhone: authenticates with the user's personal API key, sent as an X-API-Key header,
 * a Bearer token, or inside the personal sync link itself (/health/sync/<key>) so no headers are needed.
 */
export async function requireApiKey(req: Request, _res: Response, next: NextFunction) {
  try {
    const key =
      (req.headers["x-api-key"] as string | undefined) ??
      (req.headers.authorization?.startsWith("Bearer ht_") ? req.headers.authorization.slice(7) : undefined) ??
      (typeof req.params?.key === "string" ? req.params.key : undefined);
    if (!key) throw new HttpError(401, "Missing API key");
    const user = await prisma.user.findUnique({ where: { apiKey: key.trim() } });
    if (!user || !user.active) throw new HttpError(401, "Invalid API key");
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
}
