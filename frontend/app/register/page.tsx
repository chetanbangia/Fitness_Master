"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthScreen, Link } from "@/components/AuthScreen";
import { Button, ErrorText, TextInput } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";

export default function RegisterPage() {
  const { register, user } = useAuth();
  const router = useRouter();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", inviteCode: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);

  useEffect(() => {
    api<{ needsSetup: boolean }>("/auth/status")
      .then((r) => setNeedsSetup(r.needsSetup))
      .catch(() => {});
  }, []);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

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
      subtitle={needsSetup ? "This first account becomes the admin" : "You need an invite code from the admin"}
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
