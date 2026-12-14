"use client";

import { useCallback, useState } from "react";
import { api, type Forecast, type Summary } from "@/lib/api";
import { today } from "@/lib/date";
import { ForecastView } from "@/components/ForecastView";
import { InsightsView } from "@/components/InsightsView";
import { LargeTitle, Segmented } from "@/components/ui";

type Tab = "analysis" | "forecast";

export default function InsightsPage() {
  const [tab, setTab] = useState<Tab>("analysis");
  const fetchSummary = useCallback((days: number) => api<Summary>(`/analysis/summary?days=${days}&end=${today()}`), []);
  const fetchForecast = useCallback((days: number) => api<Forecast>(`/analysis/forecast?days=${days}&today=${today()}`), []);
  return (
    <div>
      <LargeTitle title="Insights" subtitle={tab === "analysis" ? "Your health analysis" : "Your next few days"} />
      <div className="px-4 pb-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "analysis" as Tab, label: "Analysis" },
            { value: "forecast" as Tab, label: "🔮 Forecast" },
          ]}
        />
      </div>
      {tab === "analysis" ? <InsightsView fetchSummary={fetchSummary} /> : <ForecastView fetchForecast={fetchForecast} />}
    </div>
  );
}
