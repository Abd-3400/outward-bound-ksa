"use client";
import type { ReactNode } from "react";
import { OpsProvider, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { Spinner } from "@/components/brand";


export default function OpsLayout({ children }: { children: ReactNode }) {
  return <OpsProvider><Shell>{children}</Shell></OpsProvider>;
}

function Shell({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const ops = useOps();
  if (!profile) return null;
  const allowed = profile.role === "admin" || !!profile.ops_role_id;
  if (!allowed) return <div className="card p-6 text-center text-muted">منظومة التشغيل متاحة لمن لديه دور تشغيلي. اطلب من مدير النظام إسناد دور لك.</div>;
  if (!ops.ready) return <Spinner label="جارٍ التحميل…" />;
  return <>{children}</>;
}
