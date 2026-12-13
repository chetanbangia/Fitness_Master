"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthScreen, GoogleButton, Link, OrDivider } from "@/components/AuthScreen";
import { Button, ErrorText, TextInput } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { startGoogleSignIn } from "@/lib/google";

export default function RegisterPage() {
  const { register, user } = useAuth();
  const router = useRouter();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", inviteCode: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleId, setGoogleId] = useState<string | null>(null);

  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);

  useEffect(() => {
    api<{ needsSetup: boolean; googleClientId: string | null }>("/auth/status")
      .then((r) => {
        setNeedsSetup(r.needsSetup);
        setGoogleId(r.googleClientId);
      })
      .catch(() => {});
  }, []);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const google = () => {
    if (!googleId) return;
    if (!needsSetup && !form.inviteCode.trim()) {
      setError("Enter your invite code first. If the admin added your Gmail, just use Log in → Continue with Google.");
      return;
    }
    startGoogleSignIn(googleId, needsSetup ? undefined : form.inviteCode.trim());
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await register({ ...form, inviteCode: needsSetup ? undefined : form.inviteCode });
      router.replace(needsSetup ? "/profile" : "/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthScreen
      title={needsSetup ? "Set up Vitals" : "Join Vitals"}
      subtitle={needsSetup ? "This first account becomes the admin" : "Enter the invite code from the admin"}
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-accent">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {!needsSetup && (
          <TextInput
            placeholder="Invite code"
            autoCapitalize="characters"
            autoCorrect="off"
            value={form.inviteCode}
            onChange={(e) => setForm({ ...form, inviteCode: e.target.value.toUpperCase() })}
            className="text-center font-mono tracking-[0.3em]"
            required
          />
        )}
        {googleId && (
          <>
            <GoogleButton onClick={google} label="Sign up with Google" />
            <OrDivider />
          </>
        )}
        <TextInput placeholder="Your name" autoComplete="name" value={form.name} onChange={set("name")} required />
        <TextInput type="email" placeholder="Email" autoComplete="email" inputMode="email" value={form.email} onChange={set("email")} required />
        <TextInput type="password" placeholder="Password (8+ characters)" autoComplete="new-password" minLength={8} value={form.password} onChange={set("password")} required />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" loading={busy} className="w-full">
          Create Account
        </Button>
      </form>
    </AuthScreen>
  );
}
