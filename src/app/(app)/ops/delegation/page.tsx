"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useLoad, useOps } from "@/lib/ops/data";
import { todayRiyadh } from "@/lib/ops/labels";
import { Badge, Field, Modal, PageHeader, useToast } from "@/components/ui";
import { Empty, Pick, fmtD } from "@/components/ops/ui";
import { Spinner } from "@/components/brand";

type Deleg = {
  id: string; delegator_id: string; delegate_id: string; starts_on: string; ends_on: string; reason: string;
  revoked: boolean; created_at: string; delegator_name: string; delegate_name: string; is_active: boolean;
};

export default function DelegationPage() {
  const ops = useOps();
  const { profile } = useAuth();
  const toast = useToast();
  const list = useLoad<Deleg[]>(() => sb().from("approval_delegations_v").select("*").order("created_at", { ascending: false }).limit(200), []);
  const [open, setOpen] = useState(false);
  const today = todayRiyadh();
  const [f, setF] = useState({ delegator_id: "", delegate_id: "", starts_on: today, ends_on: today, reason: "" });
  const manage = ops.can("users.manage");
  const approvals = [...ops.perms].filter((p) => p.endsWith(".approve") || p.endsWith(".decide"));

  if (!profile) return null;
  const people = ops.people.filter((p) => p.active && (p.role === "admin" || p.ops_role_id) && p.id !== (f.delegator_id || profile.id))
    .map((p) => ({ id: p.id, label: p.full_name }));

  const save = async () => {
    if (!f.delegate_id || f.reason.trim().length < 3) return toast("اختر المفوَّض إليه واكتب السبب", "warn");
    const row = { delegate_id: f.delegate_id, starts_on: f.starts_on, ends_on: f.ends_on, reason: f.reason.trim(), ...(manage && f.delegator_id ? { delegator_id: f.delegator_id } : {}) };
    const { error } = await sb().from("approval_delegations").insert(row);
    if (error) return toast(error.message, "err");
    toast("تم التفويض وأُبلغ المفوَّض إليه ✓");
    setOpen(false); setF({ delegator_id: "", delegate_id: "", starts_on: today, ends_on: today, reason: "" });
    void list.reload();
  };
  const revoke = async (d: Deleg) => {
    const { error } = await sb().from("approval_delegations").update({ revoked: true }).eq("id", d.id);
    if (error) return toast(error.message, "err");
    toast("أُلغي التفويض"); void list.reload();
  };

  const rows = list.data ?? [];
  return (
    <div className="space-y-4">
      <PageHeader title="تفويض الاعتماد" subtitle="عند الإجازة أو السفر: فوّض صلاحيات الاعتماد والقرار لزميل لفترة محددة حتى لا يتوقف العمل"
        actions={<button className="btn-primary btn-sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> تفويض جديد</button>} />

      <div className="card p-4 text-sm leading-7 text-muted">
        <ul className="list-disc ps-5">
          <li>يُفوَّض فقط ما تملكه من صلاحيات <b>الاعتماد والقرار</b> (مثل اعتماد المصروفات والمهام وقرار الانطلاق)، وليس كل صلاحياتك.</li>
          <li>يبدأ التفويض وينتهي تلقائيًا في التاريخين المحددين (90 يومًا كحد أقصى)، ويمكنك إلغاؤه في أي وقت.</li>
          <li>تبقى قاعدة «لا يعتمد أحد طلبه» سارية على المفوَّض إليه، وكل اعتماد يُسجّل باسمه في سجل العمليات.</li>
        </ul>
        {!manage && approvals.length === 0 && <p className="mt-2 font-semibold text-warn">ليس لديك صلاحيات اعتماد لتفويضها حاليًا.</p>}
      </div>

      {list.loading && !list.data ? <Spinner /> : rows.length === 0 ? <Empty title="لا توجد تفويضات" hint="التفويضات التي تنشئها أو تُفوَّض بها تظهر هنا" /> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-sand-light text-xs text-muted">
              <tr><th className="p-2 text-start">من</th><th className="p-2 text-start">إلى</th><th className="p-2 text-start">الفترة</th><th className="p-2 text-start">السبب</th><th className="p-2 text-start">الحالة</th><th className="p-2" /></tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id} className="border-t border-sand">
                  <td className="p-2">{d.delegator_name}</td>
                  <td className="p-2">{d.delegate_name}</td>
                  <td className="p-2 whitespace-nowrap">{fmtD(d.starts_on)} ← {fmtD(d.ends_on)}</td>
                  <td className="p-2">{d.reason}</td>
                  <td className="p-2">{d.revoked ? <Badge tone="muted">ملغى</Badge> : d.is_active ? <Badge tone="forest">ساري</Badge> : d.ends_on < today ? <Badge tone="muted">منتهي</Badge> : <Badge tone="desert">قادم</Badge>}</td>
                  <td className="p-2 text-end">{!d.revoked && d.ends_on >= today && (d.delegator_id === profile.id || manage) && <button className="btn-ghost btn-sm text-danger" onClick={() => revoke(d)}>إلغاء</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="تفويض جديد" footer={<button className="btn-primary" onClick={save}>تفويض</button>}>
        <div className="grid gap-3">
          {manage && (
            <Field label="المفوِّض" hint="اتركه فارغًا لتفويض صلاحياتك أنت">
              <Pick value={f.delegator_id} onChange={(v) => setF({ ...f, delegator_id: v ?? "" })} empty="أنا" options={ops.people.filter((p) => p.active && (p.role === "admin" || p.ops_role_id)).map((p) => ({ id: p.id, label: p.full_name }))} />
            </Field>
          )}
          <Field label="المفوَّض إليه *"><Pick value={f.delegate_id} onChange={(v) => setF({ ...f, delegate_id: v ?? "" })} empty="اختر…" options={people} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="من *"><input type="date" className="input" value={f.starts_on} min={today} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></Field>
            <Field label="إلى *"><input type="date" className="input" value={f.ends_on} min={f.starts_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></Field>
          </div>
          <Field label="السبب *"><input className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="مثال: إجازة سنوية" /></Field>
        </div>
      </Modal>
    </div>
  );
}
