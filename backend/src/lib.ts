import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export const prisma = new PrismaClient();

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? "",
  corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:3000")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  /** OAuth "Web application" client ID from Google Cloud. Empty = Google sign-in turned off. */
  googleClientId: (process.env.GOOGLE_CLIENT_ID ?? "").trim(),
};

if (!config.jwtSecret) {
  if (process.env.NODE_ENV === "production" || process.env.RENDER) {
    throw new Error("JWT_SECRET must be set in production");
  }
  config.jwtSecret = "dev-only-secret-change-me";
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Wraps an async route handler so thrown errors reach the error middleware. */
export const ah =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) =>
    fn(req, res, next).catch(next);

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return res.status(400).json({
      error: first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input",
    });
  }
  console.error(err);
  return res.status(500).json({ error: "Something went wrong" });
}

/** "YYYY-MM-DD" -> Date at UTC midnight (how Postgres DATE columns map in Prisma). */
export function parseDay(day: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new HttpError(400, "date must be YYYY-MM-DD");
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, "Invalid date");
  return d;
}

export function formatDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + n);
  return r;
}

export function newApiKey(): string {
  return "ht_" + crypto.randomBytes(24).toString("base64url");
}

export function newInviteCode(): string {
  // Easy to type on a phone: 8 chars, no ambiguous characters
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export function round(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
