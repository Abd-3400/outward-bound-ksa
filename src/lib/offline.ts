"use client";
/**
 * Offline-first data layer.
 *
 *  - write():   runs a mutation now if online; if the network is down it is put in an
 *               IndexedDB "outbox" and replayed in order when the connection returns.
 *  - cached():  runs a read; on success the result is cached in IndexedDB, on network
 *               failure the last cached copy is returned. Pending outbox writes are
 *               overlaid on the rows so the user always sees their own latest edits.
 *  - uploads (damage photos) are queued as Blobs the same way.
 *
 * Ids are generated client-side (crypto.randomUUID) so queued inserts that depend on
 * each other (order → lines) replay correctly.
 */
import { get, set, del } from "idb-keyval";
import { sb } from "./supabase";

export type Op =
  | { id: string; kind: "upsert"; table: string; values: Record<string, unknown> | Record<string, unknown>[]; onConflict?: string; createdAt: number }
  | { id: string; kind: "insert"; table: string; values: Record<string, unknown> | Record<string, unknown>[]; createdAt: number }
  | { id: string; kind: "update"; table: string; values: Record<string, unknown>; match: Record<string, unknown>; createdAt: number }
  | { id: string; kind: "delete"; table: string; match: Record<string, unknown>; createdAt: number }
  | { id: string; kind: "upload"; bucket: string; path: string; blob: Blob; contentType: string; createdAt: number };

export type NewOp = Op extends infer T ? (T extends Op ? Omit<T, "id" | "createdAt"> : never) : never;

const OUTBOX = "obksa-outbox";
const FAILED = "obksa-outbox-failed";
const listeners = new Set<() => void>();

let memOutbox: Op[] | null = null;
let flushing = false;

async function loadOutbox(): Promise<Op[]> {
  if (memOutbox) return memOutbox;
  memOutbox = ((await get(OUTBOX)) as Op[] | undefined) ?? [];
  return memOutbox;
}
async function saveOutbox(ops: Op[]) {
  memOutbox = ops;
  await set(OUTBOX, ops);
  listeners.forEach((l) => l());
}

export function onOutboxChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export async function pendingCount() {
  return (await loadOutbox()).length;
}
export async function failedOps(): Promise<(Op & { error: string })[]> {
  return ((await get(FAILED)) as (Op & { error: string })[] | undefined) ?? [];
}
export async function clearFailed() {
  await del(FAILED);
  listeners.forEach((l) => l());
}

export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = String((e as { message?: string })?.message ?? e ?? "");
  return /Failed to fetch|NetworkError|Load failed|network|fetch failed|ERR_INTERNET|timeout/i.test(msg);
}

class ServerError extends Error {}

async function execute(op: Op): Promise<void> {
  const db = sb();
  let error: { message: string } | null = null;
  switch (op.kind) {
    case "upsert":
      ({ error } = await db.from(op.table).upsert(op.values as never, op.onConflict ? { onConflict: op.onConflict } : undefined));
      break;
    case "insert":
      ({ error } = await db.from(op.table).insert(op.values as never));
      break;
    case "update":
      ({ error } = await db.from(op.table).update(op.values as never).match(op.match));
      break;
    case "delete":
      ({ error } = await db.from(op.table).delete().match(op.match));
      break;
    case "upload":
      ({ error } = await db.storage.from(op.bucket).upload(op.path, op.blob, { contentType: op.contentType, upsert: true }));
      break;
  }
  if (error) {
    if (isNetworkError(error)) throw error;
    throw new ServerError(error.message);
  }
}

/**
 * Perform a write. Returns "saved" if it reached the server, "queued" if stored for later sync.
 * Throws on a real server error (validation / permission) so the UI can show it.
 */
export async function write(op: NewOp): Promise<"saved" | "queued"> {
  const full = { ...op, id: crypto.randomUUID(), createdAt: Date.now() } as Op;
  const box = await loadOutbox();
  // Keep order: if something is already waiting, queue behind it.
  if (box.length === 0 && navigator.onLine) {
    try {
      await execute(full);
      return "saved";
    } catch (e) {
      if (e instanceof ServerError) throw e;
      if (!isNetworkError(e)) throw e;
    }
  }
  await saveOutbox([...box, full]);
  void flush();
  return "queued";
}

/**
 * Several writes that must stay in order (e.g. create order then its lines).
 * Consecutive updates to the same table touch independent rows, so they are sent
 * together in small parallel batches — a 35-line stock check is one or two round
 * trips instead of 35. Anything that can't reach the server is queued in order.
 */
const BATCH = 8;
export async function writeAll(ops: NewOp[]): Promise<"saved" | "queued"> {
  const full = ops.map((op) => ({ ...op, id: crypto.randomUUID(), createdAt: Date.now() }) as Op);
  const queueRest = async (rest: Op[]) => {
    await saveOutbox([...(await loadOutbox()), ...rest]);
    void flush();
    return "queued" as const;
  };
  if ((await loadOutbox()).length > 0 || !navigator.onLine) return queueRest(full);

  let i = 0;
  while (i < full.length) {
    let j = i + 1;
    const first = full[i];
    if (first.kind === "update") {
      while (j < full.length && j - i < BATCH) {
        const next = full[j];
        if (next.kind !== "update" || next.table !== first.table) break;
        j++;
      }
    }
    const group = full.slice(i, j);
    const results = await Promise.allSettled(group.map(execute));
    const failed: Op[] = [];
    for (let k = 0; k < results.length; k++) {
      const r = results[k];
      if (r.status === "fulfilled") continue;
      if (r.reason instanceof ServerError || !isNetworkError(r.reason)) throw r.reason;
      failed.push(group[k]);
    }
    if (failed.length) return queueRest([...failed, ...full.slice(j)]);
    i = j;
  }
  return "saved";
}

export async function flush(): Promise<void> {
  if (flushing || typeof navigator === "undefined" || !navigator.onLine) return;
  flushing = true;
  try {
    let box = await loadOutbox();
    while (box.length) {
      const op = box[0];
      try {
        await execute(op);
      } catch (e) {
        if (e instanceof ServerError) {
          // Park it so the rest of the queue can continue; the UI shows failed items.
          const failed = await failedOps();
          await set(FAILED, [...failed, { ...op, error: e.message }]);
        } else {
          break; // still offline — try again later
        }
      }
      box = box.slice(1);
      await saveOutbox(box);
    }
  } finally {
    flushing = false;
  }
}

let started = false;
export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", () => void flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flush();
  });
  setInterval(() => void flush(), 30000);
  void flush();
}

// ---------------------------------------------------------------- reads

type PK = string[];

/** Overlay queued (not yet synced) writes for `table` onto `rows`. */
async function overlay<T extends Record<string, unknown>>(rows: T[], table: string, pk: PK, filter?: (r: T) => boolean): Promise<T[]> {
  const box = await loadOutbox();
  if (!box.length) return rows;
  const out = [...rows];
  const keyOf = (r: Record<string, unknown>) => pk.map((k) => String(r[k])).join("|");
  for (const op of box) {
    if (!("table" in op) || op.table !== table) continue;
    if (op.kind === "upsert" || op.kind === "insert") {
      const vals = Array.isArray(op.values) ? op.values : [op.values];
      for (const v of vals) {
        const idx = out.findIndex((r) => keyOf(r) === keyOf(v));
        if (idx >= 0) out[idx] = { ...out[idx], ...v } as T;
        else if (!filter || filter(v as T)) out.push(v as T);
      }
    } else if (op.kind === "update") {
      out.forEach((r, i) => {
        if (Object.entries(op.match).every(([k, val]) => r[k] === val)) out[i] = { ...r, ...op.values } as T;
      });
    } else if (op.kind === "delete") {
      for (let i = out.length - 1; i >= 0; i--) {
        if (Object.entries(op.match).every(([k, val]) => out[i][k] === val)) out.splice(i, 1);
      }
    }
  }
  return out;
}

export interface CachedResult<T> { data: T; fromCache: boolean }

/**
 * Run a Supabase read with an offline fallback.
 * `opts.table/pk` enables the pending-writes overlay for array results.
 */
export async function cached<T>(
  key: string,
  fetcher: () => PromiseLike<{ data: T | null; error: { message: string } | null }>,
  opts?: { table?: string; pk?: PK; filter?: (r: Record<string, unknown>) => boolean },
): Promise<CachedResult<T>> {
  const cacheKey = "obksa-cache:" + key;
  let data: T | null = null;
  let fromCache = false;
  try {
    if (!navigator.onLine) throw new Error("offline");
    const res = await fetcher();
    if (res.error) {
      if (isNetworkError(res.error)) throw res.error;
      throw new ServerError(res.error.message);
    }
    data = res.data as T;
    await set(cacheKey, data);
  } catch (e) {
    if (e instanceof ServerError) throw e;
    data = ((await get(cacheKey)) as T | undefined) ?? null;
    fromCache = true;
    if (data === null) throw new Error("لا يوجد اتصال، ولم تُحفظ هذه الصفحة مسبقًا على الجهاز. افتحها مرة واحدة أثناء الاتصال.");
  }
  if (opts?.table && opts.pk && Array.isArray(data)) {
    data = (await overlay(data as Record<string, unknown>[], opts.table, opts.pk, opts.filter)) as T;
  }
  return { data: data as T, fromCache };
}

/** Public URL for a stored photo (works offline — no network call). */
export function photoUrl(path: string) {
  return sb().storage.from("equipment-photos").getPublicUrl(path).data.publicUrl;
}
