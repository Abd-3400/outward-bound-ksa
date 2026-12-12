"use client";
import { useEffect } from "react";
import { AuthProvider } from "@/lib/auth";
import { ToastProvider } from "@/components/ui";
import { I18nRuntime } from "@/lib/i18n";
import { installErrorLog } from "@/lib/errlog";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  useEffect(() => installErrorLog(), []);
  return (
    <AuthProvider>
      <ToastProvider>{children}</ToastProvider>
      <I18nRuntime />
    </AuthProvider>
  );
}
