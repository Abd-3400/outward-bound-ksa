"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { FlaskConical, Phone, Save, Mail, RotateCcw } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { Field, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { useAuth } from "@/lib/auth";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { DEFAULT_TEMPLATES, TEMPLATE_DEFS, TEMPLATE_VARS, renderTemplate } from "@/lib/journey/shared";
import type { JourneySettings } from "@/lib/types";

export default function JourneySettingsPage() {
  return (
    <RoleGate roles={["admin"]}>
      <Settings />
    </RoleGate>
  );
}

const NUMS: { key: keyof JourneySettings; label: string; hint: string; min: number; max: number }[] = [
  { key: "reminder1_days", label: "التذكير الأول (أيام قبل الرحلة)", hint: "الافتراضي 3", min: 1, max: 14 },
  { key: "reminder2_days", label: "التذكير الثاني (أيام قبل الرحلة)", hint: "الافتراضي 1", min: 0, max: 7 },
  { key: "send_hour", label: "ساعة إرسال التذكيرات", hint: "بتوقيت الرياض (0-23)", min: 0, max: 23 },
  { key: "fallback_hours", label: "مهلة الاتصال الاحتياطي (ساعات)", hint: "بعد الدعوة دون رد — الافتراضي 48", min: 2, max: 168 },
  { key: "max_call_attempts", label: "عدد محاولات الاتصال", hint: "بعدها تُنشأ مهمة لموظف", min: 1, max: 5 },
  { key: "call_retry_hours", label: "الفاصل بين المحاولات (ساعات)", hint: "", min: 1, max: 24 },
  { key: "quiet_start", label: "بداية ساعات الهدوء", hint: "لا رسائل ولا اتصالات — الافتراضي 22", min: 0, max: 23 },
  { key: "quiet_end", label: "نهاية ساعات الهدوء", hint: "الافتراضي 8", min: 0, max: 23 },
  { key: "family_update_hour", label: "ساعة تحديث العائلة", hint: "أثناء المعسكر", min: 8, max: 21 },
  { key: "feedback_days_after", label: "الاستبيان بعد المعسكر (أيام)", hint: "الافتراضي 2", min: 0, max: 14 },
  { key: "daily_summary_hour", label: "ساعة الملخص اليومي", hint: "الافتراضي 8 صباحًا", min: 0, max: 23 },
];

const SAMPLE: Record<string, string> = {
  name: "محمد", full_name: "محمد العتيبي", course: "رحلة القيادة في الطبيعة", date: "15 ديسمبر 2026", bus_time: "6:30 صباحًا", meeting_point: "بوابة 3 — جامعة الملك سعود",
  map_link: "https://maps.app.goo.gl/…", packing_list: "• حذاء مشي\n• قبعة", camp_rules: "• الالتزام بتعليمات القائد", emergency_contact: "0550000000",
  whatsapp_number: "0550000000", report_link: "https://…/r/…", feedback_link: "https://…/f/…", days_left: "3",
};

function Settings() {
  const toast = useToast();
  const { profile } = useAuth();
  const s = useCached<JourneySettings>("journey:settings", () => sb().from("journey_settings").select("*").eq("id", 1).single());
  const [f, setF] = useState<JourneySettings | null>(null);
  const [tpl, setTpl] = useState("invitation");
  useEffect(() => { if (s.data) setF(s.data); }, [s.data]);
  if (!f) return <Spinner />;

  const templates = { ...DEFAULT_TEMPLATES, ...Object.fromEntries(Object.entries(f.templates ?? {}).filter(([, v]) => v)) };
  const save = async () => {
    const { id: _id, last_daily_summary: _l, sim_clock_offset_minutes: _o, ...rest } = f;
    void _id; void _l; void _o;
    const { error } = await sb().from("journey_settings").update({ ...rest, updated_at: new Date().toISOString(), updated_by: profile?.id }).eq("id", 1);
    if (error) return toast(error.message, "err");
    toast("تم حفظ الإعدادات ✓");
    void s.reload();
  };
  const setTemplate = (key: string, v: string) => setF({ ...f, templates: { ...f.templates, [key]: v === DEFAULT_TEMPLATES[key] ? "" : v } });

  return (
    <div className="space-y-4 pb-28">
      <PageHeader title="إعدادات رحلة المشارك" subtitle="الرسائل، المواعيد، ساعات الهدوء، والمزوّدون" actions={<Link className="btn-ghost btn-sm" href="/admin/faq">الأسئلة الشائعة</Link>} />

      <div className="card grid gap-3 p-5 md:grid-cols-3">
        <Toggle icon={<FlaskConical className="h-5 w-5" />} label="وضع المحاكاة" hint="لا تُرسل أي رسالة أو اتصال حقيقي — تُسجّل في التطبيق فقط" on={f.simulation_mode} onChange={(v) => setF({ ...f, simulation_mode: v })} />
        <Toggle icon={<Phone className="h-5 w-5" />} label="الاتصال الآلي (voice_calls_enabled)" hint="عند إيقافه: تُنشأ مهمة لموظف بدل الاتصال" on={f.voice_calls_enabled} onChange={(v) => setF({ ...f, voice_calls_enabled: v })} />
        <Toggle icon={<Mail className="h-5 w-5" />} label="إشعارات البريد" hint="يتطلب إعداد مزوّد البريد (RESEND_API_KEY)" on={f.email_enabled} onChange={(v) => setF({ ...f, email_enabled: v })} />
        {!f.simulation_mode && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger md:col-span-3">⚠️ وضع المحاكاة متوقف: ستُرسل رسائل حقيقية عبر واتساب للمشاركين الموافقين. تأكد من إعداد واتساب والقوالب المعتمدة أولًا.</p>}
      </div>

      <div className="card grid gap-4 p-5 md:grid-cols-3">
        <Field label="رقم واتساب الرسمي للاستفسارات" hint="يظهر في الرسائل ({whatsapp_number})"><input className="input" dir="ltr" value={f.whatsapp_number ?? ""} onChange={(e) => setF({ ...f, whatsapp_number: e.target.value })} placeholder="9665XXXXXXXX" /></Field>
        {NUMS.map((n) => (
          <Field key={n.key} label={n.label} hint={n.hint}>
            <input type="number" className="input" min={n.min} max={n.max} value={f[n.key] as number} onChange={(e) => setF({ ...f, [n.key]: Math.max(n.min, Math.min(n.max, Number(e.target.value))) })} />
          </Field>
        ))}
      </div>

      <div className="card p-5">
        <h2 className="mb-1 font-bold text-navy">قوالب الرسائل</h2>
        <p className="mb-3 text-xs text-muted">المتغيرات المتاحة (اضغط لإضافتها): </p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {TEMPLATE_VARS.map((v) => <button key={v} className="chip bg-sand-light py-1 text-xs" dir="ltr" onClick={() => setTemplate(tpl, (templates[tpl] ?? "") + v)}>{v}</button>)}
        </div>
        <div className="grid gap-4 lg:grid-cols-[220px_1fr_1fr]">
          <div className="flex flex-col gap-1">
            {TEMPLATE_DEFS.map((d) => (
              <button key={d.key} onClick={() => setTpl(d.key)} className={`rounded-xl px-3 py-2 text-start text-sm ${tpl === d.key ? "bg-navy text-white" : "hover:bg-sand-light"}`}>
                {d.label}{f.templates?.[d.key] ? " •" : ""}
              </button>
            ))}
          </div>
          <div>
            <p className="mb-2 text-xs text-muted">{TEMPLATE_DEFS.find((d) => d.key === tpl)?.hint}</p>
            <textarea className="input min-h-[260px] leading-relaxed" value={templates[tpl] ?? ""} onChange={(e) => setTemplate(tpl, e.target.value)} />
            {f.templates?.[tpl] && <button className="btn-ghost btn-sm mt-2" onClick={() => setTemplate(tpl, DEFAULT_TEMPLATES[tpl])}><RotateCcw className="h-4 w-4" /> استعادة النص الافتراضي</button>}
            <div className="mt-3">
              <Field label="اسم القالب المعتمد في واتساب (اختياري)" hint="مطلوب للرسائل التي تبدأ منا (الدعوة، التذكيرات، الروابط) عند الإرسال الحقيقي — انظر README">
                <input className="input" dir="ltr" value={f.wa_templates?.[tpl] ?? ""} onChange={(e) => setF({ ...f, wa_templates: { ...f.wa_templates, [tpl]: e.target.value } })} placeholder="obksa_invitation" />
              </Field>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs text-muted">معاينة</p>
            <div className="rounded-2xl bg-[#ECE5DD] p-3">
              <div className="whitespace-pre-wrap rounded-2xl rounded-ss-sm bg-white p-3 text-sm leading-relaxed shadow-sm">{renderTemplate(templates[tpl] ?? "", { ...SAMPLE, whatsapp_number: f.whatsapp_number || SAMPLE.whatsapp_number })}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-16 z-30 border-t border-sand bg-white/95 p-3 backdrop-blur md:bottom-0">
        <div className="mx-auto max-w-6xl"><button className="btn-primary w-full" onClick={save}><Save className="h-5 w-5" /> حفظ الإعدادات</button></div>
      </div>
    </div>
  );
}

function Toggle({ icon, label, hint, on, onChange }: { icon: React.ReactNode; label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className={`flex items-start gap-3 rounded-2xl p-3 text-start ring-1 ${on ? "bg-forest/10 ring-forest/40" : "bg-sand-light ring-transparent"}`}>
      <span className={on ? "text-forest" : "text-muted"}>{icon}</span>
      <span className="flex-1"><span className="block font-semibold">{label}</span><span className="text-xs text-muted">{hint}</span></span>
      <span className={`mt-1 h-6 w-11 shrink-0 rounded-full p-0.5 transition ${on ? "bg-forest" : "bg-sand-dark"}`}><span className={`block h-5 w-5 rounded-full bg-white transition ${on ? "-translate-x-5" : ""}`} /></span>
    </button>
  );
}
