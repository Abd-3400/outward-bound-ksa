import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "./types";

const URL = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

/** Supabase client acting as the calling user (RLS applies). */
export function userClient(token: string): SupabaseClient {
  return createClient(URL(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Service-role client (bypasses RLS). Server only. */
export function adminClient(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(URL(), key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Resolve the caller from the Authorization header. */
export async function caller(req: Request): Promise<{ token: string; profile: Profile } | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const db = userClient(token);
  const { data: u } = await db.auth.getUser(token);
  if (!u.user) return null;
  const { data: profile } = await db.from("profiles").select("*").eq("id", u.user.id).maybeSingle();
  if (!profile || !profile.active) return null;
  return { token, profile: profile as Profile };
}
