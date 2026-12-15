/**
 * Seeds the food and exercise lists. Safe to run many times (upserts by name).
 * Values are approximate per unit (sources: IFCT 2017 / USDA, rounded).
 *
 * Also creates the starting accounts listed in BOOTSTRAP_ACCOUNTS (see below), so
 * passwords live in the server's environment, never in git.
 */
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma, PrismaClient } from "@prisma/client";
import { seedLibrary } from "./library.js";
import { dishMicros, RECIPES } from "./recipes.js";
import { addMicros, asMicros, scaleMicros, type Micros } from "./micros.js";
import { completeMicros, resolveLocal, resolveOnline, type Named } from "./resolve.js";
import { SUPPLEMENT_CATEGORY, SUPPLEMENTS, supplementByName } from "./supplements.js";
import { juiceById, juiceEntry } from "./juices.js";

const prisma = new PrismaClient();

// [name, unit, kcal, protein g, carbs g, fat g, category]
const foods: [string, string, number, number, number, number, string][] = [
  // Breads & grains
  ["Roti / Chapati", "1 roti (40 g)", 120, 3.5, 20, 3, "Grains"],
  ["Paratha (plain)", "1 paratha", 260, 5, 32, 12, "Grains"],
  ["Aloo Paratha", "1 paratha", 300, 6, 40, 13, "Grains"],
  ["Naan", "1 naan", 290, 9, 50, 6, "Grains"],
  ["Puri", "1 puri", 100, 1.5, 11, 5.5, "Grains"],
  ["White Rice (cooked)", "1 bowl (150 g)", 195, 4, 42, 0.5, "Grains"],
  ["Brown Rice (cooked)", "1 bowl (150 g)", 165, 3.5, 34, 1.3, "Grains"],
  ["Jeera Rice", "1 bowl (150 g)", 240, 4, 42, 6, "Grains"],
  ["Biryani (chicken)", "1 plate (300 g)", 500, 25, 60, 18, "Grains"],
  ["Veg Pulao", "1 bowl (200 g)", 280, 6, 45, 8, "Grains"],
  ["Poha", "1 plate (200 g)", 270, 5, 45, 8, "Grains"],
  ["Upma", "1 plate (200 g)", 250, 6, 38, 8, "Grains"],
  ["Oats (cooked with milk)", "1 bowl", 250, 10, 38, 6, "Grains"],
  ["Bread (white)", "1 slice", 70, 2.5, 13, 1, "Grains"],
  ["Bread (brown)", "1 slice", 65, 3, 11, 1, "Grains"],
  ["Cornflakes with milk", "1 bowl", 220, 7, 40, 4, "Grains"],
  // South Indian
  ["Idli", "1 idli", 60, 2, 12, 0.4, "South Indian"],
  ["Plain Dosa", "1 dosa", 170, 4, 28, 5, "South Indian"],
  ["Masala Dosa", "1 dosa", 360, 7, 50, 15, "South Indian"],
  ["Vada (medu)", "1 vada", 140, 4, 14, 8, "South Indian"],
  ["Sambar", "1 bowl (150 ml)", 130, 6, 18, 4, "South Indian"],
  ["Coconut Chutney", "2 tbsp", 70, 1, 3, 6, "South Indian"],
  ["Uttapam", "1 uttapam", 210, 6, 34, 6, "South Indian"],
  // Dal & curries
  ["Dal (toor/moong)", "1 bowl (150 ml)", 150, 9, 20, 4, "Dal & Curry"],
  ["Dal Makhani", "1 bowl (150 g)", 280, 10, 25, 15, "Dal & Curry"],
  ["Rajma", "1 bowl (150 g)", 210, 10, 30, 6, "Dal & Curry"],
  ["Chole", "1 bowl (150 g)", 240, 10, 32, 8, "Dal & Curry"],
  ["Paneer Butter Masala", "1 bowl (150 g)", 380, 14, 12, 30, "Dal & Curry"],
  ["Palak Paneer", "1 bowl (150 g)", 270, 13, 10, 20, "Dal & Curry"],
  ["Mixed Veg Sabzi", "1 bowl (150 g)", 150, 4, 15, 8, "Dal & Curry"],
  ["Aloo Sabzi", "1 bowl (150 g)", 180, 3, 25, 8, "Dal & Curry"],
  ["Bhindi Fry", "1 bowl (100 g)", 140, 2.5, 10, 10, "Dal & Curry"],
  ["Kadhi", "1 bowl (150 ml)", 160, 5, 12, 10, "Dal & Curry"],
  ["Chicken Curry", "1 bowl (150 g)", 300, 25, 8, 18, "Dal & Curry"],
  ["Butter Chicken", "1 bowl (150 g)", 400, 25, 10, 28, "Dal & Curry"],
  ["Mutton Curry", "1 bowl (150 g)", 360, 24, 6, 26, "Dal & Curry"],
  ["Fish Curry", "1 bowl (150 g)", 240, 22, 6, 14, "Dal & Curry"],
  ["Egg Curry", "1 bowl (2 eggs)", 260, 14, 8, 19, "Dal & Curry"],
  // Combos & thali, in full and half plates. Built from the single dishes above:
  // a full plate is about 250 g rice (or 2 breads) with a large bowl of curry; a half plate is half that.
  ["Rajma Chawal – Full Plate", "1 full plate (rajma 200 g + rice 250 g)", 605, 20, 110, 9, "Combos & Thali"],
  ["Rajma Chawal – Half Plate", "1 half plate (rajma 100 g + rice 125 g)", 300, 10, 55, 4.5, "Combos & Thali"],
  ["Kadhi Chawal – Full Plate", "1 full plate (kadhi 250 ml + rice 250 g)", 590, 15, 90, 17.5, "Combos & Thali"],
  ["Kadhi Chawal – Half Plate", "1 half plate (kadhi 125 ml + rice 125 g)", 295, 7.5, 45, 9, "Combos & Thali"],
  ["Chole Chawal – Full Plate", "1 full plate (chole 200 g + rice 250 g)", 645, 20, 113, 11.5, "Combos & Thali"],
  ["Chole Chawal – Half Plate", "1 half plate (chole 100 g + rice 125 g)", 325, 10, 56, 6, "Combos & Thali"],
  ["Dal Chawal – Full Plate", "1 full plate (dal 250 ml + rice 250 g)", 575, 22, 103, 7.5, "Combos & Thali"],
  ["Dal Chawal – Half Plate", "1 half plate (dal 125 ml + rice 125 g)", 290, 11, 52, 4, "Combos & Thali"],
  ["Chole Bhature – Full Plate", "1 full plate (2 bhature + chole)", 840, 22, 108, 36, "Combos & Thali"],
  ["Chole Bhature – Half Plate", "1 half plate (1 bhatura + chole)", 420, 11, 54, 18, "Combos & Thali"],
  ["Chole Kulche – Full Plate", "1 full plate (2 kulche + chole)", 640, 22, 102, 16, "Combos & Thali"],
  ["Chole Kulche – Half Plate", "1 half plate (1 kulcha + chole)", 320, 11, 51, 8, "Combos & Thali"],
  ["Puri Sabzi – Full Plate", "1 full plate (4 puri + aloo sabzi)", 580, 9, 69, 30, "Combos & Thali"],
  ["Puri Sabzi – Half Plate", "1 half plate (2 puri + aloo sabzi)", 290, 4.5, 34.5, 15, "Combos & Thali"],
  ["Chicken Curry Chawal – Full Plate", "1 full plate (curry 200 g + rice 250 g)", 725, 40, 81, 25, "Combos & Thali"],
  ["Chicken Curry Chawal – Half Plate", "1 half plate (curry 100 g + rice 125 g)", 360, 20, 40, 12.5, "Combos & Thali"],
  ["Veg Thali – Full Plate", "1 full thali (2 roti, rice, dal, sabzi, raita)", 845, 29, 125, 24.5, "Combos & Thali"],
  ["Veg Thali – Half Plate", "1 half thali (1 roti, half rice, dal, sabzi)", 425, 15, 63, 12, "Combos & Thali"],
  // Protein
  ["Boiled Egg", "1 egg", 78, 6, 0.6, 5, "Protein"],
  ["Omelette (2 eggs)", "1 omelette", 200, 13, 2, 15, "Protein"],
  ["Chicken Breast (grilled)", "100 g", 165, 31, 0, 3.6, "Protein"],
  ["Tandoori Chicken", "2 pieces (200 g)", 300, 40, 5, 13, "Protein"],
  ["Paneer (raw)", "100 g", 265, 18, 3, 20, "Protein"],
  ["Soya Chunks (cooked)", "1 bowl (50 g dry)", 170, 26, 16, 0.3, "Protein"],
  ["Whey Protein", "1 scoop (30 g)", 120, 24, 3, 1.5, "Protein"],
  ["Sprouts Salad", "1 bowl", 120, 8, 18, 1, "Protein"],
  // Dairy
  ["Curd / Dahi", "1 bowl (150 g)", 90, 5, 7, 4.5, "Dairy"],
  ["Raita", "1 bowl (150 g)", 110, 5, 8, 6, "Dairy"],
  ["Milk (toned)", "1 glass (250 ml)", 145, 8, 12, 7.5, "Dairy"],
  ["Lassi (sweet)", "1 glass (250 ml)", 220, 7, 35, 6, "Dairy"],
  ["Buttermilk / Chaas", "1 glass (250 ml)", 40, 2, 4, 1.5, "Dairy"],
  // Snacks & street food
  ["Samosa", "1 samosa", 260, 4, 28, 15, "Snacks"],
  ["Pakora", "5 pieces", 230, 5, 20, 14, "Snacks"],
  ["Pav Bhaji", "1 plate (2 pav)", 450, 10, 60, 18, "Snacks"],
  ["Vada Pav", "1 vada pav", 290, 6, 40, 12, "Snacks"],
  ["Pani Puri", "6 puris", 210, 4, 32, 7, "Snacks"],
  ["Bhel Puri", "1 plate", 250, 6, 40, 7, "Snacks"],
  ["Dhokla", "2 pieces", 150, 6, 22, 4, "Snacks"],
  ["Maggi / Instant Noodles", "1 pack", 350, 8, 50, 13, "Snacks"],
  ["Chips", "1 small pack (50 g)", 270, 3, 27, 17, "Snacks"],
  ["Namkeen / Bhujia", "1 handful (30 g)", 160, 4, 14, 10, "Snacks"],
  ["Biscuits (Marie)", "2 biscuits", 60, 1, 10, 1.5, "Snacks"],
  ["Peanuts (roasted)", "1 handful (30 g)", 170, 7.5, 5, 14, "Snacks"],
  ["Almonds", "10 almonds", 70, 2.5, 2.5, 6, "Snacks"],
  // Fast food
  ["Pizza", "1 slice", 280, 12, 32, 11, "Fast Food"],
  ["Burger (veg)", "1 burger", 350, 9, 45, 14, "Fast Food"],
  ["Burger (chicken)", "1 burger", 420, 20, 40, 20, "Fast Food"],
  ["French Fries", "1 medium", 340, 4, 44, 16, "Fast Food"],
  ["Momos (steamed)", "6 pieces", 210, 9, 30, 6, "Fast Food"],
  ["Chicken Roll / Kathi Roll", "1 roll", 400, 18, 42, 18, "Fast Food"],
  ["Sandwich (veg grilled)", "1 sandwich", 280, 8, 36, 11, "Fast Food"],
  // Fruit & veg
  ["Banana", "1 medium", 105, 1.3, 27, 0.4, "Fruit"],
  ["Apple", "1 medium", 95, 0.5, 25, 0.3, "Fruit"],
  ["Orange", "1 medium", 62, 1.2, 15, 0.2, "Fruit"],
  ["Mango", "1 cup (165 g)", 100, 1.4, 25, 0.6, "Fruit"],
  ["Papaya", "1 cup (145 g)", 62, 0.7, 16, 0.4, "Fruit"],
  ["Watermelon", "1 cup (150 g)", 45, 0.9, 11, 0.2, "Fruit"],
  ["Green Salad", "1 bowl", 40, 1.5, 8, 0.3, "Vegetables"],
  // Sweets
  ["Gulab Jamun", "1 piece", 150, 2, 22, 6, "Sweets"],
  ["Rasgulla", "1 piece", 120, 2, 25, 1.5, "Sweets"],
  ["Jalebi", "2 pieces (50 g)", 200, 1.5, 30, 9, "Sweets"],
  ["Kheer", "1 bowl (150 g)", 250, 6, 38, 8, "Sweets"],
  ["Halwa (suji/gajar)", "1 bowl (100 g)", 300, 4, 40, 14, "Sweets"],
  ["Ice Cream", "1 scoop (70 g)", 140, 2.5, 16, 7, "Sweets"],
  ["Chocolate (milk)", "1 small bar (25 g)", 135, 2, 15, 8, "Sweets"],
  // Drinks with calories (logged as food)
  ["Tea with milk & sugar", "1 cup", 60, 1.5, 9, 1.8, "Beverages"],
  ["Coffee with milk & sugar", "1 cup", 70, 2, 10, 2, "Beverages"],
  // Black coffee: USDA instant coffee powder (FDC 171893) per gram; about 45 mg caffeine a sachet
  ["Black coffee (Nescafé Rs 2 sachet)", "1 sachet (1.5 g) in water", 5, 0.2, 1.1, 0, "Beverages"],
  ["Black coffee (instant, 1 tsp)", "1 cup (2 g coffee)", 7, 0.2, 1.5, 0, "Beverages"],
  ["Black coffee + 1 tsp sugar", "1 cup (1 sachet + 5 g sugar)", 25, 0.2, 6.1, 0, "Beverages"],
  ["Black coffee (filter / brewed)", "1 cup (240 ml)", 2, 0.3, 0, 0, "Beverages"],
  ["Soft Drink (cola)", "1 can (330 ml)", 140, 0, 35, 0, "Beverages"],
  ["Fresh Juice", "1 glass (250 ml)", 115, 1, 27, 0.3, "Beverages"],
  ["Beer (calories)", "1 pint (500 ml)", 215, 2, 18, 0, "Beverages"],
  ["Whisky (calories)", "1 peg (30 ml)", 70, 0, 0, 0, "Beverages"],
];

// [name, MET, category] — MET values from the Compendium of Physical Activities
const exercises: [string, number, string][] = [
  ["Walking (moderate pace)", 3.5, "Cardio"],
  ["Brisk Walking", 4.3, "Cardio"],
  ["Running (8 km/h)", 8.3, "Cardio"],
  ["Running (10 km/h)", 9.8, "Cardio"],
  ["Treadmill", 7, "Cardio"],
  ["Cycling (outdoor)", 7.5, "Cardio"],
  ["Stationary Bike", 6.8, "Cardio"],
  ["Elliptical / Cross Trainer", 5, "Cardio"],
  ["Stair Climber", 9, "Cardio"],
  ["Rowing Machine", 7, "Cardio"],
  ["Skipping Rope", 11, "Cardio"],
  ["Swimming", 7, "Cardio"],
  ["HIIT", 8, "Cardio"],
  ["Weight Training (general)", 5, "Gym sessions"],
  ["Chest & Triceps", 5, "Gym sessions"],
  ["Back & Biceps", 5, "Gym sessions"],
  ["Legs", 6, "Gym sessions"],
  ["Shoulders", 5, "Gym sessions"],
  ["Full Body Workout", 6, "Gym sessions"],
  ["Deadlift / Powerlifting", 6, "Gym sessions"],
  ["Bodyweight (push-ups, squats)", 3.8, "Gym sessions"],
  ["CrossFit", 8, "Gym sessions"],
  ["Core / Abs", 3.8, "Gym sessions"],
  ["Yoga", 2.5, "Yoga & Pilates"],
  ["Power Yoga", 4, "Yoga & Pilates"],
  ["Full Stretching Routine", 2.3, "Yoga & Pilates"],
  ["Pilates", 3, "Yoga & Pilates"],
  ["Cricket", 4.8, "Sports"],
  ["Football", 7, "Sports"],
  ["Badminton", 5.5, "Sports"],
  ["Tennis", 7.3, "Sports"],
  ["Basketball", 6.5, "Sports"],
  ["Table Tennis", 4, "Sports"],
  ["Volleyball", 4, "Sports"],
  ["Dancing / Zumba", 6.5, "Sports"],
  ["Hiking / Trekking", 6, "Outdoor"],
];

// Single lifts, for tracking the weight lifted. [name, target muscle]; MET 5 (Compendium: vigorous resistance training)
const lifts: [string, string][] = [
  ["Bench Press (barbell)", "Chest · Middle chest (sternal head)"],
  ["Incline Bench Press", "Chest · Upper chest (clavicular head)"],
  ["Decline Bench Press", "Chest · Lower chest (costal head)"],
  ["Dumbbell Press", "Chest · Middle chest (sternal head)"],
  ["Chest Fly / Pec Deck", "Chest · Middle chest (sternal head)"],
  ["Lat Pulldown", "Back · Lats (latissimus dorsi)"],
  ["Pull-up / Chin-up", "Back · Lats (latissimus dorsi)"],
  ["Barbell Row", "Back · Middle traps & rhomboids"],
  ["Seated Cable Row", "Back · Middle traps & rhomboids"],
  ["Shrugs", "Back · Upper traps"],
  ["Deadlift", "Back · Lower back (erector spinae)"],
  ["Overhead Press", "Shoulders · Front delt (anterior)"],
  ["Lateral Raise", "Shoulders · Side delt (lateral)"],
  ["Rear Delt Fly / Face Pull", "Shoulders · Rear delt (posterior)"],
  ["Barbell Curl", "Biceps · Short head"],
  ["Incline Dumbbell Curl", "Biceps · Long head"],
  ["Preacher Curl", "Biceps · Short head"],
  ["Hammer Curl", "Biceps · Brachialis"],
  ["Triceps Pushdown", "Triceps · Lateral head"],
  ["Overhead Triceps Extension", "Triceps · Long head"],
  ["Close-grip Bench Press", "Triceps · Medial head"],
  ["Back Squat", "Quads · Vastus lateralis (outer)"],
  ["Leg Press", "Quads · Vastus lateralis (outer)"],
  ["Leg Extension", "Quads · Rectus femoris"],
  ["Romanian Deadlift", "Hamstrings · Biceps femoris"],
  ["Leg Curl", "Hamstrings · Semitendinosus & semimembranosus"],
  ["Hip Thrust", "Glutes · Gluteus maximus"],
  ["Calf Raise", "Calves · Gastrocnemius"],
];

async function main() {
  for (const [name, unit, calories, protein, carbs, fat, category] of foods) {
    await prisma.foodItem.upsert({
      where: { name },
      create: { name, unit, calories, protein, carbs, fat, category },
      update: {},
    });
  }
  // Supplements are kept up to date with supplements.ts (their label values may be corrected later)
  for (const [name, unit, calories, protein, carbs, fat] of SUPPLEMENTS) {
    const data = { unit, calories, protein, carbs, fat, category: SUPPLEMENT_CATEGORY };
    await prisma.foodItem.upsert({ where: { name }, create: { name, ...data }, update: data });
  }
  for (const [name, met, category] of exercises) {
    await prisma.exercise.upsert({ where: { name }, create: { name, met, category }, update: {} });
  }
  for (const [name, muscle] of lifts) {
    await prisma.exercise.upsert({ where: { name }, create: { name, met: 5, category: "Weights", muscle }, update: { muscle } });
  }
  console.log(`Seeded ${foods.length} foods and ${exercises.length + lifts.length} exercises`);
  await seedFoodMicros();
  await seedLibrary(prisma);
  await bootstrapAccounts();
}

/**
 * Vitamins and minerals everywhere they can be known, run on every deploy (each step only fills gaps
 * or fixes what changed, so running it again changes nothing):
 *  1. built-in dishes from recipes.ts, supplements from supplements.ts, an admin's own foods by name;
 *     meals logged from a built-in food always carry its values × the quantity;
 *  2. saved foods and meals that have none: from their ingredients, else by name (resolve.ts);
 *  3. other logged foods that have none: from the saved food, else by name, else online by exact name;
 *  3b. branded milk, curd and paneer whose pack label gave only sodium and macros: the gaps filled from
 *     the food tables (resolve.ts completeMicros), the label kept wherever it has a value;
 *  4. milk logged under Drinks (ml only, before milk had nutrition) becomes a milk entry with its
 *     calcium, protein and calories; the ml still count toward water.
 */
async function seedFoodMicros() {
  const json = (m: Micros | null) => (m ? (m as Prisma.InputJsonValue) : Prisma.DbNull);
  const same = (a: unknown, b: Micros | null) => JSON.stringify(asMicros(a)) === JSON.stringify(asMicros(b));
  let online = 25; // network lookups per run (USDA's shared key allows few an hour)
  const tryOnline = async (f: Named) => (online-- > 0 ? resolveOnline(f) : null);

  // 1. The food list
  const items = await prisma.foodItem.findMany();
  let dishes = 0;
  let logged = 0;
  for (const item of items) {
    const sup = supplementByName(item.name);
    const micros =
      dishMicros(item.name) ??
      (sup ? (Object.keys(sup[6]).length ? sup[6] : null) : RECIPES[item.name] ? null : await resolveLocal({ name: item.name, calories: item.calories, unit: item.unit }, item.id));
    if (!same(item.micros, micros)) {
      await prisma.foodItem.update({ where: { id: item.id }, data: { micros: json(micros) } });
      dishes++;
    }
    for (const l of await prisma.foodLog.findMany({ where: { foodItemId: item.id }, select: { id: true, quantity: true, micros: true } })) {
      const m = scaleMicros(micros, l.quantity);
      if (same(l.micros, m)) continue;
      await prisma.foodLog.update({ where: { id: l.id }, data: { micros: json(m) } });
      logged++;
    }
  }

  // 2. Saved foods and meals
  let saved = 0;
  for (const uf of await prisma.userFood.findMany({ where: { micros: { equals: Prisma.DbNull } } })) {
    let m: Micros | null = null;
    const parts = Array.isArray(uf.ingredients) ? (uf.ingredients as unknown as { name: string; amount: string; calories: number; micros?: unknown }[]) : null;
    if (parts?.length) {
      const each = await Promise.all(parts.map(async (i) => asMicros(i.micros) ?? (await resolveLocal({ name: i.name, calories: i.calories, unit: i.amount }))));
      m = scaleMicros(addMicros(each), 1 / (uf.servings || 1));
    } else {
      const f = { name: uf.name, calories: uf.calories, unit: uf.unit };
      m = (await resolveLocal(f)) ?? (await tryOnline(f));
    }
    if (m) {
      await prisma.userFood.update({ where: { id: uf.id }, data: { micros: json(m) } });
      saved++;
    }
  }

  // 3. Other logged foods
  let filled = 0;
  let unknown = 0;
  const ufs = new Map((await prisma.userFood.findMany({ select: { id: true, micros: true } })).map((u) => [u.id, asMicros(u.micros)]));
  for (const l of await prisma.foodLog.findMany({ where: { micros: { equals: Prisma.DbNull }, foodItemId: null } })) {
    const f = { name: l.name, calories: l.calories, quantity: l.quantity, unit: l.unit };
    const fromSaved = l.userFoodId ? scaleMicros(ufs.get(l.userFoodId), l.quantity) : null;
    const m = fromSaved ?? (await resolveLocal(f)) ?? (await tryOnline(f));
    if (m) {
      await prisma.foodLog.update({ where: { id: l.id }, data: { micros: json(m) } });
      filled++;
    } else unknown++;
  }

  // 3b. Branded dairy with label gaps (saved foods per portion, then logged entries)
  let dairy = 0;
  for (const uf of await prisma.userFood.findMany({ where: { ingredients: { equals: Prisma.DbNull } } })) {
    const m = completeMicros(asMicros(uf.micros), { name: uf.name, calories: uf.calories, unit: uf.unit });
    if (m && !same(uf.micros, m)) {
      await prisma.userFood.update({ where: { id: uf.id }, data: { micros: json(m) } });
      dairy++;
    }
  }
  for (const l of await prisma.foodLog.findMany({ where: { foodItemId: null, fluidMl: null } })) {
    const m = completeMicros(asMicros(l.micros), { name: l.name, calories: l.calories, quantity: l.quantity, unit: l.unit });
    if (m && !same(l.micros, m)) {
      await prisma.foodLog.update({ where: { id: l.id }, data: { micros: json(m) } });
      dairy++;
    }
  }

  // 4. Milk logged as a drink
  let milk = 0;
  const toned = juiceById("milk-toned")!;
  for (const d of await prisma.drinkLog.findMany({ where: { type: "milk" } })) {
    const e = juiceEntry(toned, d.quantityMl, 0);
    await prisma.$transaction([
      prisma.foodLog.create({ data: { userId: d.userId, date: d.date, meal: mealAt(d.createdAt), quantity: 1, ...e, micros: json(e.micros), createdAt: d.createdAt } }),
      prisma.drinkLog.delete({ where: { id: d.id } }),
    ]);
    milk++;
  }

  console.log(
    `Food vitamins and minerals: ${dishes} foods updated, ${logged} meals from the food list updated, ${saved} saved foods and ${filled} other meals filled in ` +
      `(${unknown} unknown), ${dairy} branded milk/curd/paneer entries completed, ${milk} milk drinks converted`,
  );
}

/** The meal for a time of day in India (the app's default meal by the clock). */
function mealAt(t: Date) {
  const h = (t.getUTCHours() + 5.5 + 24) % 24;
  return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 19 ? "snack" : "dinner";
}

/**
 * BOOTSTRAP_ACCOUNTS: one account per line (or separated by ";"), fields separated by "|":
 *   Name | email | password | admin
 * Leave the password empty for a Google-only account; the last field is optional (default: user).
 * Accounts that already exist are left alone, so passwords changed in the app are never reset.
 */
async function bootstrapAccounts() {
  const raw = process.env.BOOTSTRAP_ACCOUNTS?.trim();
  if (!raw) return;
  for (const line of raw.split(/[;\n]/).map((l) => l.trim()).filter(Boolean)) {
    const [name, emailRaw, password = "", role = ""] = line.split("|").map((x) => x.trim());
    const email = emailRaw?.toLowerCase();
    if (!name || !email?.includes("@")) {
      console.warn("BOOTSTRAP_ACCOUNTS: skipped a line without a name and email");
      continue;
    }
    if (password && password.length < 8) {
      console.warn(`BOOTSTRAP_ACCOUNTS: skipped ${email}, password must be at least 8 characters`);
      continue;
    }
    if (await prisma.user.findUnique({ where: { email } })) continue;
    await prisma.user.create({
      data: {
        name,
        email,
        passwordHash: password ? await bcrypt.hash(password, 10) : null,
        role: role.toLowerCase() === "admin" ? "ADMIN" : "USER",
        apiKey: "ht_" + crypto.randomBytes(24).toString("base64url"),
        profile: { create: {} },
      },
    });
    console.log(`Created account ${email}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
