"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { cx, FullScreenSpinner } from "@/components/ui";

const icons = {
  today: (
    <path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.1 5.3 3 1.7-1.9 3.2-3 5.3-3 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z" />
  ),
  insights: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
    </>
  ),
  admin: (
    <>
      <path d="M12 2l8 4v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6l8-4z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) return <FullScreenSpinner />;

  return (
    <div className="pt-safe pb-tabbar mx-auto min-h-dvh max-w-xl">
      {children}
      <Suspense fallback={null}>
        <TabBar isAdmin={user.role === "ADMIN"} />
      </Suspense>
    </div>
  );
}

function TabBar({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const tabs = [
    { href: "/", label: "Today", icon: icons.today },
    { href: "/insights", label: "Insights", icon: icons.insights },
    { href: "/profile", label: "Profile", icon: icons.profile },
    ...(isAdmin ? [{ href: "/admin", label: "Admin", icon: icons.admin }] : []),
  ];

  return (
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-sep/60 bg-card/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl">
          {tabs.map((t) => {
            const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                className={cx("flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5", active ? "text-accent" : "text-ink2")}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  {t.icon}
                </svg>
                <span className="text-[10px] font-medium">{t.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
  );
}
