"use client";
import { useState } from "react";
import { Copy, MessageCircle, Printer } from "lucide-react";

export function ShareBar({ name, course }: { name: string; course: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window !== "undefined" ? window.location.href : "";
  const wa = () => {
    const msg = `رحلتي في «${course}» مع أوتوورد باوند السعودية 🏕️ — ${name}\n${window.location.href}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };
  const copy = async () => {
    await navigator.clipboard.writeText(url || window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="my-5 flex flex-wrap justify-center gap-2 print:hidden">
      <button onClick={wa} className="btn-secondary"><MessageCircle className="h-5 w-5" /> إرسال عبر واتساب</button>
      <button onClick={copy} className="btn-ghost"><Copy className="h-5 w-5" /> {copied ? "تم النسخ ✓" : "نسخ الرابط"}</button>
      <button onClick={() => window.print()} className="btn-ghost"><Printer className="h-5 w-5" /> طباعة / PDF</button>
    </div>
  );
}
