"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, tokenStore, type Profile, type User } from "./api";

interface AuthState {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { name: string; email: string; password: string; inviteCode?: string }) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) {
      setUser(null);
      setProfile(null);
      return;
    }
    try {
      const r = await api<{ user: User; profile: Profile }>("/me");
      setUser(r.user);
      setProfile(r.profile);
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

  const logout = () => {
    tokenStore.clear();
    setUser(null);
    setProfile(null);
    location.href = "/login";
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, login, register, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
