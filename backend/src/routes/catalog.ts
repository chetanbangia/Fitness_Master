import { Router } from "express";
import { z } from "zod";
import { ah, HttpError, prisma } from "../lib.js";
import { requireAdmin, requireUser } from "../auth.js";
import { CIGARETTES, FORMATS } from "../cigarettes.js";
import { lookup, usdaFood } from "../foodlookup.js";
import { JUICES, juicePer100, SUGAR_TSP_G } from "../juices.js";
import { Prisma } from "@prisma/client";
import { dishMicros } from "../recipes.js";
import { resolveLocal } from "../resolve.js";
import { supplementByName } from "../supplements.js";

/** Food and exercise master lists: everyone can read, admins can edit. */
export const catalogRouter = Router();
catalogRouter.use(requireUser);

catalogRouter.get(
  "/foods",
  ah(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const foods = await prisma.foodItem.findMany({
      where: q ? { name: { contains: q, mode: "insensitive" } } : undefined,
      orderBy: { name: "asc" },
      take: q ? 30 : 500,
    });
    res.json({ foods });
  }),
);

/** The whole library, without the step-by-step instructions (GET /exercises/:id has those). */
catalogRouter.get(
  "/exercises",
  ah(async (_req, res) => {
    const rows = await prisma.exercise.findMany({
      orderBy: [{ category: "asc" }, { name: "asc" }],
      select: { id: true, name: true, met: true, category: true, source: true, muscle: true, secondary: true, equipment: true, level: true, kind: true, holdSec: true, reps: true, perSide: true, images: true },
    });
    res.set("Cache-Control", "private, max-age=3600");
    res.json({ exercises: rows.map(({ images, ...e }) => ({ ...e, image: images[0] ?? null })) });
  }),
);

catalogRouter.get(
  "/exercises/:id",
  ah(async (req, res) => {
    const exercise = await prisma.exercise.findUnique({ where: { id: idParam(req.params.id) } });
    if (!exercise) throw new HttpError(404, "Exercise not found");
    res.json({ exercise });
  }),
);

/** Fresh juices and milk with their nutrition per 100 ml (see juices.ts for how they are worked out). */
catalogRouter.get("/juices", (_req, res) => {
  res.set("Cache-Control", "private, max-age=3600");
  res.json({ juices: JUICES.map((j) => ({ id: j.id, group: j.group ?? "juice", name: j.name, hindi: j.hindi, emoji: j.emoji, note: j.note, shot: !!j.shot, per100: juicePer100(j) })), sugarTspG: SUGAR_TSP_G });
});

catalogRouter.get("/cigarettes", (_req, res) => {
  res.json({ cigarettes: CIGARETTES, formats: FORMATS });
});

/** Search Open Food Facts (packaged products, barcodes) and USDA (generic foods) for nutrition values. */
catalogRouter.get(
  "/lookup",
  ah(async (req, res) => {
    res.json(await lookup(String(req.query.q ?? ""), req.query.intl === "1"));
  }),
);

/** A USDA food with its portion sizes. */
catalogRouter.get(
  "/lookup/usda/:id",
  ah(async (req, res) => {
    res.json({ food: await usdaFood(String(req.params.id)) });
  }),
);

const foodSchema = z.object({
  name: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(40),
  calories: z.number().min(0).max(5000),
  protein: z.number().min(0).max(500).default(0),
  carbs: z.number().min(0).max(1000).default(0),
  fat: z.number().min(0).max(500).default(0),
  category: z.string().trim().max(40).nullable().optional(),
});
const exerciseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  met: z.number().min(1).max(25),
  category: z.string().trim().min(1).max(40),
});

const idParam = (v: unknown) => {
  const id = Number(v);
  if (!Number.isInteger(id)) throw new HttpError(400, "Bad id");
  return id;
};

/** A food's vitamins and minerals: its recipe, the supplement label, else by name (Indian food tables). */
async function withMicros(food: { id: number; name: string; calories: number; unit: string }) {
  const sup = supplementByName(food.name);
  const micros =
    dishMicros(food.name) ?? (sup && Object.keys(sup[6]).length ? sup[6] : null) ?? (await resolveLocal({ name: food.name, calories: food.calories, unit: food.unit }, food.id));
  return prisma.foodItem.update({ where: { id: food.id }, data: { micros: micros ? (micros as Prisma.InputJsonValue) : Prisma.DbNull } });
}

catalogRouter.post("/foods", requireAdmin, ah(async (req, res) => {
  res.status(201).json({ food: await withMicros(await prisma.foodItem.create({ data: foodSchema.parse(req.body) })) });
}));
catalogRouter.patch("/foods/:id", requireAdmin, ah(async (req, res) => {
  res.json({ food: await withMicros(await prisma.foodItem.update({ where: { id: idParam(req.params.id) }, data: foodSchema.partial().parse(req.body) })) });
}));
catalogRouter.delete("/foods/:id", requireAdmin, ah(async (req, res) => {
  // Past logs keep their own copy of name/calories, so deleting is safe
  await prisma.foodLog.updateMany({ where: { foodItemId: idParam(req.params.id) }, data: { foodItemId: null } });
  await prisma.foodItem.delete({ where: { id: idParam(req.params.id) } });
  res.json({ ok: true });
}));

catalogRouter.post("/exercises", requireAdmin, ah(async (req, res) => {
  res.status(201).json({ exercise: await prisma.exercise.create({ data: exerciseSchema.parse(req.body) }) });
}));
catalogRouter.patch("/exercises/:id", requireAdmin, ah(async (req, res) => {
  res.json({ exercise: await prisma.exercise.update({ where: { id: idParam(req.params.id) }, data: exerciseSchema.partial().parse(req.body) }) });
}));
catalogRouter.delete("/exercises/:id", requireAdmin, ah(async (req, res) => {
  await prisma.exerciseLog.updateMany({ where: { exerciseId: idParam(req.params.id) }, data: { exerciseId: null } });
  await prisma.exercise.delete({ where: { id: idParam(req.params.id) } });
  res.json({ ok: true });
}));
