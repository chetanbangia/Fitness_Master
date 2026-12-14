"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type UserFood } from "@/lib/api";
import { Card, Section, useToast } from "./ui";

const KIND_EMOJI = { food: "🍽️", salad: "🥗", meal: "🍱" } as const;

/** The member's saved foods, salads and meals: add one to a meal again, or delete it. */
export function MyFoods({ onAdd, version }: { onAdd: (f: UserFood) => Promise<void>; version: number }) {
  const toast = useToast();
  const [foods, setFoods] = useState<UserFood[] | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ foods: UserFood[] }>("/me/foods")
      .then((r) => setFoods(r.foods))
      .catch(() => setFoods([]));
  }, []);
  useEffect(load, [load, version]);

  if (!foods?.length) return null;
  const shown = all ? foods : foods.slice(0, 5);

  const act = async (f: UserFood, fn: () => Promise<unknown>) => {
    setBusy(f.id);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title="My foods & meals" footer="Saved when you create a salad or meal, or type in a custom food. “+ Add” logs one portion now.">
      <Card className="overflow-hidden">
        {shown.map((f) => (
          <div key={f.id} className="flex items-center gap-3 border-b border-sep/50 px-4 py-2.5 last:border-0">
            <span className="text-[22px]" aria-hidden>
              {KIND_EMOJI[f.kind] ?? "🍽️"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px]">{f.name}</p>
              <p className="truncate text-[13px] text-ink2">
                {/^\d/.test(f.unit) ? f.unit : `1 ${f.unit}`} · {Math.round(f.calories)} kcal · {Math.round(f.protein)} g protein
                {f.timesUsed > 0 && ` · used ${f.timesUsed}×`}
              </p>
            </div>
            <button
              type="button"
              disabled={busy === f.id}
              onClick={() => act(f, () => onAdd(f).then(load))}
              className="liquid pressable shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold text-accent disabled:opacity-40"
            >
              + Add
            </button>
            <button
              type="button"
              disabled={busy === f.id}
              aria-label={`Delete ${f.name}`}
              onClick={() => {
                if (!confirm(`Delete “${f.name}” from My foods? Past logs keep it.`)) return;
                act(f, () => api(`/me/foods/${f.id}`, { method: "DELETE" }).then(() => setFoods((x) => x?.filter((y) => y.id !== f.id) ?? null)));
              }}
              className="pressable shrink-0 rounded-full px-2 py-1.5 text-[15px] text-crit-ink disabled:opacity-40"
            >
              ✕
            </button>
          </div>
        ))}
      </Card>
      {foods.length > 5 && (
        <button type="button" onClick={() => setAll(!all)} className="px-1 pt-2 text-[15px] font-semibold text-accent">
          {all ? "Show fewer" : `Show all ${foods.length}`}
        </button>
      )}
    </Section>
  );
}
