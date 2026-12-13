"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { Button, cx, ErrorText, FullScreenSpinner, TextInput } from "@/components/ui";
import { AuthScreen } from "@/components/AuthScreen";
import { needsOnboarding, Onboarding } from "@/components/Onboarding";
import { api, tokenStore, type User } from "@/lib/api";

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
  // First login: ask for body details before anything else (decided once per visit)
  const [onboarding, setOnboarding] = useState<boolean | null>(null);
  useEffect(() => {
    if (user && !isAdmin && profile && onboarding === null) setOnboarding(needsOnboarding(user.id, profile));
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
  return (
    <div className="pt-safe pb-tabbar mx-auto min-h-dvh max-w-xl">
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

function TabBar() {
  const path = usePathname();
  const tabs = [
    { href: "/", label: "Today", icon: icons.today },
    { href: "/insights", label: "Insights", icon: icons.insights },
    { href: "/profile", label: "Profile", icon: icons.profile },
  ];

  // Floating glass capsule, like the newest iOS tab bars
  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-6" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
      <div className="glass pointer-events-auto mx-auto flex max-w-sm rounded-full p-1.5 shadow-[var(--shadow-float)] ring-1 ring-edge">
        {tabs.map((t) => {
          const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 transition-all duration-300",
                active ? "bg-accent/12 text-accent" : "text-ink2 active:scale-95",
              )}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} fillOpacity={active ? 0.18 : 0} stroke="currentColor" strokeWidth={active ? 2.1 : 1.8} strokeLinecap="round" strokeLinejoin="round">
                {t.icon}
              </svg>
              <span className={cx("text-[10px]", active ? "font-bold" : "font-medium")}>{t.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
