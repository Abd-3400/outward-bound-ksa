"use client";
import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Copy, ExternalLink, MessageCircle, Sparkles, Wand2 } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCached, useOnline, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { write } from "@/lib/offline";
import { api } from "@/lib/api";
import type { Course, Participant, Report } from "@/lib/types";
import { reportLink, waPhone } from "@/lib/format";
import { Badge, MicButton, Modal, PageHeader, savedMsg, useToast } from "@/components/ui";
import { CompassRose, EmptyState, Spinner } from "@/components/brand";

const FIELDS: { key: "strengths" | "improvements" | "advice" | "trainer_message"; label: string }[] = [
  { key: "strengths", label: "نقاط القوة" },
  { key: "improvements", label: "مجالات التطوير" },
  { key: "advice", label: "نصيحة المدرب" },
  { key: "trainer_message", label: "رسالة المدرب" },
];

export default function FinalReportsPage() {
  const courseId = useQueryParam("course");
  const { profile } = useAuth();
  const toast = useToast();
  const online = useOnline();
  const course = useCached<Course>(courseId ? "course:" + courseId : null, () => sb().from("courses").select("*").eq("id", courseId!).single());
  const parts = useCached<Participant[]>(courseId ? "parts:" + courseId : null, () => sb().from("participants").select("*").eq("course_id", courseId!).order("team").order("full_name"));
  const reps = useCached<Report[]>(courseId ? "reports:" + courseId : null, () => sb().from("reports").select("*").eq("course_id", courseId!), {
    table: "reports", pk: ["participant_id"], filter: (r) => r.course_id === courseId,
  });
  const [open, setOpen] = useState<Participant | null>(null);
  const [form, setForm] = useState<Partial<Report>>({});
  const [gen, setGen] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState(false);

  if (!courseId) return null;
  if (!course.data || !parts.data || !reps.data) return <Spinner />;
  const c = course.data;
  if (profile && profile.role !== "admin" && c.trainer_id !== profile.id) return <EmptyState title="هذه الدورة ليست مسندة إليك" />;
  const repOf = (pid: string) => reps.data!.find((r) => r.participant_id === pid);

  async function generate(p: Participant) {
    if (!online) return toast("توليد المسودة يحتاج اتصالًا بالإنترنت", "warn");
    setGen((g) => new Set(g).add(p.id));
    try {
      const r = await api<Report>("/api/ai-report", "POST", { participant_id: p.id });
      if (open?.id === p.id) setForm(r);
      await reps.reload();
      return true;
    } catch (e) {
      toast(`${p.full_name}: ${(e as Error).message}`, "err");
      return false;
    } finally {
      setGen((g) => { const n = new Set(g); n.delete(p.id); return n; });
    }
  }

  async function generateAll() {
    setBulk(true);
    const todo = parts.data!.filter((p) => !repOf(p.id));
    let ok = 0;
    for (const p of todo) if (await generate(p)) ok++;
    setBulk(false);
    toast(`تم إعداد ${ok} مسودة — راجعها واعتمدها`);
  }

  const openEditor = (p: Participant) => {
    setOpen(p);
    setForm(repOf(p.id) ?? {});
  };

  async function save(approve: boolean) {
    if (!open) return;
    if (approve && FIELDS.some((f) => !form[f.key]?.trim())) return toast("أكمل كل الأقسام قبل الاعتماد", "warn");
    const now = new Date().toISOString();
    try {
      const r = await write({
        kind: "upsert", table: "reports", onConflict: "participant_id",
        values: {
          participant_id: open.id, course_id: c.id,
          strengths: form.strengths ?? null, improvements: form.improvements ?? null, advice: form.advice ?? null, trainer_message: form.trainer_message ?? null,
          status: approve ? "approved" : "draft",
          approved_by: approve ? profile!.id : null, approved_at: approve ? now : null, updated_at: now,
        },
      });
      toast(savedMsg(r, approve ? "تم اعتماد التقرير" : "تم حفظ المسودة"));
      if (approve) setOpen(null);
      await reps.reload();
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  const share = async (p: Participant, how: "wa" | "copy") => {
    const link = reportLink(p.report_token);
    if (how === "copy") {
      await navigator.clipboard.writeText(link);
      toast("تم نسخ الرابط");
    } else {
      const msg = `مرحبًا ${p.full_name.split(" ")[0]} 🌄\nشكرًا لمشاركتك في «${c.name}» مع أوتوورد باوند السعودية.\nهذا تقريرك الشخصي عن رحلتك:\n${link}`;
      window.open(`https://wa.me/${waPhone(p.phone)}?text=${encodeURIComponent(msg)}`, "_blank");
    }
    void write({ kind: "update", table: "reports", match: { participant_id: p.id }, values: { sent_at: new Date().toISOString() } }).then(() => reps.reload());
  };

  const approved = reps.data.filter((r) => r.status === "approved").length;
  const missing = parts.data.filter((p) => !repOf(p.id)).length;

  return (
    <div>
      <PageHeader title="التقارير النهائية" subtitle={c.name} back={`/course?id=${c.id}`} />
      <p className="mb-3 rounded-xl bg-forest/10 p-3 text-xs text-forest">بعد اعتماد التقرير وانتهاء المعسكر يُرسل رابطه تلقائيًا للمشارك عبر واتساب (لمن وافق). زر واتساب هنا للإرسال اليدوي فقط.</p>
      <div className="topo-dark relative mb-4 overflow-hidden rounded-card p-4 text-white">
        <CompassRose accent={false} className="absolute -left-6 -top-6 h-28 w-28 text-white/10" />
        <div className="flex items-center justify-between">
          <div>
            <div className="text-2xl font-bold">{approved}/{parts.data.length}</div>
            <div className="text-xs text-sand">تقرير معتمد</div>
          </div>
          {missing > 0 && (
            <button className="btn-accent btn-sm" disabled={bulk || !online} onClick={generateAll}>
              <Sparkles className="h-4 w-4" /> {bulk ? "جارٍ الإعداد..." : `إعداد ${missing} مسودة بالذكاء الاصطناعي`}
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-sand">المسودات تُكتب من الانطباع الأول والتقييمات اليومية والأنشطة والملاحظات. راجع وعدّل ثم اعتمد.</p>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        {parts.data.map((p) => {
          const r = repOf(p.id);
          const busy = gen.has(p.id);
          return (
            <div key={p.id} className="card p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">{p.full_name}</div>
                  <div className="text-xs text-muted">الفريق {p.team}</div>
                </div>
                {busy ? <CompassRose className="h-6 w-6 text-navy" spin /> : r?.status === "approved" ? <Badge tone="forest"><CheckCircle2 className="h-3 w-3" /> معتمد{r.sent_at ? " · أُرسل" : ""}</Badge> : r ? <Badge tone="warn">مسودة</Badge> : <Badge tone="muted">لم يُعدّ</Badge>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {!r && <button className="btn-ghost btn-sm" disabled={busy || !online} onClick={() => generate(p)}><Wand2 className="h-4 w-4" /> مسودة ذكية</button>}
                <button className="btn-ghost btn-sm" onClick={() => openEditor(p)}>{r ? "مراجعة وتعديل" : "كتابة يدوية"}</button>
                {r?.status === "approved" && (
                  <>
                    <button className="btn-secondary btn-sm" onClick={() => share(p, "wa")}><MessageCircle className="h-4 w-4" /> واتساب</button>
                    <button className="btn-ghost btn-sm" onClick={() => share(p, "copy")}><Copy className="h-4 w-4" /></button>
                    <Link className="btn-ghost btn-sm" href={`/r/${p.report_token}`} target="_blank"><ExternalLink className="h-4 w-4" /></Link>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `تقرير ${open.full_name}` : ""}
        footer={
          <>
            <button className="btn-secondary flex-1" onClick={() => save(true)}><CheckCircle2 className="h-5 w-5" /> اعتماد</button>
            <button className="btn-ghost" onClick={() => save(false)}>حفظ كمسودة</button>
          </>
        }>
        {open && (
          <div className="space-y-4">
            {!repOf(open.id) && online && (
              <button className="btn-accent btn-sm w-full" disabled={gen.has(open.id)} onClick={() => generate(open)}>
                <Sparkles className="h-4 w-4" /> {gen.has(open.id) ? "جارٍ الكتابة..." : "اكتب لي مسودة"}
              </button>
            )}
            {FIELDS.map((f) => (
              <div key={f.key}>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-sm font-semibold">{f.label}</span>
                  <MicButton onText={(t) => setForm((x) => ({ ...x, [f.key]: ((x[f.key] as string) ? x[f.key] + " " : "") + t }))} />
                </div>
                <textarea className="input min-h-[110px]" value={(form[f.key] as string) ?? ""} onChange={(e) => setForm((x) => ({ ...x, [f.key]: e.target.value }))} />
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
