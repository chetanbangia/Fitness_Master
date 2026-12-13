-- AlterTable
ALTER TABLE "ExerciseLog" ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'manual';

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "moveGoalKcal" INTEGER NOT NULL DEFAULT 400;

-- CreateIndex
CREATE UNIQUE INDEX "ExerciseLog_userId_externalId_key" ON "ExerciseLog"("userId", "externalId");

