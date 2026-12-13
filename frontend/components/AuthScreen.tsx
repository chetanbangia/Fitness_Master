"use client";

import Link from "next/link";

export function AuthScreen({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-hidden">
      {/* Ambient colour behind the form */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 -left-24 h-80 w-80 rounded-full bg-[#34c759]/30 blur-[90px]" />
        <div className="absolute -top-20 -right-28 h-96 w-96 rounded-full bg-[#007aff]/30 blur-[100px]" />
        <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-[#5e5ce6]/15 blur-[100px]" />
      </div>
      <div className="pt-safe pb-safe relative mx-auto flex min-h-dvh max-w-md flex-col px-6">
        <div className="stagger flex flex-1 flex-col justify-center py-10">
          <div className="mb-8 flex flex-col items-center text-center">
            <div className="relative mb-5">
              <div className="absolute inset-0 rounded-[26px] bg-gradient-to-br from-[#34c759] to-[#007aff] opacity-60 blur-xl" />
              <div className="relative flex h-[84px] w-[84px] items-center justify-center rounded-[24px] bg-gradient-to-br from-[#34c759] to-[#007aff] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]">
                <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12h4l3-8 4 16 3-8h4" />
                </svg>
              </div>
            </div>
            <h1 className="text-[30px] font-extrabold tracking-[-0.03em]">{title}</h1>
            <p className="mt-1.5 max-w-xs text-[15px] leading-snug text-ink2">{subtitle}</p>
          </div>
          {children ? <div className="glass rounded-[28px] p-5 shadow-[var(--shadow-float)] ring-1 ring-edge">{children}</div> : null}
          <div className="mt-6 text-center text-[15px] text-ink2">{footer}</div>
        </div>
      </div>
    </main>
  );
}

export function GoogleButton({ onClick, label = "Continue with Google" }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pressable flex h-[50px] w-full items-center justify-center gap-3 rounded-xl border border-sep bg-card text-[17px] font-semibold text-ink"
    >
      <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {label}
    </button>
  );
}

export function OrDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-[13px] text-ink2">
      <div className="h-px flex-1 bg-sep" />
      or
      <div className="h-px flex-1 bg-sep" />
    </div>
  );
}

export { Link };
