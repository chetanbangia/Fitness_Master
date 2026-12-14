"use client";

import { useCallback, useState } from "react";
import { api, type Effects, type Forecast, type Strength, type Summary } from "@/lib/api";
import { today } from "@/lib/date";
import { ForecastView } from "@/components/ForecastView";
import { HabitsView } from "@/components/HabitsView";
import { InsightsView } from "@/components/InsightsView";
import { StrengthView } from "@/components/StrengthView";
import { LargeTitle, Segmented } from "@/components/ui";

type Tab = "analysis" | "forecast" | "habits" | "strength";

const SUBTITLE: Record<Tab, string> = {
  analysis: "Your health analysis",
  forecast: "Your next few days",
  habits: "How drinking, smoking and sleep affect you",
  strength: "What to lift next week",
};

export default function InsightsPage() {
  const [tab, setTab] = useState<Tab>("analysis");
  const fetchSummary = useCallback((days: number) => api<Summary>(`/analysis/summary?days=${days}&end=${today()}`), []);
  const fetchForecast = useCallback((days: number) => api<Forecast>(`/analysis/forecast?days=${days}&today=${today()}`), []);
  const fetchEffects = useCallback((days: number) => api<Effects>(`/analysis/effects?days=${days}&end=${today()}`), []);
  const fetchStrength = useCallback(() => api<Strength>(`/analysis/strength?today=${today()}`), []);
  return (
    <div>
      <LargeTitle title="Insights" subtitle={SUBTITLE[tab]} />
      <div className="px-4 pb-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "analysis" as Tab, label: "Analysis" },
            { value: "forecast" as Tab, label: "Forecast" },
            { value: "habits" as Tab, label: "Habits" },
            { value: "strength" as Tab, label: "Strength" },
          ]}
        />
      </div>
      {tab === "analysis" && <InsightsView fetchSummary={fetchSummary} />}
      {tab === "forecast" && <ForecastView fetchForecast={fetchForecast} />}
      {tab === "habits" && <HabitsView fetchEffects={fetchEffects} />}
      {tab === "strength" && <StrengthView fetchStrength={fetchStrength} />}
    </div>
  );
}
