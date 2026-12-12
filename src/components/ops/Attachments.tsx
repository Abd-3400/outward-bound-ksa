"use client";
import { useRef, useState } from "react";
import { Paperclip, Trash2, Download } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/components/ui";
import { fmtDT } from "./ui";

export const ALLOWED: Record<string, string> = {
  "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WEBP", "text/csv": "CSV", "text/plain": "TXT",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX", "application/vnd.ms-excel": "XLS",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX", "application/msword": "DOC",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
};
export const MAX_BYTES = 10 * 1024 * 1024;
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
type Att = { id: string; file_name: string; mime_type: string; size_bytes: number; storage_path: string; uploaded_by: string; created_at: string };

/** Files attached to any operations record. Stored in a private bucket; the database checks type, size and who may see the record. */
export function Attachments({ entity, id, canUpload = true }: { entity: string; id: string; canUpload?: boolean }) {
  const ops = useOps();
  const toast = useToast();
  const me = useAuth().profile;
  const inp = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const list = useLoad<Att[]>(() => sb().from("attachments").select("*").eq("entity_type", entity).eq("entity_id", id).order("created_at", { ascending: false }) as never, [entity, id]);
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    for (const f of Array.from(files)) {
      if (!ALLOWED[f.type]) { toast(`${f.name}: نوع الملف غير مسموح`, "warn"); continue; }
      if (f.size > MAX_BYTES) { toast(`${f.name}: الحجم يتجاوز 10 ميجابايت`, "warn"); continue; }
      const safe = f.name.replace(/[^\w.\-؀-ۿ]+/g, "_").slice(-80);
      const path = `${entity}/${id}/${crypto.randomUUID()}-${safe}`;
      const up = await sb().storage.from("ops-attachments").upload(path, f, { contentType: f.type, upsert: false });
      if (up.error) { toast(`${f.name}: ${up.error.message}`, "err"); continue; }
      const { error } = await sb().from("attachments").insert({ entity_type: entity, entity_id: id, file_name: f.name.slice(0, 200), mime_type: f.type, size_bytes: f.size, storage_path: path, uploaded_by: me?.id }).select("id").single();
      if (error) { await sb().storage.from("ops-attachments").remove([path]); toast(`${f.name}: ${error.message}`, "err"); continue; }
      toast(`رُفع ${f.name} ✓`);
    }
    setBusy(false); if (inp.current) inp.current.value = ""; void list.reload();
  };
  const open = async (a: Att) => {
    const { data, error } = await sb().storage.from("ops-attachments").createSignedUrl(a.storage_path, 120, { download: a.file_name });
    if (error || !data) return toast(error?.message ?? "تعذّر فتح الملف", "err");
    window.open(data.signedUrl, "_blank", "noopener");
  };
  const remove = async (a: Att) => {
    if (!confirm(`حذف ${a.file_name}؟`)) return;
    const { data, error } = await sb().from("attachments").delete().eq("id", a.id).select("id");
    if (error || !data?.length) return toast(error?.message ?? "ليست لديك صلاحية", "err");
    await sb().storage.from("ops-attachments").remove([a.storage_path]);
    toast("حُذف المرفق"); void list.reload();
  };
  return (
    <div className="card space-y-2 p-4">
      <div className="flex items-center gap-2">
        <h3 className="flex items-center gap-1 text-sm font-bold"><Paperclip className="h-4 w-4" /> المرفقات</h3>
        {canUpload && <>
          <input ref={inp} type="file" multiple className="hidden" aria-label="رفع مرفق" accept={Object.keys(ALLOWED).join(",")} onChange={(e) => upload(e.target.files)} />
          <button className="btn-ghost btn-sm ms-auto" disabled={busy} onClick={() => inp.current?.click()}>{busy ? "جارٍ الرفع…" : "إرفاق ملف"}</button>
        </>}
      </div>
      <p className="text-xs text-muted">PDF، صور، Excel، Word، PowerPoint، CSV — حتى 10 ميجابايت للملف.</p>
      {!list.data?.length ? <p className="text-sm text-muted">لا توجد مرفقات.</p> : (
        <ul className="divide-y divide-sand text-sm">{list.data.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
            <button className="flex items-center gap-1 font-semibold text-navy hover:underline" onClick={() => open(a)}><Download className="h-3.5 w-3.5" />{a.file_name}</button>
            <span className="text-xs text-muted">{ALLOWED[a.mime_type] ?? ""} · {kb(a.size_bytes)} · {ops.person(a.uploaded_by)} · {fmtDT(a.created_at)}</span>
            {(a.uploaded_by === me?.id || me?.role === "admin") && <button aria-label="حذف" className="ms-auto text-danger" onClick={() => remove(a)}><Trash2 className="h-4 w-4" /></button>}
          </li>
        ))}</ul>
      )}
    </div>
  );
}
