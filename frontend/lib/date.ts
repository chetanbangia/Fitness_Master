/** Local calendar day as YYYY-MM-DD (not UTC, so late-night logs land on the right day). */
export function today(): string {
  return toDay(new Date());
}

export function toDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromDay(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function shiftDay(s: string, n: number): string {
  const d = fromDay(s);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

export function dayTitle(s: string): string {
  const t = today();
  if (s === t) return "Today";
  if (s === shiftDay(t, -1)) return "Yesterday";
  return fromDay(s).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
}

export function shortDay(s: string): string {
  return fromDay(s).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function weekdayLetter(s: string): string {
  return fromDay(s).toLocaleDateString("en-IN", { weekday: "narrow" });
}

export function timeAgo(iso: string | null): string {
  if (!iso) return "Never";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}
