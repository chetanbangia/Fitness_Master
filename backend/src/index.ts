import express from "express";
import cors from "cors";
import compression from "compression";
import { config, errorHandler, prisma } from "./lib.js";
import { authRouter, meRouter } from "./routes/auth.js";
import { logsRouter } from "./routes/logs.js";
import { myFoodsRouter } from "./routes/myfoods.js";
import { myExercisesRouter } from "./routes/myexercises.js";
import { analysisRouter } from "./routes/analysis.js";
import { healthRouter } from "./routes/health.js";
import { catalogRouter } from "./routes/catalog.js";
import { adminRouter } from "./routes/admin.js";

const isProduction = process.env.NODE_ENV === "production" || !!process.env.RENDER;
const app = express();
app.set("trust proxy", 1); // Render sits behind a proxy (needed for rate limiting)

app.use(
  cors({
    origin(origin, cb) {
      // Allow non-browser clients (iOS Shortcuts, curl) which send no Origin
      if (!origin || config.corsOrigins.includes(origin) || config.corsOrigins.includes("*")) return cb(null, true);
      // Local development: allow opening the app from a phone on the same Wi-Fi (http://192.168.x.x:3000)
      if (!isProduction && /^http:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin)) {
        return cb(null, true);
      }
      // Vercel preview deployments
      if (config.corsOrigins.some((o) => o.endsWith(".vercel.app")) && /\.vercel\.app$/.test(new URL(origin).hostname)) {
        return cb(null, true);
      }
      cb(null, false);
    },
  }),
);
app.use(compression()); // the exercise library list is ~180 KB before gzip
app.use(express.json({ limit: "5mb" })); // Health Auto Export payloads can be large

app.get("/", (_req, res) => res.json({ name: "health-tracker-api", ok: true }));
app.get("/healthz", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ ok: true });
});

app.use("/auth", authRouter);
app.use("/me/foods", myFoodsRouter);
app.use("/me/exercises", myExercisesRouter);
app.use("/me", meRouter);
app.use("/logs", logsRouter);
app.use("/analysis", analysisRouter);
app.use("/health", healthRouter);
app.use("/catalog", catalogRouter);
app.use("/admin", adminRouter);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorHandler);

app.listen(config.port, () => console.log(`API listening on :${config.port}`));
