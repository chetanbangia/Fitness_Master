import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { z } from "zod";
import { addDays, ah, formatDay, HttpError, newApiKey, newInviteCode, parseDay, prisma } from "../lib.js";
import { publicUser, requireAdmin, requireUser } from "../auth.js";
import { analyze } from "../analysis.js";
import { forecast } from "../forecast.js";
import { getDay } from "./logs.js";
import { parseEffects, parseForecast, parseRange, todayParam } from "./analysis.js";
import { effects } from "../effects.js";
import { strengthForecast } from "../strength.js";
import { passwordSchema } from "./auth.js";
import { targetsFor } from "../targets.js";

export const adminRouter = Router();
adminRouter.use(requireUser, requireAdmin);

/** "Today" as the admin's device sees it (?today=YYYY-MM-DD), since the server runs on UTC. */
function clientToday(q: unknown) {
  const t = String(q ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : formatDay(new Date());
}

const LOG_TABLES = ["foodLog", "drinkLog", "alcoholLog", "smokingLog", "exerciseLog", "otherActivity", "workoutSession"] as const;

/** Most recent date the user logged anything (manual logs only). */
async function lastLogDates(userIds: string[]) {
  const result = new Map<string, string>();
  for (const t of LOG_TABLES) {
    const rows = await (prisma[t] as any).groupBy({
      by: ["userId"],
      where: { userId: { in: userIds } },
      _max: { date: true },
    });
    for (const r of rows as { userId: string; _max: { date: Date | null } }[]) {
      if (!r._max.date) continue;
      const d = formatDay(r._max.date);
      if (!result.has(r.userId) || result.get(r.userId)! < d) result.set(r.userId, d);
    }
  }
  return result;
}

adminRouter.get(
  "/stats",
  ah(async (req, res) => {
    const today = parseDay(clientToday(req.query.today));
    const weekAgo = addDays(today, -6);
    const [users, activeUsers, admins, openInvites, foods, exercises] = await Promise.all([
      // Members only: the admin login is a dashboard, not a member
      prisma.user.count({ where: { role: "USER" } }),
      prisma.user.count({ where: { role: "USER", active: true } }),
      prisma.user.count({ where: { role: "ADMIN" } }),
      prisma.invite.count({ where: { usedById: null } }),
      prisma.foodItem.count(),
      prisma.exercise.count(),
    ]);
    const allUsers = await prisma.user.findMany({ where: { role: "USER" }, select: { id: true, lastSyncAt: true } });
    const last = await lastLogDates(allUsers.map((u) => u.id));
    const loggedToday = [...last.values()].filter((d) => d === formatDay(today)).length;
    const loggedThisWeek = [...last.values()].filter((d) => d >= formatDay(weekAgo)).length;
    const syncingIphone = allUsers.filter((u) => u.lastSyncAt && u.lastSyncAt >= weekAgo).length;
    const entriesThisWeek = (
      await Promise.all(LOG_TABLES.map((t) => (prisma[t] as any).count({ where: { date: { gte: weekAgo } } }) as Promise<number>))
    ).reduce((a, b) => a + b, 0);

    res.json({ users, activeUsers, admins, openInvites, foods, exercises, loggedToday, loggedThisWeek, syncingIphone, entriesThisWeek });
  }),
);

adminRouter.get(
  "/users",
  ah(async (req, res) => {
    const users = await prisma.user.findMany({ where: { role: "USER" }, orderBy: { createdAt: "asc" }, include: { profile: true } });
    const last = await lastLogDates(users.map((u) => u.id));
    const end = clientToday(req.query.today);
    // A small group (you + friends), so a 7-day analysis per member is cheap enough
    const weeks = await Promise.all(
      users.map(async (u) => {
        if (u.profile && !u.profile.shareWithAdmin) return null;
        const a = await analyze(u.id, end, 7);
        const t = a.days[a.days.length - 1];
        const sleepGoal = u.profile?.sleepGoalHours ?? 7.5;
        const nights = a.days.filter((d) => d.sleepHours != null);
        return {
          score: a.summary.score,
          previousScore: a.previous.score,
          daysLogged: a.summary.daysLogged,
          todayScore: t?.score ?? null,
          today: t ? { calories: t.calories, protein: t.protein, carbs: t.carbs, fat: t.fat, waterMl: t.waterMl, steps: t.steps, exerciseMin: t.exerciseMin, caloriesBurned: t.caloriesBurned, sleepHours: t.sleepHours, mood: t.mood, stress: t.stress, weightKg: t.weightKg ?? u.profile?.weightKg ?? null } : null,
          exerciseMinWeek: a.summary.totals.exerciseMin,
          activeDays: a.summary.activeDays,
          waterGoalMl: u.profile?.waterGoalMl ?? 2500,
          stepGoal: u.profile?.stepGoal ?? 8000,
          avgWaterMl: a.summary.averages.waterMl,
          avgSteps: a.summary.averages.steps,
          cigarettes: a.summary.totals.cigarettes,
          tarMg: a.summary.totals.tarMg,
          standardDrinks: a.summary.totals.standardDrinks,
          shortSleepNights: nights.filter((d) => d.sleepHours! < sleepGoal).length,
          sleepDebtHours: Math.round(nights.reduce((s, d) => s + Math.max(0, sleepGoal - d.sleepHours!), 0) * 10) / 10,
        };
      }),
    );
    res.json({
      users: users.map((u, i) => ({
        ...publicUser(u),
        shareWithAdmin: u.profile?.shareWithAdmin ?? true,
        goal: u.profile?.goal ?? null,
        targets: u.profile && u.profile.shareWithAdmin ? targetsFor(u.profile) : null,
        lastLogDate: last.get(u.id) ?? null,
        week: weeks[i],
      })),
    });
  }),
);

/**
 * Add a person directly. With a password they can log in right away; without one they
 * sign in with "Continue with Google" using this email (a Gmail address).
 */
const addUserSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: passwordSchema.optional(),
  role: z.enum(["USER", "ADMIN"]).default("USER"),
});

adminRouter.post(
  "/users",
  ah(async (req, res) => {
    const body = addUserSchema.parse(req.body);
    if (await prisma.user.findUnique({ where: { email: body.email } })) {
      throw new HttpError(409, "Someone with this email is already a member");
    }
    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email,
        passwordHash: body.password ? await bcrypt.hash(body.password, 10) : null,
        role: body.role,
        apiKey: newApiKey(),
        profile: { create: {} },
      },
    });
    res.status(201).json({ user: publicUser(user) });
  }),
);

adminRouter.get(
  "/users/:id",
  ah(async (req, res) => {
    const u = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      include: { profile: true, inviteUsed: { include: { createdBy: { select: { name: true } } } } },
    });
    if (!u) throw new HttpError(404, "User not found");
    const last = await lastLogDates([u.id]);
    const counts = Object.fromEntries(
      await Promise.all(LOG_TABLES.map(async (t) => [t, await (prisma[t] as any).count({ where: { userId: u.id } })])),
    );
    res.json({
      user: { ...publicUser(u), lastLogDate: last.get(u.id) ?? null },
      profile: u.profile,
      targets: u.profile ? targetsFor(u.profile) : null,
      invitedBy: u.inviteUsed?.createdBy.name ?? null,
      counts,
    });
  }),
);

/** A user's health analysis: only if they allow sharing with the admin. */
async function assertShared(userId: string) {
  const p = await prisma.profile.findUnique({ where: { userId } });
  if (p && !p.shareWithAdmin) throw new HttpError(403, "This user has turned off sharing their health data with the admin");
}

adminRouter.get(
  "/users/:id/summary",
  ah(async (req, res) => {
    const id = String(req.params.id);
    await assertShared(id);
    const { days, end } = parseRange(req.query);
    res.json(await analyze(id, end, days));
  }),
);

adminRouter.get(
  "/users/:id/forecast",
  ah(async (req, res) => {
    const id = String(req.params.id);
    await assertShared(id);
    const { days, today } = parseForecast(req.query);
    res.json(await forecast(id, today, days));
  }),
);

adminRouter.get(
  "/users/:id/effects",
  ah(async (req, res) => {
    const id = String(req.params.id);
    await assertShared(id);
    const { days, end } = parseEffects(req.query);
    res.json(await effects(id, end, days));
  }),
);

adminRouter.get(
  "/users/:id/strength",
  ah(async (req, res) => {
    const id = String(req.params.id);
    await assertShared(id);
    res.json(await strengthForecast(id, todayParam(req.query)));
  }),
);

adminRouter.get(
  "/users/:id/day",
  ah(async (req, res) => {
    const id = String(req.params.id);
    await assertShared(id);
    res.json(await getDay(id, clientToday(req.query.date)));
  }),
);

const updateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  role: z.enum(["USER", "ADMIN"]).optional(),
  active: z.boolean().optional(),
});

adminRouter.patch(
  "/users/:id",
  ah(async (req, res) => {
    const id = String(req.params.id);
    const body = updateSchema.parse(req.body);
    if (id === req.user!.id && (body.role === "USER" || body.active === false)) {
      throw new HttpError(400, "You can't demote or disable your own account");
    }
    if (body.email) {
      const other = await prisma.user.findUnique({ where: { email: body.email } });
      if (other && other.id !== id) throw new HttpError(409, "Email already in use");
    }
    const u = await prisma.user.update({ where: { id }, data: body });
    res.json({ user: publicUser(u) });
  }),
);

adminRouter.post(
  "/users/:id/reset-password",
  ah(async (req, res) => {
    const temp = crypto.randomBytes(6).toString("base64url");
    await prisma.user.update({
      where: { id: String(req.params.id) },
      data: { passwordHash: await bcrypt.hash(temp, 10) },
    });
    res.json({ temporaryPassword: temp });
  }),
);

adminRouter.post(
  "/users/:id/regenerate-key",
  ah(async (req, res) => {
    await prisma.user.update({ where: { id: String(req.params.id) }, data: { apiKey: newApiKey() } });
    res.json({ ok: true });
  }),
);

adminRouter.delete(
  "/users/:id",
  ah(async (req, res) => {
    const id = String(req.params.id);
    if (id === req.user!.id) throw new HttpError(400, "You can't delete your own account");
    await prisma.user.delete({ where: { id } });
    res.json({ ok: true });
  }),
);

// ---------- Invites ----------

adminRouter.get(
  "/invites",
  ah(async (_req, res) => {
    const invites = await prisma.invite.findMany({
      orderBy: { createdAt: "desc" },
      include: { usedBy: { select: { name: true, email: true } }, createdBy: { select: { name: true } } },
    });
    res.json({ invites });
  }),
);

adminRouter.post(
  "/invites",
  ah(async (req, res) => {
    const body = z
      .object({ note: z.string().trim().max(80).optional(), expiresInDays: z.number().int().min(1).max(365).optional() })
      .parse(req.body ?? {});
    const invite = await prisma.invite.create({
      data: {
        code: newInviteCode(),
        note: body.note || null,
        createdById: req.user!.id,
        expiresAt: body.expiresInDays ? addDays(new Date(), body.expiresInDays) : null,
      },
    });
    res.status(201).json({ invite });
  }),
);

adminRouter.delete(
  "/invites/:code",
  ah(async (req, res) => {
    const r = await prisma.invite.deleteMany({ where: { code: String(req.params.code), usedById: null } });
    if (r.count === 0) throw new HttpError(400, "Invite not found or already used");
    res.json({ ok: true });
  }),
);
