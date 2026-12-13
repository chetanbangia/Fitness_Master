"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { Button, cx, ErrorText, FullScreenSpinner, TextInput } from "@/components/ui";
import { AuthScreen } from "@/components/AuthScreen";
import { needsOnboarding, Onboarding } from "@/components/Onboarding";
import { api, tokenStore, type User } from "@/lib/api";
import { KINDS } from "@/components/LogSheets";
import { KindIcon } from "@/components/icons";
import { requestQuickLog, type QuickLog } from "@/lib/quicklog";

const icons = {
  today: (
    <path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.1 5.3 3 1.7-1.9 3.2-3 5.3-3 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z" />
  ),
  nutrition: (
    <>
      <path d="M3 11h18a9 9 0 0 1-18 0z" />
      <path d="M8 7c0-1.5 1-2 1-3.5M12 7c0-1.5 1-2 1-3.5M16 7c0-1.5 1-2 1-3.5" />
    </>
  ),
  insights: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  profile: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
    </>
  ),
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // usePathname must sit inside Suspense for prerendering
  return (
    <Suspense fallback={<FullScreenSpinner />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

/**
 * Members (Chetan, Nilesh, …) get Today / Insights / Profile.
 * The admin is a dashboard-only login: it lives at /admin and never logs its own data.
 */
function Shell({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const onAdmin = path.startsWith("/admin");
  const isAdmin = user?.role === "ADMIN";
  // After each login: ask for (or confirm) body details and goal before anything else (decided once per visit)
  const [onboarding, setOnboarding] = useState<boolean | null>(null);
  useEffect(() => {
    if (user && !isAdmin && profile && onboarding === null) setOnboarding(needsOnboarding(user, profile));
  }, [user, isAdmin, profile, onboarding]);

  useEffect(() => {
    if (loading) return;
    if (!user && !onAdmin) router.replace("/login");
    else if (isAdmin && !onAdmin) router.replace("/admin");
  }, [loading, user, isAdmin, onAdmin, router]);

  if (loading) return <FullScreenSpinner />;
  if (onAdmin && !user) return <AdminLogin />;
  if (onAdmin && !isAdmin) return <MemberOnAdmin />;
  if (!user || (isAdmin && !onAdmin)) return <FullScreenSpinner />;

  if (isAdmin) return <div className="pt-safe pb-safe mx-auto min-h-dvh max-w-xl pb-8">{children}</div>;
  if (onboarding === null) return <FullScreenSpinner />;
  if (onboarding) return <Onboarding onDone={() => setOnboarding(false)} />;
  // Profile → "Body details & goal"
  if (path === "/setup") return <Onboarding fromProfile onDone={() => router.push("/profile")} />;
  return (
    <div className="pt-safe pb-tabbar mx-auto min-h-dvh max-w-xl">
      <div className="scroll-edge" aria-hidden />
      {children}
      <TabBar />
    </div>
  );
}

function AdminLogin() {
  const { refresh } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api<{ token: string; user: User }>("/auth/login", { body: { email, password } });
      if (r.user.role !== "ADMIN") {
        setError("That's a member account. Members log in on the normal login page.");
        return;
      }
      tokenStore.set(r.token);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      title="Admin dashboard"
      subtitle="Sign in to see everyone's progress"
      footer={
        <Link href="/login" className="font-semibold text-accent">
          Member login
        </Link>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <TextInput type="email" autoComplete="username" inputMode="email" placeholder="Admin email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <TextInput type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" loading={busy} className="w-full">
          Open Dashboard
        </Button>
      </form>
    </AuthScreen>
  );
}

/** A member opened /admin: offer to switch accounts. */
function MemberOnAdmin() {
  const { user, logout } = useAuth();
  return (
    <AuthScreen
      title="Admin dashboard"
      subtitle={`You're logged in as ${user!.name}. Log out to sign in as admin.`}
      footer={
        <Link href="/" className="font-semibold text-accent">
          Back to my day
        </Link>
      }
    >
      <Button className="w-full" onClick={() => logout("/admin")}>
        Log out & sign in as admin
      </Button>
    </AuthScreen>
  );
}

/**
 * iOS 26 tab bar: a floating Liquid Glass capsule whose highlight glides between tabs, plus a
 * separate round glass "+" button that opens a quick-log menu from any screen.
 */
function TabBar() {
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const tabs = [
    { href: "/", label: "Today", icon: icons.today },
    { href: "/nutrition", label: "Nutrition", icon: icons.nutrition },
    { href: "/insights", label: "Insights", icon: icons.insights },
    { href: "/profile", label: "Profile", icon: icons.profile },
  ];
  const activeIndex = tabs.findIndex((t) => (t.href === "/" ? path === "/" : path.startsWith(t.href)));

  const pick = (kind: QuickLog) => {
    setMenu(false);
    if (path === "/") requestQuickLog(kind);
    else router.push(`/?log=${kind}`);
  };

  return (
    <>
      {menu && (
        <div className="animate-fade fixed inset-0 z-40 bg-black/25 backdrop-blur-[6px]" onClick={() => setMenu(false)} aria-hidden />
      )}
      <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <div className="mx-auto max-w-md">
          {menu && <QuickMenu onPick={pick} />}
          <div className="flex items-end gap-2.5">
            <div className="liquid pointer-events-auto relative flex flex-1 rounded-full p-1">
              {/* The glass droplet that marks the current tab and glides to the next one */}
              {activeIndex >= 0 && (
                <span
                  aria-hidden
                  className="absolute top-1 bottom-1 left-1 rounded-full bg-[color-mix(in_srgb,var(--accent)_13%,transparent)] shadow-[var(--glass-shine)] transition-transform duration-500 ease-[cubic-bezier(0.32,1.3,0.6,1)]"
                  style={{ width: `calc((100% - 8px) / ${tabs.length})`, transform: `translateX(${activeIndex * 100}%)` }}
                />
              )}
              {tabs.map((t, i) => {
                const active = i === activeIndex;
                return (
                  <Link
                    key={t.href}
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenu(false)}
                    className={cx(
                      "relative z-10 flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 transition-colors duration-300",
                      active ? "text-accent" : "text-ink active:scale-95",
                    )}
                  >
                    <svg
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill={active ? "currentColor" : "none"}
                      fillOpacity={active ? 0.2 : 0}
                      stroke="currentColor"
                      strokeWidth={active ? 2.1 : 1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={cx("transition-transform duration-300", active && "scale-110")}
                    >
                      {t.icon}
                    </svg>
                    <span className={cx("text-[10px]", active ? "font-bold" : "font-medium")}>{t.label}</span>
                  </Link>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setMenu(!menu)}
              aria-label={menu ? "Close quick log" : "Quick log"}
              aria-expanded={menu}
              className="liquid pressable pointer-events-auto flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full text-accent"
            >
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden className={cx("transition-transform duration-500 ease-[cubic-bezier(0.32,1.3,0.6,1)]", menu && "rotate-[135deg]")}>
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}

/** What the "+" button offers: every kind of log, plus a one-tap glass of water. */
function QuickMenu({ onPick }: { onPick: (k: QuickLog) => void }) {
  const items: { kind: QuickLog; label: string; icon: React.ReactNode }[] = [
    ...KINDS.map((k) => ({ kind: k.kind as QuickLog, label: k.label, icon: <KindIcon kind={k.kind} size={46} /> })),
    {
      kind: "water",
      label: "+1 Glass",
      icon: (
        <span className="num flex h-[46px] w-[46px] items-center justify-center rounded-[14px] bg-[linear-gradient(160deg,#4fb4ff,#0060df)] text-[16px] font-bold text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.5)]">
          +1
        </span>
      ),
    },
  ];
  return (
    <div className="liquid animate-pop pointer-events-auto mb-3 grid grid-cols-4 gap-y-3 rounded-[30px] px-2 py-4">
      {items.map((it, i) => (
        <button
          key={it.kind}
          type="button"
          onClick={() => onPick(it.kind)}
          className="animate-pop pressable flex flex-col items-center gap-1.5"
          style={{ animationDelay: `${i * 25}ms` }}
        >
          {it.icon}
          <span className="text-[12px] font-semibold">{it.label}</span>
        </button>
      ))}
    </div>
  );
}
