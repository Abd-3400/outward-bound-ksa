"use client";
import { use, useEffect, useState } from "react";
import { Logo, Landscape, Spinner } from "@/components/brand";
import { sb } from "@/lib/supabase";

type Invite = { name: string; course: string; start: string; days: number; site: string | null; role: string; note: string | null; status: string; call_status: string } | null;
const ROLE: Record<string, string> = { lead: "مدرب رئيسي", assistant: "مدرب مساعد", safety: "مسؤول سلامة", specialist: "مدرب متخصص" };
const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** Public page a collaborating instructor opens from the WhatsApp invitation: available or not for this course. */
export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [v, setV] = useState<Invite | undefined>(undefined);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () => sb().rpc("get_call_invite", { p_token: token }).then(({ data, error }) => setV(error || !data ? null : (data as Invite)));
  useEffect(() => { if (!/^[0-9a-f-]{36}$/i.test(token)) { setV(null); return; } void load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const answer = async (available: boolean) => {
    setBusy(true); setErr("");
    const { error } = await sb().rpc("respond_call_invite", { p_token: token, p_available: available, p_note: note || null });
    setBusy(false);
    if (error) return setErr("تعذّر الإرسال، حاول مرة أخرى");
    void load();
  };
  const first = v?.name.split(" ")[0];
  return (
    <main className="min-h-screen bg-sand-light">
      <div className="topo-dark relative overflow-hidden px-5 pb-10 pt-8 text-center text-white">
        <div className="mx-auto mb-4 inline-block rounded-2xl bg-white px-3 py-2"><Logo className="h-9" /></div>
        <h1 className="text-2xl font-bold">دعوة للتدريب</h1>
        {v && <p className="mt-1 text-sand">{v.course}</p>}
        <Landscape className="absolute inset-x-0 bottom-0 h-10 w-full opacity-60" />
      </div>
      <div className="mx-auto -mt-4 max-w-lg space-y-3 px-4 pb-12">
        {v === undefined && <Spinner />}
        {v === null && <div className="card p-6 text-center">الرابط غير صحيح.</div>}
        {v && (
          <>
            <div className="card space-y-2 p-5 text-sm">
              <p>أهلًا {first} 👋</p>
              <div className="grid grid-cols-[6rem_1fr] gap-y-1.5">
                <span className="text-muted">الكورس</span><b>{v.course}</b>
                <span className="text-muted">البداية</span><span>{day(v.start)}</span>
                <span className="text-muted">المدة</span><span>{v.days} أيام</span>
                {v.site && <><span className="text-muted">الموقع</span><span>{v.site}</span></>}
                <span className="text-muted">الدور</span><span>{ROLE[v.role] ?? v.role}</span>
              </div>
              {v.note && <p className="rounded-lg bg-sand-light p-2 text-xs">{v.note}</p>}
            </div>
            {v.status === "selected" ? (
              <div className="card p-6 text-center"><div className="text-4xl">✅</div><h2 className="mt-2 text-lg font-bold text-navy">تم تأكيدك في الكورس</h2><p className="text-sm text-muted">ستصلك تفاصيل الإحاطة والتجمع على واتساب.</p></div>
            ) : v.status === "not_selected" || v.status === "expired" || v.call_status !== "open" ? (
              <div className="card p-6 text-center"><div className="text-4xl">🌿</div><h2 className="mt-2 text-lg font-bold text-navy">شكرًا {first}</h2><p className="text-sm text-muted">اكتمل فريق هذا الكورس. نتواصل معك في الكورس القادم.</p></div>
            ) : (
              <div className="card space-y-3 p-5">
                {v.status === "available" && <p className="rounded-lg bg-forest/10 p-2 text-center text-sm font-semibold text-forest">سجّلنا أنك متاح ✓ — سيصلك التأكيد عند الاختيار.</p>}
                {v.status === "unavailable" && <p className="rounded-lg bg-sand-light p-2 text-center text-sm">سجّلنا أنك غير متاح هذه المرة. يمكنك تغيير ردك.</p>}
                <p className="text-sm font-semibold">هل أنت متاح لهذا الكورس كاملًا؟</p>
                <input className="input" placeholder="ملاحظة (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn-primary" disabled={busy} onClick={() => answer(true)}>متاح</button>
                  <button className="btn-ghost" disabled={busy} onClick={() => answer(false)}>غير متاح</button>
                </div>
                {err && <p className="text-center text-sm font-semibold text-danger">{err}</p>}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
