"use client";
import { sb } from "@/lib/supabase";

/** Send a browser error to the admin's error log (client_errors). Never throws. */
const seen = new Set<string>();
export function logError(message: string, stack?: string | null) {
  try {
    if (!message || !navigator.onLine) return;
    // ignore noise that is not ours
    if (/ResizeObserver loop|Script error\.?$|chrome-extension:|safari-extension:|Load failed$|NetworkError when attempting|Failed to fetch$/i.test(message)) return;
    const key = message + location.pathname;
    if (seen.has(key)) return;
    seen.add(key);
    void sb().auth.getSession().then(({ data }) => {
      if (!data.session) return;
      void sb().from("client_errors").insert({ message: message.slice(0, 1000), stack: stack?.slice(0, 4000) ?? null, path: location.pathname + location.search, user_agent: navigator.userAgent.slice(0, 300) });
    });
  } catch { /* never break the page */ }
}

export function installErrorLog() {
  const onErr = (e: ErrorEvent) => logError(e.message, e.error instanceof Error ? e.error.stack : null);
  const onRej = (e: PromiseRejectionEvent) => {
    const r = e.reason;
    logError(r instanceof Error ? r.message : String(r ?? "unhandled rejection"), r instanceof Error ? r.stack : null);
  };
  window.addEventListener("error", onErr);
  window.addEventListener("unhandledrejection", onRej);
  return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onRej); };
}
