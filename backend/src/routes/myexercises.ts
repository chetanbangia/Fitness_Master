import { Router } from "express";
import { z } from "zod";
import { ah, formatDay, HttpError, prisma, round } from "../lib.js";
import { requireMember, requireUser } from "../auth.js";
import { MUSCLE_VALUES } from "../muscles.js";

// Compendium 2024: resistance training 5 · calisthenics, moderate 3.8 · stretching 2.3 · hatha yoga 2.5
const CATEGORY_MET: Record<string, number> = { Weights: 5, Bodyweight: 3.8, Cardio: 6, Stretching: 2.3, "Yoga & Pilates": 2.5, Sports: 5, Outdoor: 5 };

/** A member's own exercises (with the exact muscle targeted), and their lifting history. */
export const myExercisesRouter = Router();
myExercisesRouter.use(requireUser, requireMember);

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  muscle: z.string().refine((m) => MUSCLE_VALUES.includes(m), "pick a muscle from the list"),
  category: z.enum(["Weights", "Bodyweight", "Cardio", "Stretching", "Yoga & Pilates", "Sports", "Outdoor"]).default("Weights"),
});

myExercisesRouter.get(
  "/",
  ah(async (req, res) => {
    res.json({ exercises: await prisma.userExercise.findMany({ where: { userId: req.user!.id }, orderBy: { name: "asc" } }) });
  }),
);

myExercisesRouter.post(
  "/",
  ah(async (req, res) => {
    const b = schema.parse(req.body);
    const exercise = await prisma.userExercise.upsert({
      where: { userId_name: { userId: req.user!.id, name: b.name } },
      create: { userId: req.user!.id, ...b, met: CATEGORY_MET[b.category] },
      update: { muscle: b.muscle, category: b.category },
    });
    res.status(201).json({ exercise });
  }),
);

myExercisesRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const r = await prisma.userExercise.deleteMany({ where: { id: String(req.params.id), userId: req.user!.id } });
    if (!r.count) throw new HttpError(404, "Not found");
    res.json({ ok: true });
  }),
);

/** Estimated one-rep max (Epley): weight × (1 + reps / 30). One rep = the weight itself. */
export const e1rm = (w: number, reps: number) => (reps <= 1 ? w : w * (1 + reps / 30));

/**
 * Per exercise done in sets: the sets of the last time (to start from them when logging again)
 * and the best weighted set ever (highest estimated one-rep max).
 */
myExercisesRouter.get(
  "/lifts",
  ah(async (req, res) => {
    const rows = await prisma.exerciseLog.findMany({
      where: { userId: req.user!.id, setList: { some: {} } },
      include: { setList: { orderBy: { position: "asc" } } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 500,
    });
    type Lift = {
      name: string;
      lastDate: string;
      lastSets: { weightKg: number | null; reps: number | null; holdSec: number | null }[];
      best: { weightKg: number; reps: number; e1rm: number } | null;
    };
    const by = new Map<string, Lift>();
    for (const r of rows) {
      let cur = by.get(r.name);
      if (!cur) {
        cur = { name: r.name, lastDate: formatDay(r.date), lastSets: r.setList.map((x) => ({ weightKg: x.weightKg, reps: x.reps, holdSec: x.holdSec })), best: null };
        by.set(r.name, cur);
      }
      for (const x of r.setList) {
        if (x.weightKg == null) continue;
        const reps = x.reps ?? 1;
        const est = round(e1rm(x.weightKg, reps), 1);
        if (!cur.best || est > cur.best.e1rm) cur.best = { weightKg: x.weightKg, reps, e1rm: est };
      }
    }
    res.json({ lifts: [...by.values()] });
  }),
);
