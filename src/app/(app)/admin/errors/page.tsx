"use client";
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { sb } from "@/lib/supabase";
import { RoleGate } from "@/components/AppShell";
import { PageHeader, useToast } from "@/components/ui";
import { Spinner, EmptyState } from "@/components/brand";

type Err = { id: number; message: string; stack: string | null; path: string | null; user_agent: string | null; created_at: string; profiles: { full_name: string } | null };

export default function ErrorsPage() {
  return <RoleGate roles={["admin"]}><Errors /></RoleGate>;
}

function Errors() {
  const toast = useToast();
  const [rows, setRows] = useState<Err[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const load = async () => {
    const { data, error } = await sb().from("client_errors").select("*, profiles(full_name)").order("created_at", { ascending: false }).limit(300);
    if (error) toast(error.message, "err");
    setRows((data ?? []) as Err[]);
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const clear = async () => {
    if (!confirm("حذف كل الأخطاء المسجلة؟")) return;
    const { error } = await sb().from("client_errors").delete().gt("id", 0);
    if (error) return toast(error.message, "err");
    toast("تم الحذف"); void load();
  };
  // group identical messages so repeated errors show once with a count
  const groups = new Map<string, Err[]>();
  for (const r of rows ?? []) groups.set(r.message, [...(groups.get(r.message) ?? []), r]);
  return (
    <div className="space-y-4">
      <PageHeader title="أخطاء النظام" subtitle="أخطاء ظهرت عند المستخدمين في المتصفح تُسجَّل تلقائيًا — تُحذف بعد 90 يومًا"
        actions={rows && rows.length > 0 && <button className="btn-ghost btn-sm text-danger" onClick={clear}><Trash2 className="h-4 w-4" /> حذف الكل</button>} />
      {!rows ? <Spinner /> : rows.length === 0 ? <EmptyState title="لا توجد أخطاء مسجلة 👌" /> : (
        <div className="space-y-2">
          {[...groups.entries()].map(([msg, list]) => (
            <div key={list[0].id} className="card p-3">
              <button className="flex w-full items-start gap-3 text-start" onClick={() => setOpen(open === list[0].id ? null : list[0].id)}>
                <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-bold text-danger">{list.length}×</span>
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold" dir="auto">{msg}</span>
                  <span className="text-xs text-muted">آخر مرة {new Date(list[0].created_at).toLocaleString("ar-SA-u-nu-latn")} · {list[0].path} · {list[0].profiles?.full_name ?? "—"}</span>
                </span>
              </button>
              {open === list[0].id && (
                <div className="mt-2 space-y-2 border-t border-sand pt-2 text-xs">
                  <div>المستخدمون: {[...new Set(list.map((x) => x.profiles?.full_name ?? "—"))].join("، ")}</div>
                  <div>الصفحات: {[...new Set(list.map((x) => x.path))].join("، ")}</div>
                  {list[0].stack && <pre className="max-h-64 overflow-auto rounded-xl bg-sand-light p-2 text-[11px]" dir="ltr">{list[0].stack}</pre>}
                  <div className="text-muted" dir="ltr">{list[0].user_agent}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
