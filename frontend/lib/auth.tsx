"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, tokenStore, type Profile, type Targets, type User } from "./api";

interface AuthState {
  user: User | null;
  profile: Profile | null;
  /** Daily calorie and macro targets; null until body details are filled in. */
  targets: Targets | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { name: string; email: string; password: string; inviteCode?: string }) => Promise<void>;
  /** Google sign-in: send the ID token to the API and keep the returned session. */
  loginWithGoogle: (data: { idToken: string; nonce: string; inviteCode?: string }) => Promise<{ created: boolean }>;
  /** Clears the session and goes to the member login (or another page, e.g. /admin). */
  logout: (to?: string) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [targets, setTargets] = useState<Targets | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setUser(null);
      setProfile(null);
      return;
    }
    try {
      const r = await api<{ user: User; profile: Profile; targets: Targets | null }>("/me");
      setUser(r.user);
      setProfile(r.profile);
      setTargets(r.targets);
    } catch {
      setUser(null);
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const login = async (email: string, password: string) => {
    const r = await api<{ token: string }>("/auth/login", { body: { email, password } });
    tokenStore.set(r.token);
    await refresh();
  };

  const register: AuthState["register"] = async (data) => {
    const r = await api<{ token: string }>("/auth/register", { body: data });
    tokenStore.set(r.token);
    await refresh();
  };

  const loginWithGoogle: AuthState["loginWithGoogle"] = async (data) => {
    const r = await api<{ token: string; created: boolean }>("/auth/google", { body: data });
    tokenStore.set(r.token);
    await refresh();
    return { created: r.created };
  };

  const logout = (to = "/login") => {
    tokenStore.clear();
    setUser(null);
    setProfile(null);
    location.href = to;
  };

  return (
    <AuthContext.Provider value={{ user, profile, targets, loading, login, register, loginWithGoogle, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
