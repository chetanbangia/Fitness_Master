"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

// ---------- Layout ----------

export function LargeTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="animate-rise flex items-end justify-between px-5 pt-5 pb-4">
      <div className="min-w-0">
        {subtitle && <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink2">{subtitle}</p>}
        <h1 className="truncate text-[34px] font-extrabold leading-tight tracking-[-0.03em]">{title}</h1>
      </div>
      {right}
    </div>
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
        "pressable flex h-[52px] items-center justify-center rounded-[16px] px-5 text-[17px] font-semibold tracking-[-0.01em] disabled:opacity-50",
        variant === "primary" &&
          "bg-[linear-gradient(180deg,color-mix(in_srgb,var(--accent)_88%,white),var(--accent))] text-white shadow-[0_8px_20px_-6px_color-mix(in_srgb,var(--accent)_60%,transparent),inset_0_1px_0_rgba(255,255,255,0.25)]",
        variant === "secondary" && "surface text-accent",
        variant === "danger" && "surface text-crit-ink",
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
    <div className={cx("flex rounded-[12px] bg-fill/90 p-[3px]", className)}>
      {options.map((o) => (
        <button type="button"
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={cx(
            "flex-1 rounded-[9px] px-2 py-[7px] text-[13px] font-semibold transition-all duration-300",
            o.value === value ? "bg-card text-ink shadow-[0_2px_8px_-2px_rgba(0,0,0,0.18)]" : "text-ink2",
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
      <button type="button" onClick={() => set(value - step)} className="pressable h-14 w-14 rounded-full bg-fill text-[28px] text-accent" aria-label="Decrease">
        −
      </button>
      <div className="text-center text-[40px] font-bold tabular-nums">{format ? format(value) : value}</div>
      <button type="button" onClick={() => set(value + step)} className="pressable h-14 w-14 rounded-full bg-fill text-[28px] text-accent" aria-label="Increase">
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
            o.value === value ? "bg-ink text-bg shadow-[0_4px_12px_-4px_rgba(0,0,0,0.35)]" : "surface text-ink",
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
      className={cx("relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors", checked ? "bg-good" : "bg-fill")}
    >
      <span
        className={cx(
          "absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-transform",
          checked ? "translate-x-[22px]" : "translate-x-[2px]",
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
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="animate-fade absolute inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="animate-sheet relative flex max-h-[92dvh] flex-col rounded-t-[28px] bg-bg shadow-[0_-10px_40px_-10px_rgba(0,0,0,0.35)]">
        <div className="flex justify-center pt-2.5">
          <div className="h-[5px] w-10 rounded-full bg-ink2/30" />
        </div>
        <div className="flex items-center justify-between px-4 pt-2 pb-3">
          <button type="button" onClick={onClose} className="w-20 text-left text-[17px] text-accent">
            Cancel
          </button>
          <h3 className="text-[17px] font-semibold">{title}</h3>
          <div className="flex w-20 justify-end">{action}</div>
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
              toast.kind === "ok" ? "glass" : "bg-crit text-white",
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
