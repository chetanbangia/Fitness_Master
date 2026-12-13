"use client";

import { useCallback } from "react";
import { api, type Summary } from "@/lib/api";
import { today } from "@/lib/date";
import { InsightsView } from "@/components/InsightsView";
import { LargeTitle } from "@/components/ui";

export default function InsightsPage() {
  const fetchSummary = useCallback((days: number) => api<Summary>(`/analysis/summary?days=${days}&end=${today()}`), []);
  return (
    <div>
      <LargeTitle title="Insights" subtitle="Your health analysis" />
      <InsightsView fetchSummary={fetchSummary} />
    </div>
  );
}
