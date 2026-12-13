/**
 * Custom line glyphs on gradient "squircle" tiles, in the style of iOS app icons.
 * Used for the log tiles and entry rows instead of emoji, for a consistent premium look.
 */
import type { LogKind } from "./LogSheets";

const GLYPHS: Record<LogKind | "water", React.ReactNode> = {
  food: <path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-1.7 0-3 2-3 5.5S15.3 13 17 13v8" />,
  drink: <path d="M12 3.5s6 6.3 6 10.7a6 6 0 0 1-12 0C6 9.8 12 3.5 12 3.5z" />,
  exercise: <path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11" />,
  checkin: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  alcohol: <path d="M6 4h12l-1.6 7.5a4.5 4.5 0 0 1-8.8 0L6 4zM12 16v5M8.5 21h7M6.8 8h10.4" />,
  smoking: <path d="M2.5 15.5h14v3h-14zM19 15.5v3M21.5 15.5v3M18.5 12.5c0-2 1.5-2 1.5-4s-1.5-2-1.5-4M21 12.5c0-1.6 1-1.8 1-3.2" />,
  other: <path d="M11 3l1.8 5.2L18 10l-5.2 1.8L11 17l-1.8-5.2L4 10l5.2-1.8L11 3zM18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />,
  water: <path d="M12 3.5s6 6.3 6 10.7a6 6 0 0 1-12 0C6 9.8 12 3.5 12 3.5zM12 11v6M9 14h6" />,
};

export const KIND_GRADIENT: Record<LogKind | "water", [string, string]> = {
  food: ["#ffb340", "#ff7a00"],
  drink: ["#6ad7ff", "#0a84ff"],
  exercise: ["#9be15d", "#1fb84f"],
  checkin: ["#9d9bff", "#5e5ce6"],
  alcohol: ["#e39bff", "#a64ee8"],
  smoking: ["#b8b8bf", "#6e6e76"],
  other: ["#6ee7e0", "#2a9fd6"],
  water: ["#4fb4ff", "#0060df"],
};

export function KindIcon({ kind, size = 44 }: { kind: LogKind | "water"; size?: number }) {
  const [from, to] = KIND_GRADIENT[kind];
  return (
    <span
      className="relative flex shrink-0 items-center justify-center overflow-hidden text-white"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        background: `linear-gradient(160deg, ${from}, ${to})`,
        boxShadow: `0 6px 14px -6px ${to}cc, inset 0 1px 0 rgba(255,255,255,0.35)`,
      }}
      aria-hidden
    >
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {GLYPHS[kind]}
      </svg>
    </span>
  );
}
