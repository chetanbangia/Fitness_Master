-- Gym sessions (arrived / left) and one row per set, instead of a duration and one
-- "weight x reps x sets" line on every exercise.

-- AlterTable
ALTER TABLE "ExerciseLog" ADD COLUMN     "category" TEXT,
ADD COLUMN     "met" DOUBLE PRECISION,
ALTER COLUMN "durationMin" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ExerciseSet" (
    "id" TEXT NOT NULL,
    "exerciseLogId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "weightKg" DOUBLE PRECISION,
    "reps" INTEGER,
    "holdSec" INTEGER,

    CONSTRAINT "ExerciseSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkoutSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkoutSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExerciseSet_exerciseLogId_idx" ON "ExerciseSet"("exerciseLogId");

-- CreateIndex
CREATE INDEX "WorkoutSession_userId_date_idx" ON "WorkoutSession"("userId", "date");

-- AddForeignKey
ALTER TABLE "ExerciseSet" ADD CONSTRAINT "ExerciseSet_exerciseLogId_fkey" FOREIGN KEY ("exerciseLogId") REFERENCES "ExerciseLog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkoutSession" ADD CONSTRAINT "WorkoutSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------- Existing logs ----------

-- A whole stretching routine is timed, like yoga, not done in sets
UPDATE "Exercise" SET "category" = 'Yoga & Pilates', "kind" = NULL WHERE "name" = 'Full Stretching Routine';

-- 1. Remember each log's category and MET
UPDATE "ExerciseLog" l SET "category" = e."category", "met" = e."met" FROM "Exercise" e WHERE l."exerciseId" = e."id";
UPDATE "ExerciseLog" l SET "category" = u."category", "met" = u."met" FROM "UserExercise" u WHERE l."userExerciseId" = u."id";

-- 2. Gym exercises (done in sets): the same exercise logged more than once on a day becomes one entry
CREATE TEMP TABLE "_gym" AS
SELECT "id", "createdAt", "weightKg", "reps", "sets", "holdSec",
       first_value("id") OVER (PARTITION BY "userId", "date", "name" ORDER BY "createdAt", "id") AS "keep"
FROM "ExerciseLog"
WHERE "source" = 'manual'
  AND ("category" IN ('Weights', 'Bodyweight', 'Plyometrics', 'Stretching') OR "weightKg" IS NOT NULL);

-- 3. "40 kg x 8 x 3 sets" becomes three sets of 40 kg x 8, in the order they were logged
INSERT INTO "ExerciseSet" ("id", "exerciseLogId", "position", "weightKg", "reps", "holdSec")
SELECT gen_random_uuid()::text, g."keep",
       row_number() OVER (PARTITION BY g."keep" ORDER BY g."createdAt", g."id", n),
       g."weightKg", g."reps", g."holdSec"
FROM "_gym" g
CROSS JOIN LATERAL generate_series(1, GREATEST(COALESCE(g."sets", 1), 1)) AS n
WHERE g."weightKg" IS NOT NULL OR g."reps" IS NOT NULL OR g."holdSec" IS NOT NULL;

-- 4. Notes of merged entries are kept together
UPDATE "ExerciseLog" l SET "notes" = x."notes"
FROM (
  SELECT g."keep", string_agg(e."notes", ' · ' ORDER BY e."createdAt") AS "notes"
  FROM "_gym" g JOIN "ExerciseLog" e ON e."id" = g."id"
  WHERE e."notes" IS NOT NULL AND e."notes" <> ''
  GROUP BY g."keep"
) x
WHERE l."id" = x."keep";

DELETE FROM "ExerciseLog" WHERE "id" IN (SELECT "id" FROM "_gym" WHERE "id" <> "keep");

-- 5. Per-exercise gym timings are dropped: gym time is now one session (arrived / left)
UPDATE "ExerciseLog" SET "durationMin" = NULL, "caloriesBurned" = 0 WHERE "id" IN (SELECT "keep" FROM "_gym");

-- 6. Summary = the best set (highest estimated one-rep max) and the number of sets
UPDATE "ExerciseLog" l SET "weightKg" = b."weightKg", "reps" = b."reps", "holdSec" = b."holdSec", "sets" = b."n"
FROM (
  SELECT DISTINCT ON ("exerciseLogId") "exerciseLogId", "weightKg", "reps", "holdSec",
         count(*) OVER (PARTITION BY "exerciseLogId") AS "n"
  FROM "ExerciseSet"
  ORDER BY "exerciseLogId",
           COALESCE("weightKg", 0) * (1 + COALESCE("reps", 0) / 30.0) DESC,
           COALESCE("reps", 0) DESC, COALESCE("holdSec", 0) DESC, "position"
) b
WHERE l."id" = b."exerciseLogId";

DROP TABLE "_gym";
