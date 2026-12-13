import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ah, HttpError, newApiKey, prisma } from "../lib.js";
import { publicUser, requireUser, signToken } from "../auth.js";

export const authRouter = Router();

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, "must be at least 8 characters").max(200),
  inviteCode: z.string().trim().toUpperCase().optional(),
});

/**
 * Invite-only registration. The very first account ever created becomes the admin
 * and does not need an invite (so register yourself right after deploying).
 */
authRouter.post(
  "/register",
  limiter,
  ah(async (req, res) => {
    const body = registerSchema.parse(req.body);
    const userCount = await prisma.user.count();
    const isFirst = userCount === 0;

    if (await prisma.user.findUnique({ where: { email: body.email } })) {
      throw new HttpError(409, "An account with this email already exists");
    }

    const user = await prisma.$transaction(async (tx) => {
      let inviteCode: string | null = null;
      if (!isFirst) {
        if (!body.inviteCode) throw new HttpError(400, "An invite code is required");
        const invite = await tx.invite.findUnique({ where: { code: body.inviteCode } });
        if (!invite || invite.usedById) throw new HttpError(400, "Invite code is invalid or already used");
        if (invite.expiresAt && invite.expiresAt < new Date()) throw new HttpError(400, "Invite code has expired");
        inviteCode = invite.code;
      }
      const created = await tx.user.create({
        data: {
          name: body.name,
          email: body.email,
          passwordHash: await bcrypt.hash(body.password, 10),
          role: isFirst ? "ADMIN" : "USER",
          apiKey: newApiKey(),
          lastLoginAt: new Date(),
          profile: { create: {} },
        },
      });
      if (inviteCode) {
        await tx.invite.update({ where: { code: inviteCode }, data: { usedById: created.id, usedAt: new Date() } });
      }
      return created;
    });

    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  }),
);

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

authRouter.post(
  "/login",
  limiter,
  ah(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      throw new HttpError(401, "Wrong email or password");
    }
    if (!user.active) throw new HttpError(403, "This account has been disabled");
    const updated = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    res.json({ token: signToken(updated), user: publicUser(updated) });
  }),
);

/** Tells the register page whether an invite code is needed. */
authRouter.get(
  "/status",
  ah(async (_req, res) => {
    res.json({ needsSetup: (await prisma.user.count()) === 0 });
  }),
);

// ---------- Current user ----------

export const meRouter = Router();
meRouter.use(requireUser);

meRouter.get(
  "/",
  ah(async (req, res) => {
    const profile = await prisma.profile.upsert({
      where: { userId: req.user!.id },
      create: { userId: req.user!.id },
      update: {},
    });
    res.json({ user: publicUser(req.user!), profile });
  }),
);

const profileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  age: z.number().int().min(10).max(120).nullable().optional(),
  gender: z.enum(["male", "female", "other"]).nullable().optional(),
  heightCm: z.number().min(50).max(260).nullable().optional(),
  weightKg: z.number().min(20).max(400).nullable().optional(),
  calorieGoal: z.number().int().min(800).max(6000).optional(),
  stepGoal: z.number().int().min(1000).max(50000).optional(),
  waterGoalMl: z.number().int().min(500).max(8000).optional(),
  sleepGoalHours: z.number().min(4).max(12).optional(),
  shareWithAdmin: z.boolean().optional(),
});

meRouter.patch(
  "/profile",
  ah(async (req, res) => {
    const { name, ...profile } = profileSchema.parse(req.body);
    if (name) await prisma.user.update({ where: { id: req.user!.id }, data: { name } });
    const updated = await prisma.profile.upsert({
      where: { userId: req.user!.id },
      create: { userId: req.user!.id, ...profile },
      update: profile,
    });
    res.json({ profile: updated });
  }),
);

meRouter.post(
  "/password",
  ah(async (req, res) => {
    const body = z
      .object({ currentPassword: z.string(), newPassword: z.string().min(8, "must be at least 8 characters") })
      .parse(req.body);
    if (!(await bcrypt.compare(body.currentPassword, req.user!.passwordHash))) {
      throw new HttpError(400, "Current password is wrong");
    }
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { passwordHash: await bcrypt.hash(body.newPassword, 10) },
    });
    res.json({ ok: true });
  }),
);

meRouter.get(
  "/api-key",
  ah(async (req, res) => {
    res.json({ apiKey: req.user!.apiKey, lastSyncAt: req.user!.lastSyncAt });
  }),
);

meRouter.post(
  "/api-key/regenerate",
  ah(async (req, res) => {
    const u = await prisma.user.update({ where: { id: req.user!.id }, data: { apiKey: newApiKey() } });
    res.json({ apiKey: u.apiKey });
  }),
);
