/**
 * Gym exercises are logged as sets (weight × reps, reps, or holds) and carry no time of their own:
 * the time at the gym is one session, from arriving to leaving. Cardio, sports, yoga and iPhone
 * workouts are timed activities and keep their own duration.
 */

/** Categories done in sets inside a gym session. */
export const SET_CATEGORIES = ["Weights", "Bodyweight", "Plyometrics", "Stretching"];
export const isSetBased = (category: string | null | undefined) => !!category && SET_CATEGORIES.includes(category);

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/** Minutes between arriving and leaving; leaving after midnight counts into the next day. Null while still there. */
export function sessionMinutes(s: { startTime: string; endTime: string | null }) {
  if (!s.endTime) return null;
  const d = toMin(s.endTime) - toMin(s.startTime);
  return d >= 0 ? d : d + 24 * 60;
}

/**
 * MET for a gym session, from the exercises done in it. A session includes rest between sets, so lifting
 * counts as Compendium 02054 "resistance training, multiple exercises, 8-15 reps" (3.5 MET), not the
 * 5-6 MET of the lifting itself; other exercises keep their own MET. No exercises logged: 3.5.
 */
export function sessionMet(logs: { category: string | null; met: number | null }[]) {
  const mets = logs.filter((l) => isSetBased(l.category)).map((l) => (l.category === "Weights" || l.met == null ? 3.5 : l.met));
  return mets.length ? mets.reduce((a, b) => a + b, 0) / mets.length : 3.5;
}

/** A typical bodyweight rep (jumping jack, squat, burpee) takes about 2 seconds. */
export const SEC_PER_REP = 2;

/**
 * Time for an activity logged in sets rather than minutes (e.g. 30 jumping jacks with no clock):
 * the seconds given, else about 2 s a rep. Used only for timed categories, which count their own time.
 */
export function setsMinutes(sets: SetInput[]) {
  const sec = sets.reduce((t, s) => t + (s.holdSec ?? (s.reps ?? 0) * SEC_PER_REP), 0);
  return Math.max(0.1, Math.round((sec / 60) * 10) / 10);
}

export const sessionCalories = (minutes: number, met: number, weightKg: number) => Math.round(met * weightKg * (minutes / 60));

export interface SetInput {
  weightKg?: number | null;
  reps?: number | null;
  holdSec?: number | null;
}

/** Estimated one-rep max (Epley), the same formula the strength forecast uses. */
const e1rm = (w: number, reps: number) => (reps <= 1 ? w : w * (1 + reps / 30));

/** The summary kept on the log for history and the strength forecast: the best set and how many sets. */
export function summarize(sets: SetInput[]) {
  if (!sets.length) return { weightKg: null, reps: null, holdSec: null, sets: null };
  const rank = (s: SetInput) => [s.weightKg != null ? e1rm(s.weightKg, s.reps ?? 1) : 0, s.reps ?? 0, s.holdSec ?? 0];
  const best = [...sets].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  })[0];
  return {
    weightKg: best.weightKg ?? null,
    reps: best.reps ?? (best.weightKg != null ? 1 : null),
    holdSec: best.holdSec ?? null,
    sets: sets.length,
  };
}
