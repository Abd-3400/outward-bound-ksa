"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Megaphone, Send, X } from "lucide-react";
import { sb } from "@/lib/supabase";
import { api } from "@/lib/api";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import { todayRiyadh } from "@/lib/ops/labels";
import { Field, Modal, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Crumbs, Empty, fmtD, fmtDT } from "@/components/ops/ui";

const ROLE: Record<string, string> = { lead: "مدرب رئيسي", assistant: "مدرب مساعد", safety: "مسؤول سلامة", specialist: "مدرب متخصص" };
const CALL: Record<string, { label: string; cls: string }> = {
  open: { label: "مفتوح", cls: "bg-warn/10 text-warn" }, filled: { label: "اكتمل", cls: "bg-forest/10 text-forest" }, closed: { label: "مغلق", cls: "bg-sand-light text-muted" },
};
const INV: Record<string, { label: string; cls: string }> = {
  pending: { label: "بانتظار الرد", cls: "text-muted" }, available: { label: "متاح", cls: "font-bold text-forest" }, unavailable: { label: "غير متاح", cls: "text-muted" },
  selected: { label: "تم اختياره", cls: "font-bold text-navy" }, not_selected: { label: "شُكر — اكتمل العدد", cls: "text-muted" }, expired: { label: "انتهى", cls: "text-muted" },
};
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

type Call = { id: string; course_id: string; needed: number; role: string; competency: string | null; note: string | null; status: string; wave: number; created_at: string; last_wave_at: string | null; filled_at: string | null;
  courses: { name: string; start_date: string; days: number } | null; call_invites: { status: string }[] };

export default function CallsPage() {
  const ops = useOps();
  const router = useRouter();
  const id = useQueryParam("id");
  const isNew = useQueryParam("new") === "1";
  const manage = ops.can("instructors.manage");
  const list = useLoad<Call[]>(() => sb().from("instructor_calls").select("*, courses(name,start_date,days), call_invites(status)").order("created_at", { ascending: false }).limit(100) as never, []);
  if (ops.ready && !ops.can("instructors.view") && !manage) return <Empty title="النداءات لإدارة المدربين" />;
  if (id) return <CallDetail id={id} />;
  return (
    <div className="space-y-4">
      <PageHeader title="نداءات المتعاونين" subtitle="عند حاجة كورس لمدربين يُرسل نداء للمتعاونين المناسبين على دفعات، ويختار المنسق من المتاحين"
        actions={manage && <button className="btn-primary btn-sm" onClick={() => router.push("/ops/calls?new=1")}><Megaphone className="h-4 w-4" /> نداء جديد</button>} />
      <div className="card bg-sand-light/40 p-3 text-xs leading-relaxed text-muted">
        يُختار المدعوون آليًا: الكفاءة المطلوبة، وشهادة إسعافات سارية حتى نهاية الكورس، ولا تعارض مع كورس آخر. الترتيب بالتقييم مع خصم لمن أخذ كورسات كثيرة مؤخرًا حتى تتوزع الفرص،
        ومقعد في كل دفعة لمتعاون جديد (ولا يُدعى الجديد كمدرب رئيسي قبل تقييمه في كورسين). إن لم يكتمل العدد خلال 24 ساعة تُرسل الدفعة التالية تلقائيًا.
      </div>
      {!list.data ? <Spinner /> : !list.data.length ? <Empty title="لا توجد نداءات بعد" hint="افتح نداءً عندما ينقص كورسًا مدربون." /> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-sand-light text-xs text-muted"><tr><th className="p-2 text-start">الكورس</th><th className="p-2">الدور</th><th className="p-2">المطلوب</th><th className="p-2">دُعي</th><th className="p-2">متاح</th><th className="p-2">اختير</th><th className="p-2">الحالة</th></tr></thead>
            <tbody>
              {list.data.map((c) => {
                const st = (s: string) => c.call_invites.filter((v) => v.status === s).length;
                return (
                  <tr key={c.id} className="border-t border-sand">
                    <td className="p-2"><Link className="font-semibold text-navy hover:underline" href={`/ops/calls?id=${c.id}`}>{c.courses?.name}</Link><div className="text-xs text-muted">{fmtD(c.courses?.start_date)}</div></td>
                    <td className="p-2 text-center">{ROLE[c.role]}</td><td className="p-2 text-center tabular-nums">{c.needed}</td><td className="p-2 text-center tabular-nums">{c.call_invites.length}</td>
                    <td className="p-2 text-center font-bold tabular-nums text-forest">{st("available")}</td><td className="p-2 text-center font-bold tabular-nums">{st("selected")}</td>
                    <td className="p-2 text-center"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${CALL[c.status].cls}`}>{CALL[c.status].label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {isNew && manage && <NewCall onClose={() => router.replace("/ops/calls")} onDone={(cid) => { void list.reload(); router.replace(`/ops/calls?id=${cid}`); }} />}
    </div>
  );
}

function NewCall({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const toast = useToast();
  const today = todayRiyadh();
  const courseQ = useQueryParam("course");
  const courses = useLoad<{ id: string; name: string; start_date: string; days: number }[]>(() => sb().from("courses").select("id,name,start_date,days").is("deleted_at", null)
    .not("lifecycle_status", "in", "(cancelled,closed,completed,draft)").gt("start_date", today).lte("start_date", addDays(today, 90)).order("start_date").limit(200), [today]);
  const comps = useLoad<{ competencies: string[] }[]>(() => sb().from("instructors").select("competencies").eq("employment_type", "collaborator").limit(500), []);
  const [v, setV] = useState({ course: courseQ ?? "", needed: 1, role: "assistant", competency: "", note: "" });
  const [busy, setBusy] = useState(false);
  const all = [...new Set((comps.data ?? []).flatMap((x) => x.competencies))].sort();
  const save = async () => {
    if (!v.course) return toast("اختر الكورس", "err");
    setBusy(true);
    const { data, error } = await sb().rpc("create_call", { p_course: v.course, p_needed: v.needed, p_role: v.role, p_competency: v.competency || null, p_note: v.note || null });
    if (error) { setBusy(false); return toast(error.message, "err"); }
    const n = await sb().from("call_invites").select("id", { count: "exact", head: true }).eq("call_id", data as string);
    await api("/api/ops/calls", "POST", { call_id: data }).catch(() => null);
    setBusy(false);
    toast(n.count ? `أُرسلت ${n.count} دعوة ✓` : "لا يوجد متعاون مناسب الآن — جرّب دون تحديد الكفاءة", n.count ? "ok" : "warn");
    onDone(data as string);
  };
  return (
    <Modal open title="نداء للمتعاونين" onClose={onClose}
      footer={<><button className="btn-primary flex-1" disabled={busy} onClick={save}><Send className="h-4 w-4" /> إرسال النداء</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="space-y-3">
        <Field label="الكورس">
          <select className="input" value={v.course} onChange={(e) => setV({ ...v, course: e.target.value })}>
            <option value="">اختر كورسًا قادمًا</option>
            {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name} — {fmtD(c.start_date)}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="العدد المطلوب"><input type="number" min={1} max={30} className="input" value={v.needed} onChange={(e) => setV({ ...v, needed: Math.max(1, Number(e.target.value)) })} /></Field>
          <Field label="الدور"><select className="input" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        <Field label="الكفاءة المطلوبة (اختياري)">
          <input className="input" list="comps" value={v.competency} onChange={(e) => setV({ ...v, competency: e.target.value })} placeholder="مثال: تسلق" />
          <datalist id="comps">{all.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="ملاحظة تظهر في الرسالة (اختياري)"><input className="input" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="مثال: الإحاطة مساء الأربعاء في المقر" /></Field>
        <p className="text-xs text-muted">تُرسل الدفعة الأولى لضعف العدد المطلوب، وتصل الرسالة على واتساب مع رابط للرد «متاح / غير متاح».</p>
      </div>
    </Modal>
  );
}

type Invite = { id: string; status: string; wave: number; note: string | null; sent_at: string | null; responded_at: string | null; instructor_id: string;
  instructors: { full_name: string; phone: string | null; first_aid_expiry: string | null } | null };
type Cand = { instructor_id: string; full_name: string; score: number | null; rated: number; recent: number; is_new: boolean; missing_file: boolean; rank_score: number };

function CallDetail({ id }: { id: string }) {
  const ops = useOps();
  const toast = useToast();
  const manage = ops.can("instructors.manage");
  const c = useLoad<Call>(() => sb().from("instructor_calls").select("*, courses(name,start_date,days), call_invites(status)").eq("id", id).single() as never, [id]);
  const inv = useLoad<Invite[]>(() => sb().from("call_invites").select("id,status,wave,note,sent_at,responded_at,instructor_id,instructors(full_name,phone,first_aid_expiry)").eq("call_id", id).order("wave").order("created_at") as never, [id]);
  const next = useLoad<Cand[]>(() => sb().rpc("call_candidates", { p_call: id }) as never, [id]);
  if (c.error) return <Empty title="النداء غير متاح" />;
  if (!c.data || !inv.data) return <Spinner />;
  const x = c.data;
  const reload = () => { void c.reload(); void inv.reload(); void next.reload(); };
  const pick = async (invite: string) => {
    const { error } = await sb().rpc("select_call_invite", { p_invite: invite });
    if (error) return toast(error.message, "err");
    toast("أُضيف للكورس ✓ — تصله رسالة التأكيد"); await api("/api/ops/calls", "POST", { call_id: id }).catch(() => null); reload();
  };
  const wave = async () => {
    const { data, error } = await sb().rpc("send_call_wave", { p_call: id });
    if (error) return toast(error.message, "err");
    await api("/api/ops/calls", "POST", { call_id: id }).catch(() => null);
    toast(data ? `أُرسلت ${data} دعوة ✓` : "لا يوجد مرشحون آخرون", data ? "ok" : "warn"); reload();
  };
  const close = async () => { const { error } = await sb().rpc("close_call", { p_call: id }); if (error) return toast(error.message, "err"); reload(); };
  const selected = inv.data.filter((v) => v.status === "selected").length;
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "المدربون", href: "/ops/instructors" }, { label: "النداءات", href: "/ops/calls" }, { label: x.courses?.name ?? "" }]} />
      <PageHeader title={`نداء: ${x.courses?.name ?? ""}`} subtitle={`${ROLE[x.role]} · مطلوب ${x.needed} · يبدأ ${fmtD(x.courses?.start_date)}${x.competency ? ` · كفاءة: ${x.competency}` : ""}`}
        actions={<div className="flex flex-wrap gap-2">
          <Link href={`/ops/course?id=${x.course_id}&tab=instructors`} className="btn-ghost btn-sm">صفحة الكورس</Link>
          {manage && x.status === "open" && <button className="btn-ghost btn-sm" onClick={wave}><Send className="h-4 w-4" /> الدفعة التالية الآن</button>}
          {manage && x.status === "open" && <Confirm label="إغلاق النداء" message="يُغلق النداء ويُشكر من لم يُختر." onConfirm={close} className="btn-ghost btn-sm text-danger"><X className="h-4 w-4" /> إغلاق</Confirm>}
        </div>} />
      <div className="flex flex-wrap gap-2 text-sm">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${CALL[x.status].cls}`}>{CALL[x.status].label}</span>
        <span>اختير <b>{selected}</b> من {x.needed}</span><span className="text-muted">· الدفعة {x.wave}{x.last_wave_at ? ` (${fmtDT(x.last_wave_at)})` : ""}</span>
        {x.note && <span className="text-muted">· {x.note}</span>}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[620px] text-sm">
          <thead className="bg-sand-light text-xs text-muted"><tr><th className="p-2 text-start">المتعاون</th><th className="p-2">الدفعة</th><th className="p-2">أُرسلت</th><th className="p-2">الرد</th><th className="p-2 text-start">ملاحظة</th><th className="p-2" /></tr></thead>
          <tbody>
            {inv.data.map((v) => (
              <tr key={v.id} className="border-t border-sand">
                <td className="p-2"><Link href={`/ops/instructor?id=${v.instructor_id}`} className="font-semibold text-navy hover:underline">{v.instructors?.full_name}</Link>
                  {!v.instructors?.first_aid_expiry && <span className="ms-2 text-[11px] font-bold text-warn">شهادة غير مسجلة</span>}</td>
                <td className="p-2 text-center">{v.wave}</td>
                <td className="p-2 text-center text-xs">{v.sent_at ? fmtDT(v.sent_at) : "في الطابور"}</td>
                <td className={`p-2 text-center text-xs ${INV[v.status].cls}`}>{INV[v.status].label}</td>
                <td className="p-2 text-xs">{v.note}</td>
                <td className="p-2 text-end">{manage && v.status === "available" && x.status === "open" && <button className="btn-primary btn-sm" onClick={() => void pick(v.id)}>اختيار</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {x.status === "open" && (
        <section className="card p-4">
          <h3 className="mb-2 text-sm font-bold">التالي في الدور <span className="text-xs font-normal text-muted">(الدفعة القادمة تذهب لهؤلاء بالترتيب)</span></h3>
          {!next.data ? <Spinner /> : !next.data.length ? <p className="text-sm text-muted">لا يوجد متعاونون آخرون مناسبون.</p> : (
            <ul className="divide-y divide-sand text-sm">
              {next.data.slice(0, 8).map((n) => (
                <li key={n.instructor_id} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="font-semibold">{n.full_name}</span>
                  {n.is_new && <span className="rounded-full bg-navy/10 px-2 text-[11px] font-bold text-navy">جديد</span>}
                  <span className="ms-auto text-xs text-muted">التقييم {n.score ?? "—"} · كورسات آخر 90 يومًا {n.recent}</span>
                </li>
              ))}
            </ul>
          )}
          {manage && <Link href={`/ops/course?id=${x.course_id}&tab=instructors`} className="mt-2 inline-block text-xs font-semibold text-navy underline">أو كلّف مدربًا مباشرة من صفحة الكورس</Link>}
        </section>
      )}
    </div>
  );
}
