"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, API_URL, type DayLog } from "@/lib/api";
import { timeAgo, today } from "@/lib/date";
import { Card, cx, IconBadge, LargeTitle, List, Row, Section, Segmented, Spinner, useToast } from "@/components/ui";

type Method = "shortcut" | "autoexport";

/**
 * Connect the iPhone Fitness app (Apple Health) to Vitals.
 * A web app can't read Apple Health directly, so the phone pushes the data to our sync URL:
 * either with a free Apple Shortcut, or with the Health Auto Export app (runs in the background, includes workouts).
 */
export default function ConnectPage() {
  const toast = useToast();
  const [method, setMethod] = useState<Method>("shortcut");
  const [key, setKey] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<string | null | undefined>(undefined);
  const [todayData, setTodayData] = useState<DayLog | null>(null);
  const firstSync = useRef<string | null | undefined>(undefined);

  const loadToday = useCallback(() => api<DayLog>(`/logs/day?date=${today()}`).then(setTodayData).catch(() => {}), []);

  // Check for new syncs every few seconds while this page is open, so setup gives instant feedback
  useEffect(() => {
    let stop = false;
    const check = async () => {
      try {
        const r = await api<{ apiKey: string; lastSyncAt: string | null }>("/me/api-key");
        if (stop) return;
        setKey(r.apiKey);
        setLastSync(r.lastSyncAt);
        if (firstSync.current === undefined) firstSync.current = r.lastSyncAt;
        else if (r.lastSyncAt && r.lastSyncAt !== firstSync.current) {
          firstSync.current = r.lastSyncAt;
          toast("Data received from your iPhone ✓");
          loadToday();
        }
      } catch {
        /* offline: try again next tick */
      }
    };
    check();
    loadToday();
    const t = setInterval(() => document.visibilityState === "visible" && check(), 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [loadToday, toast]);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      prompt(`Copy the ${what.toLowerCase()}:`, text);
    }
  };

  const regenerate = async () => {
    if (!confirm("Create a new key? Your current Shortcut / app will stop syncing until you paste the new key into it.")) return;
    const r = await api<{ apiKey: string }>("/me/api-key/regenerate", { method: "POST" });
    setKey(r.apiKey);
    toast("New key created");
  };

  const url = `${API_URL}/health/sync`;
  const connected = !!lastSync;

  return (
    <div>
      <div className="px-4 pt-3">
        <Link href="/profile" className="text-[17px] text-accent">
          ‹ Profile
        </Link>
      </div>
      <LargeTitle title="iPhone Fitness" subtitle="Connect Apple Health" />

      <Section>
        <StatusCard lastSync={lastSync} day={todayData} />
      </Section>

      <Section title="What gets synced" footer="An iPhone 16 on its own measures steps, distance, floors and active energy (your Move ring). Exercise minutes and heart rate need an Apple Watch.">
        <Card className="grid grid-cols-3 gap-2 p-3 text-center text-[13px]">
          {[
            ["👟", "Steps"],
            ["📍", "Distance"],
            ["🔥", "Move (active kcal)"],
            ["🪜", "Floors"],
            ["🏋️", "Workouts*"],
            ["⚖️", "Weight"],
          ].map(([e, l]) => (
            <div key={l} className="rounded-xl bg-fill px-1 py-2.5">
              <div className="text-[20px]">{e}</div>
              <div className="mt-0.5 leading-tight text-ink2">{l}</div>
            </div>
          ))}
        </Card>
        <p className="mt-2 px-4 text-[13px] text-ink2">*Workouts come through with the Auto Export app. With the free Shortcut, log workouts in Vitals.</p>
      </Section>

      <Section title="Your connection details" footer="Each person has their own key. Don't share yours; it lets anyone send data to your account.">
        <List>
          <Row
            icon={<IconBadge emoji="🔗" color="#64d2ff33" />}
            label="Sync URL"
            detail={url}
            right={<span className="text-[15px] text-accent">Copy</span>}
            onClick={() => copy(url, "URL")}
          />
          <Row
            icon={<IconBadge emoji="🔑" color="#ffd60a33" />}
            label="Your key (X-API-Key)"
            detail={key ? `${key.slice(0, 7)}••••••••${key.slice(-4)}` : "…"}
            right={<span className="text-[15px] text-accent">Copy</span>}
            onClick={() => key && copy(key, "Key")}
          />
        </List>
      </Section>

      <div className="px-4 pb-3">
        <Segmented
          value={method}
          onChange={setMethod}
          options={[
            { value: "shortcut", label: "Free Shortcut" },
            { value: "autoexport", label: "Auto Export app" },
          ]}
        />
      </div>

      {method === "shortcut" ? (
        <Steps
          footer="iPhone locks Health data while the phone is locked, so a sync can't read it then. Pick times you're usually using your phone. Sending the same day again just updates it."
          steps={[
            ["Create the shortcut", <>Open the <b>Shortcuts</b> app → tap <b>+</b> → name it <b>Vitals Sync</b>.</>],
            [
              "Read today's numbers",
              <>
                Add <b>Find Health Samples</b> → Type <b>Steps</b>, filter <b>Start Date is Today</b>. Then add <b>Calculate Statistics</b> → <b>Sum</b>.
                <br />
                Repeat for <b>Walking + Running Distance</b> (unit km), <b>Active Energy</b> (kcal) and <b>Flights Climbed</b>.
              </>,
            ],
            ["Add today's date", <>Add <b>Format Date</b> → <b>Current Date</b> → Format <b>Custom</b> → <code>yyyy-MM-dd</code>.</>],
            [
              "Send it to Vitals",
              <>
                Add <b>Get Contents of URL</b>, paste your <CopyChip text={url} label="Sync URL" onCopy={copy} />. Tap <b>Show More</b>:
                <br />• Method <b>POST</b>
                <br />• Header <CopyChip text="X-API-Key" label="Header name" onCopy={copy} /> = <CopyChip text={key ?? ""} label="Key" onCopy={copy} />
                <br />• Request Body <b>JSON</b>, add fields: <code>date</code> (Text → Formatted Date), <code>steps</code>, <code>distance_km</code>, <code>active_energy_kcal</code>,{" "}
                <code>flights</code> (Number → the matching Statistics result)
              </>,
            ],
            ["Allow Health access", <>Tap ▶︎ to run it once and allow access to Health. The status at the top of this page turns green when the data arrives.</>],
            [
              "Make it automatic",
              <>
                <b>Automation</b> tab → <b>+</b> → <b>Time of Day</b> → <b>10:30 PM</b>, Daily → <b>Run Immediately</b> → choose <b>Vitals Sync</b>.
                <br />
                For updates during the day, add another automation: <b>App</b> → <b>WhatsApp</b> (or any app you open often) → <b>Is Opened</b> → Run Immediately → Vitals Sync.
              </>,
            ],
          ]}
        />
      ) : (
        <Steps
          footer="Health Auto Export is a third-party app; its REST API automations need its paid upgrade (check the price in the App Store). Menu names can differ slightly between app versions."
          steps={[
            ["Install the app", <>Get <b>Health Auto Export – JSON+CSV</b> from the App Store and allow it to read Health.</>],
            [
              "Add an automation",
              <>
                <b>Automations</b> → <b>+</b> → <b>REST API</b>. URL: <CopyChip text={url} label="Sync URL" onCopy={copy} />
                <br />
                Headers → add <CopyChip text="X-API-Key" label="Header name" onCopy={copy} /> = <CopyChip text={key ?? ""} label="Key" onCopy={copy} />
              </>,
            ],
            [
              "Choose the data",
              <>
                Format <b>JSON</b>. Data type <b>Health Metrics</b>: Step Count, Walking + Running Distance, Active Energy, Flights Climbed, Weight. Also turn on{" "}
                <b>Workouts</b>. Date range <b>Today</b> (or Since last sync).
              </>,
            ],
            ["Turn it on", <>Set it to sync every hour, enable it, then tap <b>Manual Export</b> once. The status at the top turns green.</>],
          ]}
        />
      )}

      <Section>
        <List>
          <Row label={<span className="text-accent">Create a new key</span>} detail="Use this if your key leaked. You'll need to paste the new one into your Shortcut or app." onClick={regenerate} />
        </List>
      </Section>
      {!connected && lastSync !== undefined && <p className="px-8 pb-6 text-center text-[13px] text-ink2">Keep this page open while you set up. It checks for your first sync every few seconds.</p>}
    </div>
  );
}

function StatusCard({ lastSync, day }: { lastSync: string | null | undefined; day: DayLog | null }) {
  if (lastSync === undefined) {
    return (
      <Card className="flex justify-center py-6">
        <Spinner />
      </Card>
    );
  }
  if (!lastSync) {
    return (
      <Card className="flex items-center gap-3 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-fill">
          <Spinner />
        </span>
        <div>
          <div className="text-[17px] font-semibold">Not connected yet</div>
          <div className="text-[14px] text-ink2">Follow the steps below. This turns green when your iPhone sends its first data.</div>
        </div>
      </Card>
    );
  }
  const h = day?.health ?? {};
  const workouts = day?.exercise.filter((e) => e.source === "apple") ?? [];
  const stats: [string, string | null][] = [
    ["Steps", h.steps != null ? Math.round(h.steps).toLocaleString("en-IN") : null],
    ["Active kcal", h.active_energy_kcal != null ? Math.round(h.active_energy_kcal).toString() : null],
    ["Distance", h.distance_km != null ? `${h.distance_km.toFixed(1)} km` : null],
    ["Workouts", workouts.length ? String(workouts.length) : null],
  ];
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-good text-[20px] font-bold text-white">✓</span>
        <div>
          <div className="text-[17px] font-semibold">Connected</div>
          <div className="text-[14px] text-ink2">Last sync {timeAgo(lastSync).toLowerCase()}</div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
        {stats.map(([l, v]) => (
          <div key={l} className="rounded-xl bg-fill py-2">
            <div className={cx("text-[15px] font-semibold tabular-nums", !v && "text-ink2")}>{v ?? "–"}</div>
            <div className="text-[11px] text-ink2">{l}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-ink2">Today so far, from your iPhone.</p>
    </Card>
  );
}

function Steps({ steps, footer }: { steps: [string, React.ReactNode][]; footer: string }) {
  return (
    <Section footer={footer}>
      <div className="space-y-2.5">
        {steps.map(([title, body], i) => (
          <div key={title} className="flex gap-3 rounded-2xl bg-card p-4">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent text-[14px] font-bold text-white">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-[16px] font-semibold">{title}</p>
              <div className="mt-0.5 text-[15px] leading-relaxed text-ink2 [&_b]:text-ink [&_code]:rounded [&_code]:bg-fill [&_code]:px-1 [&_code]:text-[13px]">{body}</div>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** Inline value with a tap-to-copy affordance, so users never retype the URL or key. */
function CopyChip({ text, label, onCopy }: { text: string; label: string; onCopy: (t: string, l: string) => void }) {
  const short = text.length > 28 ? `${text.slice(0, 14)}…${text.slice(-6)}` : text;
  return (
    <button
      type="button"
      onClick={() => onCopy(text, label)}
      className="pressable mx-0.5 inline-flex max-w-full items-center gap-1 rounded-md bg-accent/12 px-1.5 py-0.5 align-baseline font-mono text-[12px] text-accent"
    >
      {short || "…"} <span aria-hidden>⧉</span>
    </button>
  );
}
