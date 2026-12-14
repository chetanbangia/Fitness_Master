-- Vitamins, minerals, fibre and sodium on foods and food logs; juices count their ml toward water
ALTER TABLE "FoodItem" ADD COLUMN "micros" JSONB;
ALTER TABLE "FoodLog" ADD COLUMN "micros" JSONB;
ALTER TABLE "FoodLog" ADD COLUMN "fluidMl" DOUBLE PRECISION;
ALTER TABLE "UserFood" ADD COLUMN "micros" JSONB;
