import { Router } from "express";
import { ah, formatDay, HttpError } from "../lib.js";
import { requireMember, requireUser } from "../auth.js";
import { analyze } from "../analysis.js";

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
