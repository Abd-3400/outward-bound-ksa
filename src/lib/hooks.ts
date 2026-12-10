"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { cached, onOutboxChange, pendingCount } from "./offline";

/** Load data with the offline cache. Re-runs when `deps` change. */
export function useCached<T>(
  key: string | null,
  fetcher: () => PromiseLike<{ data: T | null; error: { message: string } | null }>,
  opts?: Parameters<typeof cached>[2],
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const fRef = useRef(fetcher);
  fRef.current = fetcher;
  const oRef = useRef(opts);
  oRef.current = opts;

  const reload = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    try {
      const r = await cached<T>(key, () => fRef.current(), oRef.current);
      setData(r.data);
      setFromCache(r.fromCache);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, setData, loading, error, fromCache, reload };
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function usePending() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const update = () => void pendingCount().then(setN);
    update();
    const off = onOutboxChange(update);
    return () => {
      off();
    };
  }, []);
  return n;
}

/** Read a URL query param (pages are wrapped in <Suspense> by the AppShell). */
export function useQueryParam(name: string): string | null {
  return useSearchParams().get(name);
}
