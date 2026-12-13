"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthScreen, GoogleButton, Link, OrDivider } from "@/components/AuthScreen";
import { Button, ErrorText, TextInput } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { startGoogleSignIn } from "@/lib/google";

export default function LoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleId, setGoogleId] = useState<string | null>(null);

  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);

  // First run: no accounts yet, so send the owner to create the admin account
  useEffect(() => {
    api<{ needsSetup: boolean; googleClientId: string | null }>("/auth/status")
      .then((r) => {
        if (r.needsSetup) router.replace("/register");
        else setGoogleId(r.googleClientId);
      })
      .catch(() => {});
  }, [router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(email, password);
      router.replace("/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      title="Welcome back"
      subtitle="Log in to track your day"
      footer={
        <>
          Have an invite code?{" "}
          <Link href="/register" className="font-semibold text-accent">
            Create account
          </Link>
          <div className="mt-4">
            <Link href="/admin" className="text-[14px] text-ink2 underline-offset-2 hover:underline">
              Admin dashboard →
            </Link>
          </div>
        </>
      }
    >
      {googleId && (
        <>
          <GoogleButton onClick={() => startGoogleSignIn(googleId)} />
          <OrDivider />
        </>
      )}
      <form onSubmit={submit} className="space-y-3">
        <TextInput type="email" autoComplete="email" inputMode="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <TextInput type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" loading={busy} className="w-full">
          Log In
        </Button>
      </form>
    </AuthScreen>
  );
}
