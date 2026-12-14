import { Router } from "express";
import { ah, formatDay, HttpError } from "../lib.js";
import { requireMember, requireUser } from "../auth.js";
import { analyze } from "../analysis.js";
import { forecast, HORIZONS } from "../forecast.js";
import { effects } from "../effects.js";
import { strengthForecast } from "../strength.js";

/** ?days=30|90 and ?end=YYYY-MM-DD for the habit-effects view. */
export function parseEffects(q: Record<string, unknown>) {
  const days = Number(q.days ?? 30);
  if (![14, 30, 90].includes(days)) throw new HttpError(400, "days must be 14, 30 or 90");
  const end = typeof q.end === "string" && q.end ? q.end : formatDay(new Date());
  return { days, end };
}
export const todayParam = (q: Record<string, unknown>) => (typeof q.today === "string" && q.today ? q.today : formatDay(new Date()));

/** ?days=3|5|7 and ?today=YYYY-MM-DD (the phone's date: the server runs on UTC). */
export function parseForecast(q: Record<string, unknown>) {
  const days = Number(q.days ?? 7);
  if (!(HORIZONS as readonly number[]).includes(days)) throw new HttpError(400, "days must be 3, 5 or 7");
  const today = typeof q.today === "string" && q.today ? q.today : formatDay(new Date());
  return { days, today };
}

export const analysisRouter = Router();
analysisRouter.use(requireUser, requireMember);

export function parseRange(q: Record<string, unknown>) {
  const days = Number(q.days ?? 7);
  if (![1, 7, 14, 30, 90].includes(days)) throw new HttpError(400, "days must be 1, 7, 14, 30 or 90");
  const end = typeof q.end === "string" && q.end ? q.end : formatDay(new Date());
  return { days, end };
}

analysisRouter.get(
  "/summary",
  ah(async (req, res) => {
    const { days, end } = parseRange(req.query);
    res.json(await analyze(req.user!.id, end, days));
  }),
);

analysisRouter.get(
  "/forecast",
  ah(async (req, res) => {
    const { days, today } = parseForecast(req.query);
    res.json(await forecast(req.user!.id, today, days));
  }),
);

analysisRouter.get(
  "/effects",
  ah(async (req, res) => {
    const { days, end } = parseEffects(req.query);
    res.json(await effects(req.user!.id, end, days));
  }),
);

analysisRouter.get(
  "/strength",
  ah(async (req, res) => {
    res.json(await strengthForecast(req.user!.id, todayParam(req.query)));
  }),
);
