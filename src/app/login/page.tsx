"use client";
import { LangToggle } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { CompassRose, Landscape, Logo } from "@/components/brand";
import { CORE_VALUES } from "@/lib/constants";

export default function LoginPage() {
  const router = useRouter();
  const { session } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (session) router.replace("/");
  }, [session, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setErr(navigator.onLine ? "البريد أو كلمة المرور غير صحيحة" : "تحتاج اتصالًا بالإنترنت لتسجيل الدخول أول مرة");
    else router.replace("/");
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-b from-navy-dark via-navy to-navy-light">
      <div className="topo absolute inset-0 opacity-70" />
      <CompassRose accent={false} className="absolute -left-20 -top-20 h-72 w-72 text-white/5" />
      <div className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
        <div className="mb-6 flex justify-center">
          <div className="rounded-2xl bg-white/95 px-4 py-2 shadow-lg">
            <Logo className="h-12" />
          </div>
        </div>
        <h1 className="text-center text-2xl font-bold text-white">أوتوورد باوند السعودية</h1>
        <p className="mt-1 text-center text-sand">منصة وطنية للتعلّم التجريبي</p>

        <form onSubmit={submit} className="card mt-8 space-y-4 p-6">
          <div>
            <label className="mb-1 block text-sm font-semibold">البريد الإلكتروني</label>
            <input className="input" type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold">كلمة المرور</label>
            <input className="input" type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {err && <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">{err}</p>}
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? <CompassRose className="h-5 w-5" spin /> : <LogIn className="h-5 w-5" />}
            دخول
          </button>
          <p className="text-center text-xs text-muted">بعد أول دخول يعمل التطبيق حتى بدون تغطية 🏕️</p>
          <div className="text-center"><LangToggle className="text-xs font-semibold text-navy underline" /></div>
        </form>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {CORE_VALUES.map((v) => (
            <span key={v.label} className="rounded-full bg-white/10 px-3 py-1 text-xs text-sand">
              {v.label}
            </span>
          ))}
        </div>
      </div>
      <Landscape night className="relative z-0 h-36 w-full" />
    </div>
  );
}
