import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { ah, config, HttpError, newApiKey, prisma } from "../lib.js";
import { publicUser, requireUser, signToken } from "../auth.js";
import { ACTIVITY_LEVELS, GOALS, recommendedCalories, recommendedWaterMl, targetsFor } from "../targets.js";

export const authRouter = Router();

// Slows down password guessing: only failed attempts count, so normal logins never hit it
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait 15 minutes and try again." },
});

export const passwordSchema = z.string().min(8, "must be at least 8 characters").max(200);

interface NewAccount {
  name: string;
  email: string;
  passwordHash: string | null;
  googleId?: string;
  avatarUrl?: string | null;
  inviteCode?: string;
}

/**
 * Creates an account. The very first account ever becomes the admin and needs no invite;
 * everyone after that needs an unused invite code (or the admin adds them directly).
 */
async function createAccount(data: NewAccount, missingInviteMessage: string) {
  return prisma.$transaction(async (tx) => {
    const isFirst = (await tx.user.count()) === 0;
    let inviteCode: string | null = null;
    if (!isFirst) {
      if (!data.inviteCode) throw new HttpError(403, missingInviteMessage);
      const invite = await tx.invite.findUnique({ where: { code: data.inviteCode } });
      if (!invite || invite.usedById) throw new HttpError(400, "Invite code is invalid or already used");
      if (invite.expiresAt && invite.expiresAt < new Date()) throw new HttpError(400, "Invite code has expired");
      inviteCode = invite.code;
    }
    const created = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        googleId: data.googleId,
        avatarUrl: data.avatarUrl ?? null,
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
}

const registerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: passwordSchema,
  inviteCode: z.string().trim().toUpperCase().optional(),
});

authRouter.post(
  "/register",
  limiter,
  ah(async (req, res) => {
    const body = registerSchema.parse(req.body);
    if (await prisma.user.findUnique({ where: { email: body.email } })) {
      throw new HttpError(409, "An account with this email already exists");
    }
    const user = await createAccount(
      { name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 10), inviteCode: body.inviteCode },
      "An invite code is required",
    );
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
    if (user && !user.passwordHash) {
      throw new HttpError(401, "This account signs in with Google. Tap “Continue with Google”.");
    }
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash!))) {
      throw new HttpError(401, "Wrong email or password");
    }
    if (!user.active) throw new HttpError(403, "This account has been disabled");
    const updated = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    res.json({ token: signToken(updated), user: publicUser(updated) });
  }),
);

// ---------- Google sign-in ----------
// The web app sends the user to Google's OpenID Connect page and gets back a signed ID token.
// We verify the token's signature, audience (our client ID) and nonce here.

const googleClient = new OAuth2Client();

const googleSchema = z.object({
  idToken: z.string().min(20),
  nonce: z.string().min(8),
  inviteCode: z.string().trim().toUpperCase().optional(),
});

authRouter.post(
  "/google",
  limiter,
  ah(async (req, res) => {
    if (!config.googleClientId) throw new HttpError(400, "Google sign-in isn't set up on this server");
    const body = googleSchema.parse(req.body);

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({ idToken: body.idToken, audience: config.googleClientId });
      payload = ticket.getPayload();
    } catch {
      throw new HttpError(401, "Google sign-in failed, please try again");
    }
    if (!payload || payload.nonce !== body.nonce) throw new HttpError(401, "Google sign-in failed, please try again");
    if (!payload.email || !payload.email_verified) throw new HttpError(401, "Your Google email address isn't verified");

    const email = payload.email.toLowerCase();
    const existing =
      (await prisma.user.findUnique({ where: { googleId: payload.sub } })) ??
      (await prisma.user.findUnique({ where: { email } }));

    if (existing) {
      if (!existing.active) throw new HttpError(403, "This account has been disabled");
      if (existing.googleId && existing.googleId !== payload.sub) {
        throw new HttpError(409, "This email is linked to a different Google account");
      }
      // Accounts the admin added by email get linked to Google on their first sign-in
      const user = await prisma.user.update({
        where: { id: existing.id },
        data: { googleId: payload.sub, avatarUrl: payload.picture ?? existing.avatarUrl, lastLoginAt: new Date() },
      });
      return res.json({ token: signToken(user), user: publicUser(user), created: false });
    }

    const user = await createAccount(
      {
        name: payload.name?.trim() || email.split("@")[0],
        email,
        passwordHash: null,
        googleId: payload.sub,
        avatarUrl: payload.picture,
        inviteCode: body.inviteCode,
      },
      `${email} hasn't been added yet. Ask the admin to add this Gmail, or join with an invite code.`,
    );
    res.status(201).json({ token: signToken(user), user: publicUser(user), created: true });
  }),
);

/** Tells the login/register pages whether this is first-time setup and whether Google sign-in is on. */
authRouter.get(
  "/status",
  ah(async (_req, res) => {
    res.json({ needsSetup: (await prisma.user.count()) === 0, googleClientId: config.googleClientId || null });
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
    res.json({ user: publicUser(req.user!), profile, targets: targetsFor(profile) });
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
  moveGoalKcal: z.number().int().min(50).max(3000).optional(),
  shareWithAdmin: z.boolean().optional(),
  goal: z.enum(GOALS).nullable().optional(),
  activityLevel: z.enum(ACTIVITY_LEVELS).nullable().optional(),
  /** The member confirmed their body details (the check-in after logging in). */
  confirm: z.boolean().optional(),
});

const BODY_FIELDS = ["age", "gender", "heightCm", "weightKg", "goal", "activityLevel"] as const;

meRouter.patch(
  "/profile",
  ah(async (req, res) => {
    const { name, confirm, ...profile } = profileSchema.parse(req.body);
    const userId = req.user!.id;
    if (name) await prisma.user.update({ where: { id: userId }, data: { name } });
    const data = { ...profile, ...(confirm ? { detailsConfirmedAt: new Date() } : {}) };
    let updated = await prisma.profile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    // New body details or goal: move the calorie and water goals to the new recommendation
    if (BODY_FIELDS.some((f) => profile[f] !== undefined)) {
      const calories = profile.calorieGoal ?? recommendedCalories(updated);
      if (calories) {
        updated = await prisma.profile.update({
          where: { userId },
          data: {
            calorieGoal: calories,
            ...(profile.waterGoalMl === undefined && updated.weightKg ? { waterGoalMl: recommendedWaterMl(updated.weightKg) } : {}),
          },
        });
      }
    }
    res.json({ profile: updated, targets: targetsFor(updated) });
  }),
);

meRouter.post(
  "/password",
  ah(async (req, res) => {
    const body = z.object({ currentPassword: z.string().optional(), newPassword: passwordSchema }).parse(req.body);
    // Google-only accounts have no password yet: they can set one without the "current" one
    const hash = req.user!.passwordHash;
    if (hash && !(body.currentPassword && (await bcrypt.compare(body.currentPassword, hash)))) {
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
