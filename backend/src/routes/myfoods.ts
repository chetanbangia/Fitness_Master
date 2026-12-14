import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { ah, HttpError, prisma, round } from "../lib.js";
import { requireMember, requireUser } from "../auth.js";
import { addMicros, microsSchema, scaleMicros, type Micros } from "../micros.js";
import { resolveLocal } from "../resolve.js";

/** A member's own foods, salads and meals: saved once, added again in one tap. */
export const myFoodsRouter = Router();
myFoodsRouter.use(requireUser, requireMember);

const ingredient = z.object({
  name: z.string().trim().min(1).max(120),
  amount: z.string().trim().max(80).default(""),
  calories: z.number().min(0).max(10000),
  protein: z.number().min(0).max(1000).default(0),
  carbs: z.number().min(0).max(2000).default(0),
  fat: z.number().min(0).max(1000).default(0),
  /** Vitamins and minerals of this ingredient as used (micros.ts keys), when its source knows them. */
  micros: microsSchema.optional(),
});

const foodSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["food", "salad", "meal"]).default("food"),
  unit: z.string().trim().min(1).max(80).default("serving"),
  /** Per portion. Ignored when ingredients are given: then the totals ÷ servings are used. */
  calories: z.number().min(0).max(10000).optional(),
  protein: z.number().min(0).max(1000).default(0),
  carbs: z.number().min(0).max(2000).default(0),
  fat: z.number().min(0).max(1000).default(0),
  ingredients: z.array(ingredient).max(40).optional(),
  servings: z.number().positive().max(50).default(1),
  /** Per portion, for a food typed in by hand (from the label). */
  micros: microsSchema.optional(),
});

/**
 * Per-portion vitamins and minerals: summed from the ingredients, else as typed. An ingredient or food
 * typed in by hand without values is looked up by name (a built-in dish or an Indian food).
 */
async function microsOf(b: z.infer<typeof foodSchema>): Promise<Micros | null> {
  if (b.ingredients?.length) {
    const each = await Promise.all(b.ingredients.map(async (i) => scaleMicros(i.micros, 1) ?? (await resolveLocal({ name: i.name, calories: i.calories, unit: i.amount }))));
    // An ingredient nobody knows (a dressing, a pinch of salt) leaves the rest counted
    return scaleMicros(addMicros(each), 1 / b.servings);
  }
  return scaleMicros(b.micros, 1) ?? (await resolveLocal({ name: b.name, calories: b.calories ?? 0, unit: b.unit }));
}

/** Per-portion values: from the ingredients when there are any, else as typed. */
function values(b: z.infer<typeof foodSchema>) {
  if (b.ingredients?.length) {
    const sum = (k: "calories" | "protein" | "carbs" | "fat") => b.ingredients!.reduce((s, i) => s + i[k], 0) / b.servings;
    return { calories: round(sum("calories"), 0), protein: round(sum("protein"), 1), carbs: round(sum("carbs"), 1), fat: round(sum("fat"), 1) };
  }
  if (b.calories === undefined) throw new HttpError(400, "Enter the calories, or add ingredients");
  return { calories: b.calories, protein: b.protein, carbs: b.carbs, fat: b.fat };
}

myFoodsRouter.get(
  "/",
  ah(async (req, res) => {
    const foods = await prisma.userFood.findMany({
      where: { userId: req.user!.id },
      orderBy: [{ lastUsedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    });
    res.json({ foods });
  }),
);

myFoodsRouter.post(
  "/",
  ah(async (req, res) => {
    const b = foodSchema.parse(req.body);
    const data = {
      name: b.name,
      kind: b.kind,
      unit: b.unit,
      ...values(b),
      micros: (await microsOf(b)) ?? Prisma.DbNull,
      ingredients: b.ingredients?.length ? (b.ingredients as Prisma.InputJsonValue) : Prisma.DbNull,
      servings: b.ingredients?.length ? b.servings : 1,
    };
    // Same name again = update it, so the list never has duplicates
    const food = await prisma.userFood.upsert({
      where: { userId_name: { userId: req.user!.id, name: b.name } },
      create: { userId: req.user!.id, ...data },
      update: data,
    });
    res.status(201).json({ food });
  }),
);

myFoodsRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const r = await prisma.userFood.deleteMany({ where: { id: String(req.params.id), userId: req.user!.id } });
    if (!r.count) throw new HttpError(404, "Not found");
    res.json({ ok: true });
  }),
);

/**
 * Custom foods logged by hand or from the online lookup are saved here automatically.
 * Values are stored per one portion (the logged totals ÷ quantity).
 */
export async function rememberFood(
  userId: string,
  f: { name: string; unit: string; quantity: number; calories: number; protein: number; carbs: number; fat: number; micros?: Micros | null },
) {
  const q = f.quantity > 0 ? f.quantity : 1;
  const per = {
    unit: f.unit,
    micros: scaleMicros(f.micros, 1 / q) ?? Prisma.DbNull,
    calories: round(f.calories / q, 0),
    protein: round(f.protein / q, 1),
    carbs: round(f.carbs / q, 1),
    fat: round(f.fat / q, 1),
  };
  const existing = await prisma.userFood.findUnique({ where: { userId_name: { userId, name: f.name } } });
  const used = { timesUsed: { increment: 1 }, lastUsedAt: new Date() };
  if (!existing) return prisma.userFood.create({ data: { userId, name: f.name, ...per, timesUsed: 1, lastUsedAt: new Date() } });
  // A salad or meal built from ingredients keeps its recipe; a typed-in food takes the latest values
  return prisma.userFood.update({ where: { id: existing.id }, data: existing.ingredients ? used : { ...per, ...used } });
}
