"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sb } from "../supabase";
import { useAuth } from "../auth";
import type { Department, JobTitle, OpsProfile, OpsRole } from "./types";
import type { PickOption } from "@/components/ops/ui";

/** Online data loader for the operations module (server-side paging, sorting and filters). */
export function useLoad<T>(fn: () => PromiseLike<{ data: T | null; error: { message: string } | null; count?: number | null }>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; count: number | null; loading: boolean; error: string | null }>({ data: null, count: null, loading: true, error: null });
  const ref = useRef(fn);
  ref.current = fn;
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    const r = await ref.current();
    if (n !== seq.current) return; // a newer request finished first
    setState({ data: r.data, count: r.count ?? null, loading: false, error: r.error?.message ?? null });
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void reload(); }, deps);
  return { ...state, reload };
}

export const PAGE_SIZE = 25;
export const range = (page: number, size = PAGE_SIZE) => [page * size, page * size + size - 1] as const;

// ------------------------------------------------------------------ reference data + permissions
interface Refs {
  departments: Department[]; titles: JobTitle[]; roles: OpsRole[]; people: OpsProfile[];
  perms: Set<string>; ready: boolean;
  can: (p: string) => boolean; hasAccess: boolean; dept: (id: string | null | undefined) => string; title: (id: string | null | undefined) => string;
  person: (id: string | null | undefined) => string; reload: () => Promise<void>;
  /** Active units for a select, grouped by directorate (office first). `keep` keeps an inactive current value visible. */
  deptOptions: (keep?: string | null) => PickOption[];
  /** A unit plus its sections (a directorate filter covers all of its sections). */
  units: (id: string) => string[];
  /** The directorate a unit belongs to (itself for a directorate or the office). */
  directorateOf: (id: string | null | undefined) => Department | null;
}
const Ctx = createContext<Refs | null>(null);

export function OpsProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [s, setS] = useState({ departments: [] as Department[], titles: [] as JobTitle[], roles: [] as OpsRole[], people: [] as OpsProfile[], perms: new Set<string>(), ready: false });
  const load = useCallback(async () => {
    if (!profile) return;
    const db = sb();
    const [d, t, r, p, rp] = await Promise.all([
      db.from("departments").select("*").order("sort_order"),
      db.from("job_titles").select("*").order("name_ar"),
      db.from("roles").select("*").order("created_at"),
      db.from("profiles").select("id,full_name,email,phone,role,active,department_id,job_title_id,ops_role_id,manager_id,last_login_at").order("full_name"),
      // effective permissions: own role plus any approval delegated to me today
      db.rpc("my_permissions"),
    ]);
    const keys = (rp.data ?? []) as string[];
    setS({ departments: (d.data ?? []) as Department[], titles: (t.data ?? []) as JobTitle[], roles: (r.data ?? []) as OpsRole[], people: (p.data ?? []) as OpsProfile[], perms: new Set(keys), ready: true });
    void db.rpc("touch_last_login");
  }, [profile]);
  useEffect(() => { void load(); }, [load]);
  const value = useMemo<Refs>(() => {
    const dm = new Map(s.departments.map((x) => [x.id, x.name_ar]));
    const tm = new Map(s.titles.map((x) => [x.id, x.name_ar]));
    const pm = new Map(s.people.map((x) => [x.id, x.full_name]));
    return {
      ...s,
      can: (p) => s.perms.has(p),
      hasAccess: s.perms.size > 0,
      dept: (id) => (id ? dm.get(id) ?? "—" : "—"),
      title: (id) => (id ? tm.get(id) ?? "—" : "—"),
      person: (id) => (id ? pm.get(id) ?? "—" : "—"),
      reload: load,
      deptOptions: (keep) => deptOptions(s.departments, keep),
      units: (id) => [id, ...s.departments.filter((x) => x.parent_id === id).map((x) => x.id)],
      directorateOf: (id) => {
        const d = s.departments.find((x) => x.id === id);
        if (!d) return null;
        return d.kind === "section" ? s.departments.find((x) => x.id === d.parent_id) ?? d : d;
      },
    };
  }, [s, load]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function deptOptions(all: Department[], keep?: string | null): PickOption[] {
  const live = all.filter((d) => d.is_active || d.id === keep);
  const out: PickOption[] = [];
  for (const o of live.filter((d) => d.kind === "office")) out.push({ id: o.id, label: o.name_ar });
  for (const dir of live.filter((d) => d.kind === "directorate")) {
    out.push({ id: dir.id, label: `${dir.name_ar} (كامل الإدارة)`, group: dir.name_ar });
    for (const sec of live.filter((d) => d.kind === "section" && d.parent_id === dir.id)) out.push({ id: sec.id, label: sec.name_ar, group: dir.name_ar });
  }
  const seen = new Set(out.map((o) => o.id));
  for (const d of live) if (!seen.has(d.id)) out.push({ id: d.id, label: d.name_ar, group: "أخرى" });
  return out;
}

export function useOps() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOps outside OpsProvider");
  return v;
}

/** Escape user text for PostgREST `or=(…ilike…)` filters. */
export const likeQ = (q: string) => `%${q.replace(/[%_,()*\\]/g, " ").trim()}%`;
