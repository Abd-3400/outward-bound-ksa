"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { likeQ, range, useLoad, useOps } from "@/lib/ops/data";
import type { Client } from "@/lib/ops/types";
import { SIMPLE_STATUS } from "@/lib/ops/labels";
import { Badge, Field, Modal, PageHeader, useToast } from "@/components/ui";
import { Confirm, Crumbs, Empty, Pager, SearchBox } from "@/components/ops/ui";
import { Spinner } from "@/components/brand";

export default function ClientsPage() {
  const ops = useOps();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<Partial<Client> | null>(null);
  const list = useLoad<(Client & { projects: { count: number }[] })[]>(() => {
    let x = sb().from("clients").select("*, projects(count)", { count: "exact" }).is("deleted_at", null).order("name").range(...range(page));
    if (q.trim()) x = x.or(`name.ilike.${likeQ(q)},client_code.ilike.${likeQ(q)},contact_person.ilike.${likeQ(q)}`);
    return x;
  }, [q, page]);
  if (!ops.can("clients.view")) return <Empty title="لا تملك صلاحية عرض العملاء" />;
  const save = async () => {
    if (!edit?.name?.trim()) return toast("اسم العميل مطلوب", "warn");
    const v = { name: edit.name.trim(), contact_person: edit.contact_person || null, email: edit.email?.trim() || null, phone: edit.phone || null, address: edit.address || null, notes: edit.notes || null, status: edit.status ?? "active" };
    const { error } = edit.id ? await sb().from("clients").update(v).eq("id", edit.id) : await sb().from("clients").insert(v);
    if (error) return toast(error.message.includes("clients_name_uq") ? "يوجد عميل بهذا الاسم" : error.message, "err");
    setEdit(null); toast("تم الحفظ ✓"); void list.reload();
  };
  const remove = async (c: Client & { projects: { count: number }[] }) => {
    if (c.projects?.[0]?.count) return toast("لا يمكن حذف عميل مرتبط بمشاريع؛ اجعله غير نشط", "warn");
    const { error } = await sb().from("clients").update({ deleted_at: new Date().toISOString() }).eq("id", c.id);
    if (error) return toast(error.message, "err");
    void list.reload();
  };
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "العملاء" }]} />
      <PageHeader title="العملاء" subtitle="الجهات التي ننفذ لها المشاريع"
        actions={ops.can("clients.create") && <button className="btn-primary btn-sm" onClick={() => setEdit({ status: "active" })}><Plus className="h-4 w-4" /> عميل</button>} />
      <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="بحث بالاسم أو الكود أو جهة الاتصال" />
      {list.loading && !list.data ? <Spinner /> : !list.data?.length ? (
        <Empty title={q ? "لا نتائج" : "لا يوجد عملاء بعد"} hint="أضف أول عميل لتبدأ بتسجيل مشاريعه." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-3 text-start">الكود</th><th className="p-3 text-start">العميل</th><th className="p-3 text-start">جهة الاتصال</th><th className="p-3">المشاريع</th><th className="p-3">الحالة</th><th className="p-3" /></tr></thead>
            <tbody className="divide-y divide-sand">
              {list.data.map((c) => (
                <tr key={c.id}>
                  <td className="p-3 font-mono text-xs" dir="ltr">{c.client_code}</td>
                  <td className="p-3 font-semibold">{c.name}</td>
                  <td className="p-3 text-xs">{c.contact_person ?? "—"}<div className="text-muted" dir="ltr">{[c.email, c.phone].filter(Boolean).join(" · ")}</div></td>
                  <td className="p-3 text-center"><Link className="text-navy underline" href={`/ops/projects?client=${c.id}`}>{c.projects?.[0]?.count ?? 0}</Link></td>
                  <td className="p-3 text-center"><Badge tone={c.status === "active" ? "forest" : "muted"}>{SIMPLE_STATUS[c.status]}</Badge></td>
                  <td className="p-3">
                    <div className="flex justify-end gap-1">
                      {ops.can("clients.edit") && <button className="btn-ghost btn-sm" onClick={() => setEdit(c)}>تعديل</button>}
                      {ops.can("clients.delete") && <Confirm label="حذف" message={`حذف العميل «${c.name}»؟`} onConfirm={() => remove(c)} />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} count={list.count} onPage={setPage} />
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "تعديل عميل" : "عميل جديد"} footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="grid gap-3">
            <Field label="اسم الجهة"><input className="input" value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="جهة الاتصال (المسمى أو الاسم)"><input className="input" value={edit.contact_person ?? ""} onChange={(e) => setEdit({ ...edit, contact_person: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="البريد"><input className="input" dir="ltr" type="email" value={edit.email ?? ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
              <Field label="الجوال"><input className="input" dir="ltr" value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            </div>
            <Field label="العنوان"><input className="input" value={edit.address ?? ""} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>
            <Field label="ملاحظات"><textarea className="input" value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
            <Field label="الحالة"><select className="input" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Client["status"] })}><option value="active">نشط</option><option value="inactive">غير نشط</option></select></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
