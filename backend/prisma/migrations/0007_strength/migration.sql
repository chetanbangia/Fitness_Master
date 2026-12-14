-- AlterTable
ALTER TABLE "Exercise" ADD COLUMN "muscle" TEXT;

-- AlterTable
ALTER TABLE "ExerciseLog" ADD COLUMN "muscle" TEXT,
ADD COLUMN "reps" INTEGER,
ADD COLUMN "sets" INTEGER,
ADD COLUMN "userExerciseId" TEXT,
ADD COLUMN "weightKg" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "UserExercise" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Weights',
    "muscle" TEXT NOT NULL,
    "met" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserExercise_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserExercise_userId_name_key" ON "UserExercise"("userId", "name");

-- AddForeignKey
ALTER TABLE "UserExercise" ADD CONSTRAINT "UserExercise_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
