"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { api, API_URL, type DayLog } from "@/lib/api";
import { timeAgo, today } from "@/lib/date";
import { Button, Card, cx, LargeTitle, List, Row, Section, Segmented, Spinner, useToast } from "@/components/ui";

type Method = "shortcut" | "autoexport";

/**
 * Connect the iPhone Fitness app (Apple Health) to Vitals.
 * A web app can't read Apple Health directly, so the phone sends the numbers to the person's
 * personal sync link: with a free Apple Shortcut, or with the Health Auto Export app.
 * The link carries the person's key, so there are no headers or JSON to set up.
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
    if (!confirm("Create a new link? Your current Shortcut / app will stop syncing until you give it the new link.")) return;
    const r = await api<{ apiKey: string }>("/me/api-key/regenerate", { method: "POST" });
    setKey(r.apiKey);
    toast("New link created");
  };

  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
  const link = key ? `${API_URL}/health/sync/${key}` : "";
  // What the Shortcut opens: the link plus today's numbers. The person drops a variable after each "=".
  const shortcutUrl = link ? `${link}?tz=${encodeURIComponent(tz || "Asia/Kolkata")}&steps=&km=&kcal=` : "";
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

      <OpenOnPhone />

      <Section
        title="Your sync link"
        footer="This one link is all your iPhone needs. It's personal: anyone who has it can send data to your account, so don't share it."
      >
        <Card className="p-4">
          <div className="break-all rounded-2xl bg-fill px-3.5 py-3 font-mono text-[12.5px] leading-relaxed text-ink2">
            {link ? (
              <>
                {API_URL}/health/sync/
                <span className="text-ink">
                  {key!.slice(0, 7)}••••••{key!.slice(-4)}
                </span>
              </>
            ) : (
              "…"
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button onClick={() => link && copy(link, "Sync link")} disabled={!link}>
              Copy link
            </Button>
            <Button variant="secondary" onClick={() => link && window.open(link, "_blank")} disabled={!link}>
              Test link
            </Button>
          </div>
        </Card>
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
            ["Create the shortcut", <>On your iPhone open <b>Shortcuts</b> → <b>+</b> → name it <b>Vitals Sync</b>.</>],
            [
              "Read today's numbers",
              <>
                Add <b>Find Health Samples</b> → <b>Steps</b>, <b>Start Date is Today</b>, then <b>Calculate Statistics</b> → <b>Sum</b>.
                <br />
                Do the same for <b>Walking + Running Distance</b> (km) and <b>Active Energy</b>.
              </>,
            ],
            [
              "Send them to Vitals",
              <>
                Add <b>Get Contents of URL</b> and paste <CopyChip text={shortcutUrl} label="Shortcut link" onCopy={copy} />.
                <br />
                Tap after <code>steps=</code>, <code>km=</code> and <code>kcal=</code> and insert the matching <b>Statistics</b> result. Nothing else to set: no
                headers, no JSON.
              </>,
            ],
            ["Run it once", <>Tap ▶︎ and allow access to Health. The status at the top of this page turns green when the data arrives.</>],
            [
              "Make it automatic",
              <>
                <b>Automation</b> tab → <b>+</b> → <b>Time of Day</b> → <b>10:30 PM</b>, Daily → <b>Run Immediately</b> → <b>Vitals Sync</b>.
                <br />
                For updates during the day, add one more: <b>App</b> → <b>WhatsApp</b> (or any app you open often) → <b>Is Opened</b> → Run Immediately → Vitals Sync.
              </>,
            ],
          ]}
        />
      ) : (
        <Steps
          footer="Health Auto Export is a third-party app that syncs in the background and also sends your workouts. Its REST API automation needs the app's paid upgrade (check the price in the App Store). Menu names can differ slightly between versions."
          steps={[
            ["Install the app", <>Get <b>Health Auto Export – JSON+CSV</b> from the App Store and allow it to read Health.</>],
            [
              "Paste your link",
              <>
                <b>Automations</b> → <b>+</b> → <b>REST API</b>. URL: <CopyChip text={link} label="Sync link" onCopy={copy} />
                <br />
                No headers needed: the link already identifies you.
              </>,
            ],
            [
              "Choose the data",
              <>
                Format <b>JSON</b>. <b>Health Metrics</b>: Step Count, Walking + Running Distance, Active Energy, Flights Climbed, Weight. Turn on <b>Workouts</b> too.
                Date range <b>Today</b>.
              </>,
            ],
            ["Turn it on", <>Sync every hour, enable it, and tap <b>Manual Export</b> once. The status at the top turns green.</>],
          ]}
        />
      )}

      <Section title="What gets synced" footer="An iPhone 16 on its own measures steps, distance, floors and active energy (your Move ring). Exercise minutes and heart rate need an Apple Watch.">
        <Card className="grid grid-cols-3 gap-2 p-3 text-center text-[13px]">
          {[
            ["👟", "Steps"],
            ["📍", "Distance"],
            ["🔥", "Move (active kcal)"],
            ["🪜", "Floors*"],
            ["🏋️", "Workouts*"],
            ["⚖️", "Weight*"],
          ].map(([e, l]) => (
            <div key={l} className="rounded-xl bg-fill px-1 py-2.5">
              <div className="text-[20px]">{e}</div>
              <div className="mt-0.5 leading-tight text-ink2">{l}</div>
            </div>
          ))}
        </Card>
        <p className="mt-2 px-4 text-[13px] text-ink2">
          *Sent by the Auto Export app. The free Shortcut sends steps, distance and active energy (add <code>&amp;floors=</code> to its link if you want floors too).
        </p>
      </Section>

      <Section>
        <List>
          <Row label={<span className="text-accent">Create a new link</span>} detail="Use this if your link leaked. You'll need to give the new one to your Shortcut or app." onClick={regenerate} />
        </List>
      </Section>
      {!connected && lastSync !== undefined && <p className="px-8 pb-6 text-center text-[13px] text-ink2">Keep this page open while you set up. It checks for your first sync every few seconds.</p>}
    </div>
  );
}

/**
 * Setup happens on the iPhone, so on a computer show a QR code that opens this page on the phone.
 * During local use the phone can't reach "localhost", so the code points at this computer's Wi-Fi address.
 */
function OpenOnPhone() {
  const [target, setTarget] = useState<string | null | undefined>(undefined);
  const [svg, setSvg] = useState("");

  useEffect(() => {
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return; // already on the phone
    const here = new URL(window.location.href);
    if (here.hostname !== "localhost" && here.hostname !== "127.0.0.1") {
      setTarget(here.origin + "/connect");
      return;
    }
    api<{ addresses: string[] }>("/health/network")
      .then((r) => setTarget(r.addresses[0] ? `${here.protocol}//${r.addresses[0]}:${here.port || 80}/connect` : null))
      .catch(() => setTarget(null));
  }, []);

  useEffect(() => {
    if (!target) return;
    QRCode.toString(target, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } })
      .then(setSvg)
      .catch(() => setSvg(""));
  }, [target]);

  if (target === undefined) return null;
  if (target === null) {
    return (
      <Section footer="Connect this computer to Wi-Fi, then reload. Your iPhone needs to reach Vitals over the same network.">
        <Card className="p-4 text-[15px] text-ink2">Set this up on your iPhone. This computer has no Wi-Fi address your phone could open yet.</Card>
      </Section>
    );
  }
  return (
    <Section
      title="Set up on your iPhone"
      footer="Point the iPhone camera at the code. Your phone must be on the same Wi-Fi as this computer. If it doesn't load, allow Node.js through Windows Firewall."
    >
      <Card className="flex items-center gap-4 p-4">
        <div className="h-[116px] w-[116px] shrink-0 overflow-hidden rounded-xl bg-white p-1.5" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="min-w-0 text-[15px] leading-snug text-ink2">
          <p className="font-semibold text-ink">Scan to open this page on your phone</p>
          <p className="mt-1">Log in there and follow the steps. Everything is set up on the iPhone.</p>
          <p className="mt-1.5 break-all font-mono text-[12px]">{target}</p>
        </div>
      </Card>
    </Section>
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
