"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb } from "./supabase";
import type { Profile, Role } from "./types";
import { startSync } from "./offline";

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  hasRole: (...r: Role[]) => boolean;
}

const Ctx = createContext<AuthState | null>(null);
const PROFILE_KEY = "obksa-profile";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      localStorage.removeItem(PROFILE_KEY);
      return;
    }
    // Cached copy first, so the app opens instantly (and offline).
    const cachedRaw = localStorage.getItem(PROFILE_KEY);
    if (cachedRaw) {
      const p = JSON.parse(cachedRaw) as Profile;
      if (p.id === s.user.id) setProfile(p);
    }
    try {
      const { data } = await sb().from("profiles").select("*").eq("id", s.user.id).maybeSingle();
      if (data) {
        setProfile(data as Profile);
        localStorage.setItem(PROFILE_KEY, JSON.stringify(data));
      }
    } catch {
      /* offline — keep cached profile */
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    sb().auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadProfile(data.session);
      setLoading(false);
      if (data.session) startSync();
    });
    const { data: sub } = sb().auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void loadProfile(s);
      if (s) startSync();
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signOut = useCallback(async () => {
    await sb().auth.signOut();
    localStorage.removeItem(PROFILE_KEY);
    window.location.href = "/login";
  }, []);

  const hasRole = useCallback((...r: Role[]) => !!profile && r.includes(profile.role), [profile]);

  return <Ctx.Provider value={{ session, profile, loading, signOut, hasRole }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
