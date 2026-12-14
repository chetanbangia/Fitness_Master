-- Exercise library: details from free-exercise-db and the app's own stretches
ALTER TABLE "Exercise" ADD COLUMN "slug" TEXT,
ADD COLUMN "source" TEXT NOT NULL DEFAULT 'vitals',
ADD COLUMN "secondary" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "equipment" TEXT,
ADD COLUMN "level" TEXT,
ADD COLUMN "mechanic" TEXT,
ADD COLUMN "kind" TEXT,
ADD COLUMN "holdSec" INTEGER,
ADD COLUMN "reps" INTEGER,
ADD COLUMN "perSide" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "instructions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "images" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE UNIQUE INDEX "Exercise_slug_key" ON "Exercise"("slug");

-- Clearer categories: whole sessions ("Chest & Triceps", "Legs") are not single lifts,
-- and stretches now have their own category next to yoga and pilates
UPDATE "Exercise" SET "category" = 'Gym sessions' WHERE "category" = 'Strength';
UPDATE "Exercise" SET "category" = 'Yoga & Pilates' WHERE "category" = 'Flexibility';
UPDATE "Exercise" SET "name" = 'Full Stretching Routine', "category" = 'Stretching', "kind" = 'Static stretch'
  WHERE "name" = 'Stretching' AND NOT EXISTS (SELECT 1 FROM "Exercise" WHERE "name" = 'Full Stretching Routine');
UPDATE "UserExercise" SET "category" = 'Weights' WHERE "category" = 'Strength';
UPDATE "UserExercise" SET "category" = 'Stretching' WHERE "category" = 'Flexibility';

-- Stretches: how long each hold was
ALTER TABLE "ExerciseLog" ADD COLUMN "holdSec" INTEGER;
