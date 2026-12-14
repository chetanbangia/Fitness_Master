import { Router } from "express";
import { z } from "zod";
import { addDays, ah, formatDay, HttpError, parseDay, prisma, round } from "../lib.js";
import { requireMember, requireUser } from "../auth.js";
import { cigaretteById } from "../cigarettes.js";
import { rememberFood } from "./myfoods.js";
import { goalsFor, loadDays } from "../analysis.js";

export const logsRouter = Router();
logsRouter.use(requireUser, requireMember);

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD");

const schemas = {
  food: z.object({
    date: day,
    meal: z.enum(["breakfast", "lunch", "dinner", "snack"]),
    foodItemId: z.number().int().optional(),
    /** One of the member's saved foods, salads or meals (GET /me/foods) */
    userFoodId: z.string().max(40).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    quantity: z.number().positive().max(100),
    // Only for custom foods (no foodItemId): total values for the whole entry
    calories: z.number().min(0).max(10000).optional(),
    protein: z.number().min(0).max(1000).optional(),
    carbs: z.number().min(0).max(2000).optional(),
    fat: z.number().min(0).max(1000).optional(),
    /** Custom foods only: the portion, e.g. "1 cup (90 g)" or "Whole pack (500 ml)". */
    unit: z.string().trim().min(1).max(80).optional(),
  }),
  drink: z.object({
    date: day,
    type: z.enum(["water", "tea", "coffee", "juice", "soft_drink", "milk", "other"]),
    quantityMl: z.number().positive().max(5000),
  }),
  alcohol: z.object({
    date: day,
    drinkType: z.enum(["whisky", "rum", "vodka", "gin", "brandy", "beer", "wine", "other"]),
    pegs: z.number().positive().max(50),
    pegMl: z.number().positive().max(1000),
    abv: z.number().min(0.5).max(80),
  }),
  smoking: z.object({
    date: day,
    type: z.enum(["cigarette", "bidi", "vape", "hookah", "other"]),
    count: z.number().int().min(1).max(100),
    /** A cigarette from GET /catalog/cigarettes, or "pack" with the values printed on the pack. */
    product: z.string().max(60).optional(),
    productName: z.string().trim().min(1).max(80).optional(),
    nicotineMg: z.number().min(0).max(5).optional(),
    tarMg: z.number().min(0).max(100).optional(),
    coMg: z.number().min(0).max(60).optional(),
  }),
  exercise: z.object({
    date: day,
    exerciseId: z.number().int().optional(),
    /** One of the member's own exercises (GET /me/exercises) */
    userExerciseId: z.string().max(40).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    durationMin: z.number().positive().max(600),
    /** Heaviest set: weight (kg) × reps, and how many sets */
    weightKg: z.number().min(0).max(600).optional(),
    reps: z.number().int().min(1).max(100).optional(),
    sets: z.number().int().min(1).max(30).optional(),
    /** Stretches: seconds each hold */
    holdSec: z.number().int().min(5).max(600).optional(),
    intensity: z.enum(["low", "moderate", "high"]),
    notes: z.string().trim().max(500).optional(),
  }),
  other: z.object({
    date: day,
    name: z.string().trim().min(1).max(120),
    durationMin: z.number().positive().max(1440).optional(),
    notes: z.string().trim().max(500).optional(),
  }),
};

type LogType = keyof typeof schemas;
const isLogType = (t: string): t is LogType => t in schemas;

/** Grams of pure alcohol / 10 g = standard drinks (WHO / India convention). */
export function standardDrinks(pegs: number, pegMl: number, abv: number) {
  return round((pegs * pegMl * (abv / 100) * 0.789) / 10, 2);
}

const INTENSITY_MET = { low: 3, moderate: 5, high: 8 } as const;
const INTENSITY_FACTOR = { low: 0.8, moderate: 1, high: 1.2 } as const;

logsRouter.post(
  "/:type",
  ah(async (req, res) => {
    const type = String(req.params.type);
    if (!isLogType(type)) throw new HttpError(404, "Unknown log type");
    const userId = req.user!.id;

    let entry: unknown;
    switch (type) {
      case "food": {
        const b = schemas.food.parse(req.body);
        if (b.userFoodId) {
          const uf = await prisma.userFood.findFirst({ where: { id: b.userFoodId, userId } });
          if (!uf) throw new HttpError(400, "Saved food not found");
          entry = await prisma.foodLog.create({
            data: {
              userId,
              date: parseDay(b.date),
              meal: b.meal,
              userFoodId: uf.id,
              name: uf.name,
              quantity: b.quantity,
              unit: uf.unit,
              calories: round(uf.calories * b.quantity),
              protein: round(uf.protein * b.quantity),
              carbs: round(uf.carbs * b.quantity),
              fat: round(uf.fat * b.quantity),
            },
          });
          await prisma.userFood.update({ where: { id: uf.id }, data: { timesUsed: { increment: 1 }, lastUsedAt: new Date() } });
        } else if (b.foodItemId) {
          const item = await prisma.foodItem.findUnique({ where: { id: b.foodItemId } });
          if (!item) throw new HttpError(400, "Food not found");
          entry = await prisma.foodLog.create({
            data: {
              userId,
              date: parseDay(b.date),
              meal: b.meal,
              foodItemId: item.id,
              name: item.name,
              quantity: b.quantity,
              unit: item.unit,
              calories: round(item.calories * b.quantity),
              protein: round(item.protein * b.quantity),
              carbs: round(item.carbs * b.quantity),
              fat: round(item.fat * b.quantity),
            },
          });
        } else {
          if (!b.name || b.calories === undefined) {
            throw new HttpError(400, "Pick a food from the list, or give a name and calories");
          }
          entry = await prisma.foodLog.create({
            data: {
              userId,
              date: parseDay(b.date),
              meal: b.meal,
              name: b.name,
              quantity: b.quantity,
              unit: b.unit ?? "serving",
              calories: b.calories,
              protein: b.protein ?? 0,
              carbs: b.carbs ?? 0,
              fat: b.fat ?? 0,
            },
          });
          // Saved to My foods, so it can be added again in one tap
          const saved = await rememberFood(userId, {
            name: b.name,
            unit: b.unit ?? "serving",
            quantity: b.quantity,
            calories: b.calories,
            protein: b.protein ?? 0,
            carbs: b.carbs ?? 0,
            fat: b.fat ?? 0,
          });
          entry = await prisma.foodLog.update({ where: { id: (entry as { id: string }).id }, data: { userFoodId: saved.id } });
        }
        break;
      }
      case "drink": {
        const b = schemas.drink.parse(req.body);
        entry = await prisma.drinkLog.create({ data: { userId, ...b, date: parseDay(b.date) } });
        break;
      }
      case "alcohol": {
        const b = schemas.alcohol.parse(req.body);
        entry = await prisma.alcoholLog.create({
          data: { userId, ...b, date: parseDay(b.date), standardDrinks: standardDrinks(b.pegs, b.pegMl, b.abv) },
        });
        break;
      }
      case "smoking": {
        const b = schemas.smoking.parse(req.body);
        let product: { product: string; productName: string; nicotineMg: number | null; tarMg: number | null; coMg: number | null } | null = null;
        if (b.product === "pack") {
          if (b.nicotineMg === undefined && b.tarMg === undefined && b.coMg === undefined) {
            throw new HttpError(400, "Enter at least one value from the pack");
          }
          product = {
            product: "pack",
            productName: b.productName ?? "From the pack",
            nicotineMg: b.nicotineMg ?? null,
            tarMg: b.tarMg ?? null,
            coMg: b.coMg ?? null,
          };
        } else if (b.product) {
          const c = cigaretteById(b.product);
          if (!c) throw new HttpError(400, "Unknown cigarette");
          product = { product: c.id, productName: c.name, nicotineMg: c.nicotineMg, tarMg: c.tarMg, coMg: c.coMg };
        }
        entry = await prisma.smokingLog.create({
          data: {
            userId,
            date: parseDay(b.date),
            // The product decides cigarette vs bidi
            type: product && product.product !== "pack" ? cigaretteById(product.product)!.type : b.type,
            count: b.count,
            ...product,
          },
        });
        break;
      }
      case "exercise": {
        const b = schemas.exercise.parse(req.body);
        let name = b.name;
        let met: number = INTENSITY_MET[b.intensity];
        let muscle: string | null = null;
        if (b.userExerciseId) {
          const ex = await prisma.userExercise.findFirst({ where: { id: b.userExerciseId, userId } });
          if (!ex) throw new HttpError(400, "Exercise not found");
          name = ex.name;
          met = ex.met * INTENSITY_FACTOR[b.intensity];
          muscle = ex.muscle;
        } else if (b.exerciseId) {
          const ex = await prisma.exercise.findUnique({ where: { id: b.exerciseId } });
          if (!ex) throw new HttpError(400, "Exercise not found");
          name = ex.name;
          met = ex.met * INTENSITY_FACTOR[b.intensity];
          muscle = ex.muscle;
        }
        if (!name) throw new HttpError(400, "Pick an exercise or type a name");
        const profile = await prisma.profile.findUnique({ where: { userId } });
        const weight = profile?.weightKg ?? 70;
        entry = await prisma.exerciseLog.create({
          data: {
            userId,
            date: parseDay(b.date),
            exerciseId: b.userExerciseId ? null : (b.exerciseId ?? null),
            userExerciseId: b.userExerciseId ?? null,
            name,
            muscle,
            weightKg: b.weightKg ?? null,
            // Bodyweight moves and stretches have reps or holds and sets without a weight
            reps: b.reps ?? (b.weightKg != null ? 1 : null),
            sets: b.sets ?? null,
            holdSec: b.holdSec ?? null,
            durationMin: b.durationMin,
            intensity: b.intensity,
            caloriesBurned: round(met * weight * (b.durationMin / 60), 0),
            notes: b.notes,
          },
        });
        break;
      }
      case "other": {
        const b = schemas.other.parse(req.body);
        entry = await prisma.otherActivity.create({ data: { userId, ...b, date: parseDay(b.date) } });
        break;
      }
    }
    res.status(201).json({ entry });
  }),
);

logsRouter.delete(
  "/:type/:id",
  ah(async (req, res) => {
    const type = String(req.params.type);
    const where = { id: String(req.params.id), userId: req.user!.id };
    let result: { count: number };
    switch (type) {
      case "food": result = await prisma.foodLog.deleteMany({ where }); break;
      case "drink": result = await prisma.drinkLog.deleteMany({ where }); break;
      case "alcohol": result = await prisma.alcoholLog.deleteMany({ where }); break;
      case "smoking": result = await prisma.smokingLog.deleteMany({ where }); break;
      case "exercise": result = await prisma.exerciseLog.deleteMany({ where }); break;
      case "other": result = await prisma.otherActivity.deleteMany({ where }); break;
      default: throw new HttpError(404, "Unknown log type");
    }
    if (result.count === 0) throw new HttpError(404, "Entry not found");
    res.json({ ok: true });
  }),
);

// ---------- Daily check-in (sleep / mood / stress / weight) ----------

const checkinSchema = z.object({
  date: day,
  sleepHours: z.number().min(0).max(24).nullable().optional(),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  stress: z.number().int().min(1).max(5).nullable().optional(),
  weightKg: z.number().min(20).max(400).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

logsRouter.put(
  "/checkin",
  ah(async (req, res) => {
    const { date, ...data } = checkinSchema.parse(req.body);
    const userId = req.user!.id;
    const d = parseDay(date);
    const checkin = await prisma.checkin.upsert({
      where: { userId_date: { userId, date: d } },
      create: { userId, date: d, ...data },
      update: data,
    });
    // Keep profile weight current so calorie-burn estimates stay accurate
    if (data.weightKg) {
      await prisma.profile.upsert({
        where: { userId },
        create: { userId, weightKg: data.weightKg },
        update: { weightKg: data.weightKg },
      });
    }
    res.json({ checkin });
  }),
);

/** Everything logged for one day. */
export async function getDay(userId: string, dayStr: string) {
  const date = parseDay(dayStr);
  const where = { userId, date };
  const order = { createdAt: "asc" as const };
  const [food, drink, alcohol, smoking, exercise, other, checkin, metrics] = await Promise.all([
    prisma.foodLog.findMany({ where, orderBy: order }),
    prisma.drinkLog.findMany({ where, orderBy: order }),
    prisma.alcoholLog.findMany({ where, orderBy: order }),
    prisma.smokingLog.findMany({ where, orderBy: order }),
    prisma.exerciseLog.findMany({ where, orderBy: order }),
    prisma.otherActivity.findMany({ where, orderBy: order }),
    prisma.checkin.findUnique({ where: { userId_date: { userId, date } } }),
    prisma.healthMetric.findMany({ where }),
  ]);
  return {
    date: formatDay(date),
    food,
    drink,
    alcohol,
    smoking,
    exercise,
    other,
    checkin,
    health: Object.fromEntries(metrics.map((m) => [m.metric, m.value])),
  };
}

logsRouter.get(
  "/day",
  ah(async (req, res) => {
    res.json(await getDay(req.user!.id, String(req.query.date ?? "")));
  }),
);

/** One month at a glance for the calendar: what was eaten each day, plus smoking, alcohol and sleep. */
logsRouter.get(
  "/month",
  ah(async (req, res) => {
    const m = String(req.query.month ?? "");
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new HttpError(400, "month must be YYYY-MM");
    const userId = req.user!.id;
    const from = parseDay(`${m}-01`);
    const to = addDays(new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1)), -1);
    const profile = await prisma.profile.findUnique({ where: { userId } });
    const goals = goalsFor(profile);
    const [days, items] = await Promise.all([
      loadDays(userId, from, to, goals),
      prisma.foodLog.groupBy({ by: ["date"], where: { userId, date: { gte: from, lte: to } }, _count: { _all: true } }),
    ]);
    const counts = new Map(items.map((i) => [formatDay(i.date), i._count._all]));
    res.json({
      month: m,
      goals: { calorieGoal: goals.calorieGoal, proteinG: goals.proteinG, sleepGoalHours: goals.sleepGoalHours },
      days: days.map((d) => ({
        date: d.date,
        foods: counts.get(d.date) ?? 0,
        calories: d.calories,
        protein: d.protein,
        cigarettes: d.cigarettes,
        standardDrinks: d.standardDrinks,
        sleepHours: d.sleepHours,
        exerciseMin: d.exerciseMin,
        score: d.score,
      })),
    });
  }),
);
