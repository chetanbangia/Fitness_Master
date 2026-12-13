"use client";

import Link from "next/link";

export function AuthScreen({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-md flex-col px-6">
      <div className="flex flex-1 flex-col justify-center py-10">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-[22px] bg-gradient-to-br from-[#34c759] to-[#007aff] shadow-lg">
            <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12h4l3-8 4 16 3-8h4" />
            </svg>
          </div>
          <h1 className="text-[28px] font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-[15px] text-ink2">{subtitle}</p>
        </div>
        {children}
        <div className="mt-6 text-center text-[15px] text-ink2">{footer}</div>
      </div>
    </main>
  );
}

export { Link };
