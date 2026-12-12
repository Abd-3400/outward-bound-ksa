"use client";
import { useEffect } from "react";
import Link from "next/link";
import { logError } from "@/lib/errlog";

/** Shown instead of a blank screen when a page crashes. The error is sent to the admin's error log. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { logError(error.message || "page crash", error.stack); }, [error]);
  return (
    <div className="card mx-auto max-w-md p-6 text-center">
      <h1 className="text-lg font-bold text-navy">حدث خطأ غير متوقع في هذه الصفحة</h1>
      <p className="mt-2 text-sm text-muted">سُجّل الخطأ تلقائيًا ليراجعه مدير النظام. بياناتك المحفوظة لم تتأثر.</p>
      <div className="mt-4 flex justify-center gap-2">
        <button className="btn-primary" onClick={reset}>إعادة المحاولة</button>
        <Link className="btn-ghost" href="/">الرئيسية</Link>
      </div>
    </div>
  );
}
