-- Fitness goal, activity level and when body details were last confirmed
ALTER TABLE "Profile" ADD COLUMN "goal" TEXT;
ALTER TABLE "Profile" ADD COLUMN "activityLevel" TEXT;
ALTER TABLE "Profile" ADD COLUMN "detailsConfirmedAt" TIMESTAMP(3);
