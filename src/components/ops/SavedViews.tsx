"use client";
import { useState } from "react";
import { Bookmark, Trash2 } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { Field, Modal, useToast } from "@/components/ui";

type View = { id: string; name: string; filters: Record<string, unknown>; is_shared: boolean; user_id: string };

/** Personal (or shared) named filter sets for a list page. */
export function SavedViews<T extends object>({ page, value, onApply }: { page: string; value: T; onApply: (v: T) => void }) {
  const toast = useToast();
  const me = useAuth().profile?.id;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const views = useLoad<View[]>(() => sb().from("saved_views").select("*").eq("page", page).order("name") as never, [page]);
  const save = async () => {
    if (!name.trim()) return toast("اكتب اسمًا للعرض", "warn");
    const { error } = await sb().from("saved_views").upsert({ user_id: me, page, name: name.trim(), filters: value, is_shared: shared }, { onConflict: "user_id,page,name" }).select("id");
    if (error) return toast(error.message, "err");
    toast("حُفظ العرض ✓"); setOpen(false); setName(""); void views.reload();
  };
  const del = async (v: View) => {
    await sb().from("saved_views").delete().eq("id", v.id);
    void views.reload();
  };
  return (
    <>
      <select aria-label="العروض المحفوظة" className="input w-auto" value="" onChange={(e) => { const v = views.data?.find((x) => x.id === e.target.value); if (v) onApply({ ...value, ...(v.filters as T) }); }}>
        <option value="">العروض المحفوظة{views.data?.length ? ` (${views.data.length})` : ""}</option>
        {views.data?.map((v) => <option key={v.id} value={v.id}>{v.name}{v.is_shared ? " · مشترك" : ""}</option>)}
      </select>
      <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(true)} title="حفظ عوامل التصفية الحالية"><Bookmark className="h-4 w-4" /> حفظ العرض</button>
      <Modal open={open} onClose={() => setOpen(false)} title="حفظ العرض الحالي"
        footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setOpen(false)}>إلغاء</button></>}>
        <div className="grid gap-3">
          <Field label="اسم العرض"><input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> مشاركة مع فريق التشغيل</label>
          {!!views.data?.filter((v) => v.user_id === me).length && (
            <ul className="divide-y divide-sand text-sm">{views.data.filter((v) => v.user_id === me).map((v) => (
              <li key={v.id} className="flex items-center gap-2 py-1.5">{v.name}{v.is_shared && <span className="text-xs text-muted">مشترك</span>}
                <button aria-label={`حذف ${v.name}`} className="ms-auto text-danger" onClick={() => del(v)}><Trash2 className="h-4 w-4" /></button></li>
            ))}</ul>
          )}
        </div>
      </Modal>
    </>
  );
}
