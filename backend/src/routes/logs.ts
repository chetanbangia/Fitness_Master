import { Router } from "express";
import { z } from "zod";
import { addDays, ah, formatDay, HttpError, parseDay, prisma, round } from "../lib.js";
import { requireMember, requireUser } from "../auth.js";
import { cigaretteById } from "../cigarettes.js";
import { Prisma } from "@prisma/client";
import { rememberFood } from "./myfoods.js";
import { asMicros, microsSchema, scaleMicros } from "../micros.js";
import { juiceById, juiceEntry } from "../juices.js";
import { microsFor } from "../resolve.js";
import { goalsFor, loadDays } from "../analysis.js";
import { isSetBased, sessionCalories, sessionMet, sessionMinutes, setsMinutes, summarize, type SetInput } from "../workouts.js";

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
    /** Custom foods only: vitamins, minerals, fibre and sodium for the whole entry (micros.ts keys). */
    micros: microsSchema.optional(),
    /** A fresh juice from GET /catalog/juices: how many ml, and teaspoons of sugar stirred in. */
    juiceId: z.string().max(40).optional(),
    ml: z.number().min(10).max(2000).optional(),
    sugarTsp: z.number().int().min(0).max(10).default(0),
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
    /** Gym exercises (weights, bodyweight, plyometrics, stretches): every set as done */
    setList: z.array(z.lazy(() => setSchema)).max(30).optional(),
    /** Timed activities only (cardio, sports, yoga): gym exercises take their time from the gym session */
    durationMin: z.number().positive().max(600).optional(),
    /** Timed activities: rounds or reps, e.g. Sun Salutation */
    reps: z.number().int().min(1).max(500).optional(),
    intensity: z.enum(["low", "moderate", "high"]).default("moderate"),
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

// ---------- Workouts: sets and gym sessions ----------

/** One set: weight × reps (weights), reps, seconds (holds, timed drills) or reps in a number of seconds. */
const setSchema = z
  .object({
    weightKg: z.number().min(0).max(600).nullable().optional(),
    reps: z.number().int().min(1).max(1000).nullable().optional(),
    holdSec: z.number().int().min(1).max(3600).nullable().optional(),
  })
  .refine((x) => x.weightKg != null || x.reps != null || x.holdSec != null, "Each set needs a weight, reps or a hold time");

const setRows = (sets: SetInput[], from = 0) =>
  sets.map((x, i) => ({ position: from + i + 1, weightKg: x.weightKg ?? null, reps: x.reps ?? (x.weightKg != null ? 1 : null), holdSec: x.holdSec ?? null }));
const joinNotes = (a: string | null | undefined, b: string | null | undefined) => [a, b].filter((x) => x && x.trim()).join(" · ") || null;
const withSets = { setList: { orderBy: { position: "asc" as const } } };

/** The exercise behind a log: one of the member's own, the library, or just a typed name. */
async function resolveExercise(userId: string, b: { exerciseId?: number; userExerciseId?: string; name?: string }) {
  if (b.userExerciseId) {
    const ex = await prisma.userExercise.findFirst({ where: { id: b.userExerciseId, userId } });
    if (!ex) throw new HttpError(400, "Exercise not found");
    return { name: ex.name, met: ex.met, muscle: ex.muscle, category: ex.category, exerciseId: null, userExerciseId: ex.id };
  }
  if (b.exerciseId) {
    const ex = await prisma.exercise.findUnique({ where: { id: b.exerciseId } });
    if (!ex) throw new HttpError(400, "Exercise not found");
    return { name: ex.name, met: ex.met, muscle: ex.muscle, category: ex.category, exerciseId: ex.id, userExerciseId: null };
  }
  if (!b.name) throw new HttpError(400, "Pick an exercise or type a name");
  return { name: b.name, met: null, muscle: null, category: null, exerciseId: null, userExerciseId: null };
}

const bodyWeight = async (userId: string) => (await prisma.profile.findUnique({ where: { userId } }))?.weightKg ?? 70;
const timedCalories = (met: number | null, intensity: keyof typeof INTENSITY_MET, minutes: number, weightKg: number) =>
  round((met != null ? met * INTENSITY_FACTOR[intensity] : INTENSITY_MET[intensity]) * weightKg * (minutes / 60), 0);

/**
 * Time and calories of a log kept in sets. Gym categories count nothing here: the gym session holds
 * their time. A timed activity logged as sets (30 jumping jacks) gets its time from the sets.
 */
async function setTotals(userId: string, category: string | null, met: number | null, intensity: keyof typeof INTENSITY_MET, sets: SetInput[]) {
  if (isSetBased(category) || !sets.length) return { durationMin: null, caloriesBurned: 0 };
  const durationMin = setsMinutes(sets);
  return { durationMin, caloriesBurned: timedCalories(met, intensity, durationMin, await bodyWeight(userId)) };
}

async function saveExercise(userId: string, b: z.infer<(typeof schemas)["exercise"]>) {
  const ex = await resolveExercise(userId, b);
  const date = parseDay(b.date);
  if (isSetBased(ex.category) || b.setList?.length) {
    const sets = b.setList ?? [];
    if (!sets.length) throw new HttpError(400, "Add at least one set");
    // The same exercise again on the same day: add the sets to that entry instead of a second line
    const existing = await prisma.exerciseLog.findFirst({ where: { userId, date, name: ex.name, source: "manual", category: ex.category }, include: withSets });
    if (existing) {
      const all: SetInput[] = [...existing.setList, ...sets];
      await prisma.$transaction([
        prisma.exerciseSet.createMany({ data: setRows(sets, existing.setList.length).map((r) => ({ ...r, exerciseLogId: existing.id })) }),
        prisma.exerciseLog.update({
          where: { id: existing.id },
          data: { ...summarize(all), ...(await setTotals(userId, ex.category, ex.met, b.intensity, all)), notes: joinNotes(existing.notes, b.notes) },
        }),
      ]);
      return prisma.exerciseLog.findUniqueOrThrow({ where: { id: existing.id }, include: withSets });
    }
    return prisma.exerciseLog.create({
      data: {
        userId,
        date,
        exerciseId: ex.exerciseId,
        userExerciseId: ex.userExerciseId,
        name: ex.name,
        muscle: ex.muscle,
        category: ex.category,
        met: ex.met,
        ...summarize(sets),
        setList: { create: setRows(sets) },
        ...(await setTotals(userId, ex.category, ex.met, b.intensity, sets)),
        intensity: b.intensity,
        notes: b.notes,
      },
      include: withSets,
    });
  }
  if (!b.durationMin) throw new HttpError(400, "Add how long it took");
  return prisma.exerciseLog.create({
    data: {
      userId,
      date,
      exerciseId: ex.exerciseId,
      userExerciseId: ex.userExerciseId,
      name: ex.name,
      muscle: ex.muscle,
      category: ex.category,
      met: ex.met,
      reps: b.reps ?? null,
      durationMin: b.durationMin,
      intensity: b.intensity,
      caloriesBurned: timedCalories(ex.met, b.intensity, b.durationMin, await bodyWeight(userId)),
      notes: b.notes,
    },
    include: withSets,
  });
}

const exerciseEdit = z.object({
  setList: z.array(setSchema).max(30).optional(),
  durationMin: z.number().positive().max(600).optional(),
  reps: z.number().int().min(1).max(500).nullable().optional(),
  intensity: z.enum(["low", "moderate", "high"]).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

/** Edit a logged exercise: its sets, or the time and effort of a timed activity. */
logsRouter.put(
  "/exercise/:id",
  ah(async (req, res) => {
    const b = exerciseEdit.parse(req.body);
    const userId = req.user!.id;
    const log = await prisma.exerciseLog.findFirst({ where: { id: String(req.params.id), userId }, include: withSets });
    if (!log) throw new HttpError(404, "Entry not found");
    if (log.source !== "manual") throw new HttpError(400, "Imported from the iPhone: change it in the Fitness app");
    // A timed activity can switch between total time and sets; gym exercises are always sets
    const toTime = !isSetBased(log.category) && b.durationMin != null && !b.setList?.length;
    if (!toTime && (isSetBased(log.category) || log.setList.length || b.setList?.length)) {
      const sets = b.setList ?? log.setList;
      const intensity = b.intensity ?? (log.intensity as keyof typeof INTENSITY_MET);
      await prisma.$transaction([
        ...(b.setList
          ? [prisma.exerciseSet.deleteMany({ where: { exerciseLogId: log.id } }), prisma.exerciseSet.createMany({ data: setRows(b.setList).map((r) => ({ ...r, exerciseLogId: log.id })) })]
          : []),
        prisma.exerciseLog.update({
          where: { id: log.id },
          data: {
            ...summarize(sets),
            ...(await setTotals(userId, log.category, log.met, intensity, sets)),
            intensity,
            ...(b.notes !== undefined ? { notes: b.notes } : {}),
          },
        }),
      ]);
    } else {
      const durationMin = b.durationMin ?? log.durationMin ?? 30;
      const intensity = b.intensity ?? (log.intensity as keyof typeof INTENSITY_MET);
      await prisma.$transaction([
        prisma.exerciseSet.deleteMany({ where: { exerciseLogId: log.id } }),
        prisma.exerciseLog.update({
          where: { id: log.id },
          data: {
            ...(log.setList.length ? { weightKg: null, holdSec: null, sets: null, reps: null } : {}),
            durationMin,
            intensity,
            caloriesBurned: timedCalories(log.met, intensity, durationMin, await bodyWeight(userId)),
            ...(b.reps !== undefined ? { reps: b.reps } : {}),
            ...(b.notes !== undefined ? { notes: b.notes } : {}),
          },
        }),
      ]);
    }
    res.json({ entry: await prisma.exerciseLog.findUniqueOrThrow({ where: { id: log.id }, include: withSets }) });
  }),
);

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM");
const sessionFields = {
  startTime: clock,
  endTime: clock.nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
};
const checkLength = (startTime: string, endTime: string | null | undefined) => {
  const min = sessionMinutes({ startTime, endTime: endTime ?? null });
  if (min != null && (min < 1 || min > 10 * 60)) throw new HttpError(400, "A gym session must be between 1 minute and 10 hours");
};

/** Gym time: when you arrived and when you left (leave empty while still there). */
logsRouter.post(
  "/session",
  ah(async (req, res) => {
    const b = z.object({ date: day, ...sessionFields }).parse(req.body);
    checkLength(b.startTime, b.endTime);
    const session = await prisma.workoutSession.create({
      data: { userId: req.user!.id, date: parseDay(b.date), startTime: b.startTime, endTime: b.endTime ?? null, notes: b.notes ?? null },
    });
    res.status(201).json({ session });
  }),
);

logsRouter.put(
  "/session/:id",
  ah(async (req, res) => {
    const b = z.object({ startTime: clock.optional(), endTime: sessionFields.endTime, notes: sessionFields.notes }).parse(req.body);
    const s0 = await prisma.workoutSession.findFirst({ where: { id: String(req.params.id), userId: req.user!.id } });
    if (!s0) throw new HttpError(404, "Session not found");
    const startTime = b.startTime ?? s0.startTime;
    const endTime = b.endTime !== undefined ? b.endTime : s0.endTime;
    checkLength(startTime, endTime);
    const session = await prisma.workoutSession.update({
      where: { id: s0.id },
      data: { startTime, endTime, ...(b.notes !== undefined ? { notes: b.notes } : {}) },
    });
    res.json({ session });
  }),
);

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
        const json = (m: ReturnType<typeof scaleMicros>) => (m ? (m as Prisma.InputJsonValue) : Prisma.DbNull);
        if (b.juiceId) {
          const j = juiceById(b.juiceId);
          if (!j) throw new HttpError(400, "Juice not found");
          if (!b.ml) throw new HttpError(400, "Add how much you drank, in ml");
          const e = juiceEntry(j, b.ml, b.sugarTsp);
          entry = await prisma.foodLog.create({
            data: { userId, date: parseDay(b.date), meal: b.meal, quantity: 1, ...e, micros: json(e.micros) },
          });
        } else if (b.userFoodId) {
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
              micros: json(scaleMicros(asMicros(uf.micros), b.quantity)),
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
              micros: json(scaleMicros(asMicros(item.micros), b.quantity)),
              // A drink from the food list (black coffee from the Drink sheet): its ml count toward water
              ...(b.ml ? { fluidMl: b.ml } : {}),
            },
          });
        } else {
          if (!b.name || b.calories === undefined) {
            throw new HttpError(400, "Pick a food from the list, or give a name and calories");
          }
          // Values typed from a label or from the lookup; else worked out from the name (a dish or an Indian food)
          const micros = await microsFor(b.micros, { name: b.name, calories: b.calories, quantity: b.quantity, unit: b.unit });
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
              micros: json(micros),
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
            micros,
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
        entry = await saveExercise(userId, schemas.exercise.parse(req.body));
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
      case "session": result = await prisma.workoutSession.deleteMany({ where }); break;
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
  const [food, drink, alcohol, smoking, exercise, other, checkin, metrics, sessions, weightKg] = await Promise.all([
    prisma.foodLog.findMany({ where, orderBy: order }),
    prisma.drinkLog.findMany({ where, orderBy: order }),
    prisma.alcoholLog.findMany({ where, orderBy: order }),
    prisma.smokingLog.findMany({ where, orderBy: order }),
    prisma.exerciseLog.findMany({ where, orderBy: order, include: withSets }),
    prisma.otherActivity.findMany({ where, orderBy: order }),
    prisma.checkin.findUnique({ where: { userId_date: { userId, date } } }),
    prisma.healthMetric.findMany({ where }),
    prisma.workoutSession.findMany({ where, orderBy: { startTime: "asc" } }),
    bodyWeight(userId),
  ]);
  const met = sessionMet(exercise);
  return {
    date: formatDay(date),
    food,
    drink,
    alcohol,
    smoking,
    exercise,
    sessions: sessions.map((x) => {
      const minutes = sessionMinutes(x);
      return { ...x, minutes, caloriesBurned: minutes != null ? sessionCalories(minutes, met, weightKg) : null };
    }),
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
