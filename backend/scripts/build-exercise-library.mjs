/**
 * Builds data/exercise-library.json from free-exercise-db (public domain, github.com/yuhonas/free-exercise-db).
 *
 *   curl -sL -o exercises.json https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
 *   node scripts/build-exercise-library.mjs exercises.json
 *
 * What it changes on the way in:
 *  - categories become the app's: Weights, Bodyweight, Cardio, Plyometrics, Stretching
 *  - muscles map onto src/muscles.ts ("Group · Part" where the source is specific enough)
 *  - every stretch gets a clear name, a type (static / dynamic warm-up / foam rolling / with a partner)
 *    and a hold time or rep count; a few "stretches" that are really exercises move to Bodyweight or Plyometrics
 *  - exercises the app already had (e.g. "Bench Press (barbell)") take the matching entry's pictures and steps
 *    instead of being added twice
 *  - MET values follow the 2024 Adult Compendium of Physical Activities
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const src = JSON.parse(readFileSync(process.argv[2], "utf8"));
const out = join(dirname(fileURLToPath(import.meta.url)), "../data/exercise-library.json");

const MUSCLE = {
  abdominals: "Core",
  abductors: "Hips · Abductors (outer hip)",
  adductors: "Hips · Adductors (inner thigh)",
  biceps: "Biceps",
  calves: "Calves",
  chest: "Chest",
  forearms: "Forearms",
  glutes: "Glutes",
  hamstrings: "Hamstrings",
  lats: "Back · Lats (latissimus dorsi)",
  "lower back": "Back · Lower back (erector spinae)",
  "middle back": "Back · Middle traps & rhomboids",
  neck: "Neck",
  quadriceps: "Quads",
  shoulders: "Shoulders",
  traps: "Back · Upper traps",
  triceps: "Triceps",
};
const group = (m) => MUSCLE[m].split(" · ")[0];

// Exercises already in the app (src/seed.ts) ← the free-exercise-db entry with the same movement
const MERGE = {
  "Bench Press (barbell)": "Barbell_Bench_Press_-_Medium_Grip",
  "Incline Bench Press": "Barbell_Incline_Bench_Press_-_Medium_Grip",
  "Decline Bench Press": "Decline_Barbell_Bench_Press",
  "Dumbbell Press": "Dumbbell_Bench_Press",
  "Chest Fly / Pec Deck": "Butterfly",
  "Lat Pulldown": "Wide-Grip_Lat_Pulldown",
  "Pull-up / Chin-up": "Pullups",
  "Barbell Row": "Bent_Over_Barbell_Row",
  "Seated Cable Row": "Seated_Cable_Rows",
  Shrugs: "Barbell_Shrug",
  Deadlift: "Barbell_Deadlift",
  "Overhead Press": "Standing_Military_Press",
  "Lateral Raise": "Side_Lateral_Raise",
  "Rear Delt Fly / Face Pull": "Face_Pull",
  "Barbell Curl": "Barbell_Curl",
  "Incline Dumbbell Curl": "Incline_Dumbbell_Curl",
  "Preacher Curl": "Preacher_Curl",
  "Hammer Curl": "Hammer_Curls",
  "Triceps Pushdown": "Triceps_Pushdown",
  "Overhead Triceps Extension": "Standing_Dumbbell_Triceps_Extension",
  "Close-grip Bench Press": "Close-Grip_Barbell_Bench_Press",
  "Back Squat": "Barbell_Squat",
  "Leg Press": "Leg_Press",
  "Leg Extension": "Leg_Extensions",
  "Romanian Deadlift": "Romanian_Deadlift",
  "Leg Curl": "Lying_Leg_Curls",
  "Hip Thrust": "Barbell_Hip_Thrust",
  "Calf Raise": "Standing_Calf_Raises",
  Treadmill: "Jogging_Treadmill",
  "Cycling (outdoor)": "Bicycling",
  "Stationary Bike": "Bicycling_Stationary",
  "Elliptical / Cross Trainer": "Elliptical_Trainer",
  "Stair Climber": "Stairmaster",
  "Rowing Machine": "Rowing_Stationary",
  "Skipping Rope": "Rope_Jumping",
};

const CARDIO_MET = {
  "Aqua Jogging": 9.8,
  "Fan Bike": 8.8,
  "Burpees": 8,
  "Jumping Jacks": 8,
  "Kickboard Swimming": 7,
  "Prowler Sprint": 8,
  "Recumbent Bike": 5.5,
  "Rowing, On Water": 5.8,
  "Running, Treadmill": 9.8,
  "Shadow Boxing": 5.5,
  Skating: 7,
  "Step Mill": 9,
  "Swimming, Backstroke": 4.8,
  "Swimming, Breaststroke": 5.3,
  "Swimming, Butterfly": 13.8,
  "Swimming, Freestyle": 5.8,
  "Trail Running/Walking": 6.5,
  "Walking, Treadmill": 3.5,
};
const CARDIO_NAME = {
  "Bicycling, Stationary": "Stationary Bike",
  "Jogging, Treadmill": "Treadmill Jog",
  "Rowing, On Water": "Rowing (on water)",
  "Running, Treadmill": "Treadmill Run",
  "Swimming, Backstroke": "Swimming (backstroke)",
  "Swimming, Breaststroke": "Swimming (breaststroke)",
  "Swimming, Butterfly": "Swimming (butterfly)",
  "Swimming, Freestyle": "Swimming (freestyle)",
  "Trail Running/Walking": "Trail Running / Walking",
  "Walking, Treadmill": "Treadmill Walk",
};

/*
 * Stretches: id → [clear name, type, seconds to hold (or reps for dynamic), each side?, muscle override]
 * Types: S static stretch · D dynamic warm-up (reps) · F foam rolling (seconds) · P with a partner
 *        B not a stretch → Bodyweight · J not a stretch → Plyometrics
 */
const STRETCH = {
  "90_90_Hamstring": ["90/90 Hamstring Stretch", "S", 30, true],
  Adductor: ["Inner Thigh Foam Roll", "F", 60, true],
  Adductor_Groin: ["Lying Wall Straddle Stretch (inner thigh)", "S", 30, false],
  All_Fours_Quad_Stretch: ["Quad Stretch on All Fours", "S", 30, true],
  Ankle_Circles: ["Ankle Circles", "D", 10, true],
  Ankle_On_The_Knee: ["Figure-4 Glute Stretch (lying)", "S", 30, true],
  "Anterior_Tibialis-SMR": ["Shin Foam Roll (tibialis)", "F", 60, true, "Calves · Tibialis anterior"],
  Arm_Circles: ["Arm Circles", "D", 15, false],
  Behind_Head_Chest_Stretch: ["Hands-Behind-Head Chest Stretch", "P", 30, false],
  "Brachialis-SMR": ["Upper Arm Foam Roll (brachialis)", "F", 60, true, "Biceps · Brachialis"],
  Calf_Stretch_Elbows_Against_Wall: ["Wall Calf Stretch (forearms on wall)", "S", 30, true],
  Calf_Stretch_Hands_Against_Wall: ["Wall Calf Stretch (hands on wall)", "S", 30, true, "Calves · Gastrocnemius"],
  "Calves-SMR": ["Calf Foam Roll", "F", 60, true],
  Cat_Stretch: ["Cat Pose (Marjaryasana)", "S", 15, false],
  Chair_Leg_Extended_Stretch: ["Seated Chair Hamstring Stretch", "S", 30, true],
  Chair_Lower_Back_Stretch: ["Seated Chair Side Bend", "S", 15, true],
  Chair_Upper_Body_Stretch: ["Seated Chair Chest Opener", "S", 30, false, "Chest"],
  Chest_And_Front_Of_Shoulder_Stretch: ["Stick Chest & Front Shoulder Stretch", "S", 30, false],
  Chest_Stretch_on_Stability_Ball: ["Chest Stretch on a Gym Ball", "S", 30, true],
  Childs_Pose: ["Child's Pose (Balasana)", "S", 45, false],
  Chin_To_Chest_Stretch: ["Chin-to-Chest Neck Stretch", "S", 20, false, "Neck · Back & sides of neck"],
  Crossover_Reverse_Lunge: ["Reverse Lunge with Twist", "B", 10, true, "Quads"],
  Dancers_Stretch: ["Seated Spinal Twist (cross-leg)", "S", 20, true],
  Dynamic_Back_Stretch: ["Front Arm Swings (lats)", "D", 10, false],
  Dynamic_Chest_Stretch: ["Big Arm Claps (chest opener)", "D", 10, false],
  Elbow_Circles: ["Elbow Circles", "D", 10, false],
  Elbows_Back: ["Standing Elbows-Back Chest Stretch", "S", 20, false],
  "Foot-SMR": ["Sole of Foot Ball Roll", "F", 60, true, "Calves"],
  Frog_Hops: ["Frog Hops", "J", 10, false],
  Front_Leg_Raises: ["Leg Swings (front to back)", "D", 10, true],
  Groin_and_Back_Stretch: ["Butterfly Fold (elbows to thighs)", "D", 10, false],
  Groiners: ["Groiners (push-up to lunge)", "D", 10, true],
  "Hamstring-SMR": ["Hamstring Foam Roll", "F", 60, true],
  Hamstring_Stretch: ["Lying Hamstring Strap Stretch", "S", 30, true],
  Hip_Circles_prone: ["Hip Circles on All Fours", "D", 10, true],
  Hug_A_Ball: ["Gym Ball Hug Squat (lower back)", "S", 30, false],
  Hug_Knees_To_Chest: ["Knees-to-Chest Stretch", "S", 30, false],
  IT_Band_and_Glute_Stretch: ["IT Band & Glute Strap Stretch", "S", 30, true],
  "Iliotibial_Tract-SMR": ["IT Band Foam Roll (outer thigh)", "F", 60, true],
  Inchworm: ["Inchworm Walkout", "D", 8, false],
  Intermediate_Groin_Stretch: ["Lying Inner Thigh Strap Stretch", "S", 30, true, "Hips · Adductors (inner thigh)"],
  Intermediate_Hip_Flexor_and_Quad_Stretch: ["Lying Hip Flexor & Quad Strap Stretch", "S", 30, true],
  Iron_Crosses_stretch: ["Scorpion Kicks (lying face down)", "D", 10, true],
  Knee_Across_The_Body: ["Lying Spinal Twist (Supta Matsyendrasana)", "S", 30, true, "Back · Lower back (erector spinae)"],
  Knee_Circles: ["Knee Circles", "D", 10, false],
  Kneeling_Forearm_Stretch: ["Kneeling Wrist & Forearm Stretch", "S", 30, false, "Forearms · Wrist flexors"],
  Kneeling_Hip_Flexor: ["Kneeling Hip Flexor Stretch (Low Lunge)", "S", 30, true, "Hips · Hip flexors"],
  "Latissimus_Dorsi-SMR": ["Lat Foam Roll", "F", 60, true],
  "Leg-Up_Hamstring_Stretch": ["Lying Straight-Leg Hamstring Stretch", "S", 30, true],
  Looking_At_Ceiling: ["Camel Pose (Ustrasana)", "S", 20, false],
  "Lower_Back-SMR": ["Lower Back Foam Roll", "F", 60, false],
  Lower_Back_Curl: ["Back Extensions on the Floor", "B", 12, false, "Back · Lower back (erector spinae)"],
  Lying_Bent_Leg_Groin: ["Lying Butterfly Stretch (partner presses knees)", "P", 30, false],
  Lying_Crossover: ["Lying Knee-Over Twist (partner)", "P", 30, true],
  Lying_Glute: ["Lying Glute Stretch (partner)", "P", 30, true],
  Lying_Hamstring: ["Lying Hamstring Stretch (partner)", "P", 30, true],
  Lying_Prone_Quadriceps: ["Face-Down Quad Stretch (partner)", "P", 30, true],
  Middle_Back_Stretch: ["Standing Waist Twist", "S", 15, true],
  "Neck-SMR": ["Neck Roller Massage", "F", 60, false, "Neck · Back & sides of neck"],
  "On-Your-Back_Quad_Stretch": ["Bench-Edge Quad & Hip Flexor Stretch", "S", 30, true],
  On_Your_Side_Quad_Stretch: ["Side-Lying Quad Stretch", "S", 30, true],
  One_Arm_Against_Wall: ["Wall Lat Stretch (one arm)", "S", 30, true],
  One_Half_Locust: ["Half Locust Quad Stretch (Ardha Shalabhasana)", "S", 20, true],
  One_Handed_Hang: ["One-Arm Bar Hang (lats)", "S", 20, true],
  One_Knee_To_Chest: ["Single Knee-to-Chest Stretch", "S", 30, true],
  Overhead_Lat: ["Overhead Lat Stretch (partner)", "P", 30, true],
  Overhead_Stretch: ["Standing Overhead Reach", "S", 20, false],
  Overhead_Triceps: ["Overhead Triceps Stretch (partner)", "P", 30, true],
  Pelvic_Tilt_Into_Bridge: ["Pelvic Tilt into Bridge", "D", 10, false],
  "Peroneals-SMR": ["Outer Shin Foam Roll (peroneals)", "F", 60, true],
  Peroneals_Stretch: ["Outer Ankle Strap Stretch (peroneals)", "S", 30, true],
  "Piriformis-SMR": ["Piriformis Foam Roll (deep glute)", "F", 60, true],
  Posterior_Tibialis_Stretch: ["Inner Ankle Strap Stretch (tibialis posterior)", "S", 30, true],
  Pyramid: ["Gym Ball Pyramid Stretch", "S", 30, false],
  Quad_Stretch: ["Side-Lying Quad Strap Stretch", "S", 30, true],
  "Quadriceps-SMR": ["Quad Foam Roll", "F", 60, true],
  Rear_Leg_Raises: ["Donkey Kicks on All Fours", "B", 10, true, "Glutes · Gluteus maximus"],
  "Rhomboids-SMR": ["Upper Back Foam Roll (rhomboids)", "F", 60, false],
  Round_The_World_Shoulder_Stretch: ["Stick Shoulder Pass-Throughs", "D", 10, false],
  Runners_Stretch: ["Runner's Lunge Hamstring Stretch", "S", 30, true],
  Scissor_Kick: ["Scissor Kicks", "B", 20, false],
  Seated_Biceps: ["Seated Biceps Stretch (partner)", "P", 30, false],
  Seated_Calf_Stretch: ["Seated Calf Stretch (towel or hands)", "S", 30, true],
  Seated_Floor_Hamstring_Stretch: ["Seated Single-Leg Hamstring Stretch (Janu Sirsasana)", "S", 30, true],
  Seated_Front_Deltoid: ["Seated Front Shoulder Stretch (partner)", "P", 30, false],
  Seated_Glute: ["Seated Figure-4 Glute Stretch (partner)", "P", 30, true],
  Seated_Hamstring: ["Seated Forward Reach (partner)", "P", 30, false],
  Seated_Hamstring_and_Calf_Stretch: ["Seated Hamstring & Calf Strap Stretch", "S", 30, true],
  Seated_Overhead_Stretch: ["Seated Side Bend (butterfly legs)", "S", 20, true],
  Shoulder_Circles: ["Shoulder Rolls", "D", 10, false],
  Shoulder_Raise: ["Shoulder Shrug & Release", "D", 10, false],
  Shoulder_Stretch: ["Cross-Body Shoulder Stretch", "S", 30, true, "Shoulders · Rear delt (posterior)"],
  "Side-Lying_Floor_Stretch": ["Side-Lying Full-Body Side Stretch", "S", 30, true],
  Side_Leg_Raises: ["Leg Swings (side to side)", "D", 10, true],
  Side_Lying_Groin_Stretch: ["Side-Lying Inner Thigh Stretch", "S", 30, true],
  Side_Neck_Stretch: ["Side Neck Stretch (ear to shoulder)", "S", 20, true, "Neck · Back & sides of neck"],
  Side_Wrist_Pull: ["Cross-Body Wrist Pull (upper back)", "S", 20, true],
  Sit_Squats: ["Sit Squats", "B", 15, false],
  Spinal_Stretch: ["Seated Chair Twist (hands behind head)", "S", 15, true],
  Split_Squats: ["Jumping Split Squats", "J", 10, false],
  Standing_Biceps_Stretch: ["Standing Biceps Stretch (hands clasped behind)", "S", 30, false],
  Standing_Elevated_Quad_Stretch: ["Rear-Foot-Elevated Quad Stretch", "S", 30, true],
  Standing_Gastrocnemius_Calf_Stretch: ["Heel-on-Step Calf Stretch", "S", 30, true, "Calves · Gastrocnemius"],
  Standing_Hamstring_and_Calf_Stretch: ["Standing Hamstring & Calf Strap Stretch", "S", 30, true],
  Standing_Hip_Circles: ["Standing Hip Circles", "D", 10, true],
  Standing_Hip_Flexors: ["Standing Hip Flexor Stretch", "S", 30, true, "Hips · Hip flexors"],
  Standing_Lateral_Stretch: ["Standing Side Bend", "S", 20, true, "Core · Obliques"],
  Standing_Pelvic_Tilt: ["Standing Pelvic Tilt", "D", 10, false],
  Standing_Soleus_And_Achilles_Stretch: ["Bent-Knee Calf Stretch (soleus & Achilles)", "S", 30, true, "Calves · Soleus"],
  Standing_Toe_Touches: ["Standing Toe Touches", "D", 10, false],
  Stomach_Vacuum: ["Stomach Vacuum", "B", 20, false, "Core · Transverse abdominis"],
  Superman: ["Superman Hold", "B", 20, false],
  The_Straddle: ["Seated Straddle Stretch (Upavistha Konasana)", "S", 30, false],
  Toe_Touchers: ["Lying Toe Touches (crunch)", "B", 15, false],
  Torso_Rotation: ["Standing Torso Rotations with a Ball", "D", 10, false, "Core · Obliques"],
  Tricep_Side_Stretch: ["Across-the-Body Triceps Stretch", "S", 30, true],
  Triceps_Stretch: ["Overhead Triceps Stretch", "S", 20, true, "Triceps · Long head"],
  "Upper_Back-Leg_Grab": ["Seated Thigh-Hug Upper Back Stretch", "S", 30, false, "Back · Middle traps & rhomboids"],
  Upper_Back_Stretch: ["Upper Back Round (hands forward)", "S", 20, false],
  Upward_Stretch: ["Palms-Together Overhead Reach", "S", 20, false],
  Windmills: ["Lying Leg Windmills", "D", 10, true],
  Worlds_Greatest_Stretch: ["World's Greatest Stretch (lunge, twist & reach)", "D", 5, true, "Full body"],
  Wrist_Circles: ["Wrist Circles", "D", 10, false],
};
const KIND = { S: "Static stretch", D: "Dynamic warm-up", F: "Foam rolling", P: "With a partner" };
// Compendium: stretching, mild 2.3 · calisthenics, light 2.8 · calisthenics, moderate 3.8 · jumping/plyometrics 8.0
const KIND_MET = { S: 2.3, P: 2.3, F: 2.3, D: 2.8 };

const byId = new Map(src.map((e) => [e.id, e]));
const merged = new Map(Object.entries(MERGE).map(([name, id]) => [id, name]));
for (const id of merged.keys()) if (!byId.has(id)) throw new Error(`Missing merge source ${id}`);
for (const id of Object.keys(STRETCH)) if (!byId.has(id)) throw new Error(`Missing stretch ${id}`);

const muscles = (e) => ({
  muscle: e.primaryMuscles[0] ? MUSCLE[e.primaryMuscles[0]] : "Full body",
  secondary: [...new Set(e.secondaryMuscles.map(group))].filter((g) => !e.primaryMuscles.map(group).includes(g)),
});
const base = (e) => ({
  slug: e.id,
  equipment: e.equipment ?? null,
  level: e.level,
  mechanic: e.mechanic ?? null,
  instructions: e.instructions.map((s) => s.trim()).filter(Boolean),
  images: e.images,
});

const library = [];
const enrich = [];
for (const e of src) {
  if (merged.has(e.id)) {
    const { secondary } = muscles(e);
    enrich.push({ name: merged.get(e.id), ...base(e), secondary });
    continue;
  }
  const { muscle, secondary } = muscles(e);
  const row = { name: e.name.trim(), category: "", met: 0, muscle, secondary, ...base(e), kind: null, holdSec: null, reps: null, perSide: false };
  if (e.category === "stretching") {
    const [name, k, n, perSide, m] = STRETCH[e.id];
    Object.assign(row, { name, muscle: m ?? muscle, perSide });
    if (k === "B" || k === "J") Object.assign(row, { category: k === "B" ? "Bodyweight" : "Plyometrics", met: k === "B" ? 3.8 : 8, reps: n });
    else Object.assign(row, { category: "Stretching", kind: KIND[k], met: KIND_MET[k], ...(k === "D" ? { reps: n } : { holdSec: n }) });
  } else if (e.category === "cardio") {
    Object.assign(row, { name: CARDIO_NAME[e.name] ?? e.name, category: "Cardio", met: CARDIO_MET[e.name] ?? 7 });
  } else if (e.category === "plyometrics") {
    Object.assign(row, { category: "Plyometrics", met: 8 });
  } else {
    const bodyweight = e.equipment === "body only";
    const heavy = ["powerlifting", "olympic weightlifting", "strongman"].includes(e.category);
    Object.assign(row, { category: bodyweight ? "Bodyweight" : "Weights", met: bodyweight ? 3.8 : heavy ? 6 : 5 });
  }
  library.push(row);
}

const names = new Set();
for (const r of library) {
  const k = r.name.toLowerCase();
  if (names.has(k) || Object.keys(MERGE).some((n) => n.toLowerCase() === k)) throw new Error(`Duplicate name ${r.name}`);
  names.add(k);
}
library.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
writeFileSync(out, JSON.stringify({ source: "free-exercise-db (public domain)", exercises: library, enrich }, null, 0) + "\n");
const count = {};
for (const r of library) count[r.category] = (count[r.category] ?? 0) + 1;
console.log(`${library.length} exercises, ${enrich.length} merged into existing ones`, count);
