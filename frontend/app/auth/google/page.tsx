"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthScreen, Link } from "@/components/AuthScreen";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { readGoogleResponse } from "@/lib/google";

/** Google redirects here after "Continue with Google". */
export default function GoogleCallbackPage() {
  const { loginWithGoogle } = useAuth();
  const router = useRouter();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    // The response can only be used once, so don't run twice (React dev mode re-runs effects)
    if (started.current) return;
    started.current = true;
    const res = readGoogleResponse();
    history.replaceState(null, "", location.pathname); // drop the token from the address bar
    if ("error" in res) {
      setError(res.error);
      return;
    }
    loginWithGoogle(res)
      .then(({ created }) => router.replace(created ? "/profile" : "/"))
      .catch((e) => setError((e as Error).message));
  }, [loginWithGoogle, router]);

  return (
    <AuthScreen
      title={error ? "Couldn't sign in" : "Signing you in…"}
      subtitle={error || "Checking your Google account"}
      footer={
        error ? (
          <Link href="/login" className="font-semibold text-accent">
            Back to log in
          </Link>
        ) : null
      }
    >
      {!error && (
        <div className="flex justify-center">
          <Spinner />
        </div>
      )}
    </AuthScreen>
  );
}
