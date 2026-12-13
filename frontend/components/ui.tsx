"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

// ---------- Layout ----------

export function LargeTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="animate-rise flex items-end justify-between px-5 pt-5 pb-4">
      <CompactTitle title={title} />
      <div className="min-w-0">
        {subtitle && <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink2">{subtitle}</p>}
        <h1 className="truncate text-[34px] font-extrabold leading-tight tracking-[-0.03em]">{title}</h1>
      </div>
      {right}
    </div>
  );
}

/**
 * iOS-style navigation bar: once the large title scrolls away, a small glass bar with the title
 * floats in at the top.
 */
export function CompactTitle({ title }: { title: string }) {
  const [shown, setShown] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const onScroll = () => setShown(window.scrollY > 56);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (!mounted) return null;
  return createPortal(
    <div
      aria-hidden={!shown}
      className={cx(
        "pt-safe pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center transition-all duration-300",
        shown ? "translate-y-0 opacity-100" : "-translate-y-3 opacity-0",
      )}
    >
      <div className="liquid mt-2 max-w-[70%] truncate rounded-full px-5 py-2 text-[15px] font-semibold tracking-[-0.01em]">{title}</div>
    </div>,
    document.body,
  );
}

export function Section({ title, footer, children, className }: { title?: string; footer?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cx("px-4 pb-6", className)}>
      {title && <h2 className="px-1 pb-2.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink2">{title}</h2>}
      {children}
      {footer && <p className="px-1 pt-2.5 text-[13px] leading-snug text-ink2">{footer}</p>}
    </section>
  );
}

export function Card({ children, className, onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx("surface rounded-[22px]", onClick && "pressable cursor-pointer", className)}>
      {children}
    </div>
  );
}

/** iOS grouped list: rows separated by inset hairlines. */
export function List({ children }: { children: React.ReactNode }) {
  return <div className="surface overflow-hidden rounded-[22px] [&>*+*]:border-t [&>*+*]:border-sep/50">{children}</div>;
}

export function Row({
  icon,
  label,
  detail,
  value,
  onClick,
  chevron,
  danger,
  right,
}: {
  icon?: React.ReactNode;
  label: React.ReactNode;
  detail?: React.ReactNode;
  value?: React.ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  danger?: boolean;
  right?: React.ReactNode;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      className={cx("flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors", onClick && "active:bg-fill/70")}
    >
      {icon}
      <div className="min-w-0 flex-1">
        <div className={cx("truncate text-[17px]", danger && "text-crit-ink")}>{label}</div>
        {detail && <div className="truncate text-[13px] text-ink2">{detail}</div>}
      </div>
      {value != null && <div className="shrink-0 text-[17px] text-ink2">{value}</div>}
      {right}
      {chevron && <span className="text-[20px] leading-none text-ink2/60">›</span>}
    </Tag>
  );
}

export function IconBadge({ emoji, color }: { emoji: string; color: string }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] text-[18px]" style={{ background: color }}>
      {emoji}
    </span>
  );
}

// ---------- Controls ----------

export function Button({
  children,
  variant = "primary",
  className,
  loading,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "plain" | "danger"; loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={cx(
        "pressable flex h-[52px] items-center justify-center rounded-full px-5 text-[17px] font-semibold tracking-[-0.01em] disabled:opacity-50",
        // Tinted glass, like iOS 26 prominent buttons
        variant === "primary" &&
          "rim bg-[linear-gradient(180deg,color-mix(in_srgb,var(--accent)_82%,white),var(--accent))] text-white shadow-[0_10px_24px_-8px_color-mix(in_srgb,var(--accent)_70%,transparent),inset_0_1px_1px_rgba(255,255,255,0.45)]",
        variant === "secondary" && "liquid text-accent",
        variant === "danger" && "liquid text-crit-ink",
        variant === "plain" && "h-auto px-0 font-normal text-accent",
        className,
      )}
    >
      {loading ? <Spinner light={variant === "primary"} /> : children}
    </button>
  );
}

export function Spinner({ light }: { light?: boolean }) {
  return (
    <span
      className={cx(
        "inline-block h-5 w-5 animate-spin rounded-full border-2",
        light ? "border-white/40 border-t-white" : "border-ink2/30 border-t-ink2",
      )}
    />
  );
}

/** Shimmering placeholder in the shape of the content that's loading. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} />;
}

export function FullScreenSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Spinner />
    </div>
  );
}

export function Field({
  label,
  suffix,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; suffix?: string }) {
  return (
    <label className={cx("flex min-h-[48px] items-center gap-3 px-4", className)}>
      <span className="w-28 shrink-0 text-[17px]">{label}</span>
      <input
        {...props}
        className="min-w-0 flex-1 bg-transparent py-3 text-right text-[17px] outline-none placeholder:text-ink2/60"
      />
      {suffix && <span className="shrink-0 text-[17px] text-ink2">{suffix}</span>}
    </label>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cx(
        "h-[52px] w-full rounded-[16px] bg-fill/80 px-4 text-[17px] outline-none ring-1 ring-edge transition-shadow placeholder:text-ink2/70 focus:bg-card focus:ring-2 focus:ring-accent/50",
        props.className,
      )}
    />
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  className,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cx("relative flex rounded-full bg-fill/90 p-[3px]", className)}>
      {/* Glass thumb that glides to the chosen option with a little spring */}
      <span
        aria-hidden
        className="absolute top-[3px] bottom-[3px] left-[3px] rounded-full bg-card shadow-[var(--glass-shine),0_3px_10px_-3px_rgba(0,0,0,0.25)] transition-transform duration-500 ease-[cubic-bezier(0.32,1.3,0.6,1)]"
        style={{
          width: `calc((100% - 6px) / ${options.length})`,
          transform: `translateX(${Math.max(0, options.findIndex((o) => o.value === value)) * 100}%)`,
        }}
      />
      {options.map((o) => (
        <button type="button"
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={cx(
            "relative z-10 flex-1 rounded-full px-2 py-[7px] text-[13px] font-semibold transition-colors duration-300",
            o.value === value ? "text-ink" : "text-ink2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Big +/- stepper (easy to use one-handed). */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 999,
  format,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  format?: (v: number) => string;
}) {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)));
  return (
    <div className="flex items-center justify-between gap-4">
      <button type="button" onClick={() => set(value - step)} className="liquid pressable h-14 w-14 rounded-full text-[28px] text-accent" aria-label="Decrease">
        −
      </button>
      <div key={value} className="num animate-pop text-center text-[40px] font-bold">{format ? format(value) : value}</div>
      <button type="button" onClick={() => set(value + step)} className="liquid pressable h-14 w-14 rounded-full text-[28px] text-accent" aria-label="Increase">
        +
      </button>
    </div>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
      {options.map((o) => (
        <button type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "pressable shrink-0 rounded-full px-4 py-2 text-[15px] font-medium transition-colors",
            o.value === value ? "rim bg-ink text-bg shadow-[0_4px_12px_-4px_rgba(0,0,0,0.35)]" : "liquid text-ink !shadow-[var(--glass-shine),var(--shadow-card)]",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cx(
        "group relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-300",
        checked ? "bg-good" : "bg-ink2/25",
      )}
    >
      {/* The knob is pinned to the left edge and slides right with a little spring, like iOS.
          While pressed it stretches toward the middle. */}
      <span
        aria-hidden
        className={cx(
          "absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.16)] transition-all duration-300 ease-[cubic-bezier(0.32,1.3,0.6,1)] group-active:w-[33px]",
          checked ? "translate-x-[20px] group-active:translate-x-[14px]" : "translate-x-0",
        )}
      />
    </button>
  );
}

// ---------- Bottom sheet ----------

export function Sheet({
  open,
  onClose,
  title,
  children,
  action,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end px-2 pb-2" style={{ paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}>
      <div className="animate-fade absolute inset-0 bg-black/35 backdrop-blur-[3px]" onClick={onClose} />
      {/* iOS 26 sheet: floats in from the bottom, inset from the screen edges, on glass */}
      <div className="animate-sheet relative flex max-h-[90dvh] flex-col overflow-hidden rounded-[34px] bg-[color-mix(in_srgb,var(--bg)_86%,transparent)] shadow-[var(--glass-shine),0_-10px_50px_-10px_rgba(0,0,0,0.45)] backdrop-blur-2xl backdrop-saturate-150">
        <div className="flex justify-center pt-2">
          <div className="h-[5px] w-9 rounded-full bg-ink2/30" />
        </div>
        <div className="grid grid-cols-[44px_1fr_44px] items-center px-3 pt-1.5 pb-3">
          {/* Close is a round glass button, as in iOS 26 */}
          <button type="button" onClick={onClose} aria-label="Close" className="liquid pressable flex h-11 w-11 items-center justify-center rounded-full text-ink2">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <h3 className="truncate text-center text-[17px] font-semibold">{title}</h3>
          <div className="flex justify-end">{action}</div>
        </div>
        <div className="pb-safe overflow-y-auto px-4">
          <div className="pb-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

// ---------- Toast ----------

const ToastContext = createContext<(msg: string, kind?: "ok" | "error") => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "error"; id: number } | null>(null);
  const show = useCallback((msg: string, kind: "ok" | "error" = "ok") => {
    const id = Date.now();
    setToast({ msg, kind, id });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2600);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-4">
          <div
            className={cx(
              "animate-rise mt-3 flex items-center gap-2.5 rounded-full py-2.5 pr-5 pl-2.5 text-[15px] font-semibold shadow-[var(--shadow-float)]",
              toast.kind === "ok" ? "liquid" : "bg-crit text-white",
            )}
          >
            <span className={cx("flex h-6 w-6 items-center justify-center rounded-full text-[13px] text-white", toast.kind === "ok" ? "bg-good" : "bg-white/25")}>
              {toast.kind === "ok" ? "✓" : "!"}
            </span>
            {toast.msg}
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

export function ErrorText({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <p className="animate-rise rounded-[16px] bg-crit/10 px-4 py-3 text-[15px] text-crit-ink ring-1 ring-crit/15">{children}</p>;
}

export function Empty({ emoji, title, text }: { emoji: string; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center px-8 py-10 text-center">
      <div className="text-[40px]">{emoji}</div>
      <p className="mt-2 text-[17px] font-semibold">{title}</p>
      {text && <p className="mt-1 text-[15px] text-ink2">{text}</p>}
    </div>
  );
}
