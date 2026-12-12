"use client";
import { useState } from "react";
import { KeyRound, Plus, UserCog } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { useCached, useOnline } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { write } from "@/lib/offline";
import { api } from "@/lib/api";
import type { Profile, Role } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/constants";
import { Badge, Field, Modal, PageHeader, savedMsg, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";

export default function UsersPage() {
  return <RoleGate roles={["admin"]}><Users /></RoleGate>;
}

function Users() {
  const toast = useToast();
  const online = useOnline();
  const users = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*").order("role").order("full_name"), { table: "profiles", pk: ["id"] });
  const [create, setCreate] = useState<{ full_name: string; email: string; phone: string; role: Role; password: string } | null>(null);
  const [edit, setEdit] = useState<Profile | null>(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  if (!users.data) return <Spinner />;

  const doCreate = async () => {
    if (!create) return;
    setBusy(true);
    try {
      await api("/api/admin/users", "POST", create);
      toast("تم إنشاء المستخدم ✓");
      setCreate(null);
      void users.reload();
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  };
  const doSave = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      const r = await write({ kind: "update", table: "profiles", match: { id: edit.id }, values: { full_name: edit.full_name, phone: edit.phone, role: edit.role, active: edit.active } });
      if (pw) await api("/api/admin/users", "PATCH", { id: edit.id, password: pw });
      toast(savedMsg(r));
      setEdit(null);
      setPw("");
      void users.reload();
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="حسابات المستخدمين" subtitle="إنشاء الحسابات وكلمات المرور والدور الميداني — الدور التشغيلي والقسم من «الأقسام والأدوار والصلاحيات»" back="/"
        actions={<button className="btn-primary btn-sm" disabled={!online} onClick={() => setCreate({ full_name: "", email: "", phone: "", role: "trainer", password: "" })}><Plus className="h-4 w-4" /> مستخدم</button>} />
      <div className="grid gap-2 md:grid-cols-2">
        {users.data.map((u) => (
          <button key={u.id} onClick={() => setEdit(u)} className="card flex items-center gap-3 p-4 text-start">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-navy/10 font-bold text-navy">{u.full_name.charAt(0)}</span>
            <div className="flex-1">
              <div className={`font-semibold ${u.active ? "" : "text-muted line-through"}`}>{u.full_name}</div>
              <div className="text-xs text-muted" dir="ltr">{u.email}</div>
            </div>
            <Badge tone={u.role === "admin" ? "navy" : u.role === "warehouse" ? "desert" : u.role === "trainer" ? "forest" : u.role === "coordinator" ? "warn" : "muted"}>{ROLE_LABELS[u.role]}</Badge>
          </button>
        ))}
      </div>

      <Modal open={!!create} onClose={() => setCreate(null)} title="مستخدم جديد"
        footer={<><button className="btn-primary flex-1" onClick={doCreate} disabled={busy}>إنشاء</button><button className="btn-ghost" onClick={() => setCreate(null)}>إلغاء</button></>}>
        {create && (
          <div className="space-y-3">
            <Field label="الاسم الكامل"><input className="input" value={create.full_name} onChange={(e) => setCreate({ ...create, full_name: e.target.value })} /></Field>
            <Field label="البريد الإلكتروني (اسم الدخول)"><input className="input" dir="ltr" type="email" value={create.email} onChange={(e) => setCreate({ ...create, email: e.target.value })} /></Field>
            <Field label="الجوال"><input className="input" dir="ltr" value={create.phone} onChange={(e) => setCreate({ ...create, phone: e.target.value })} /></Field>
            <Field label="الدور"><RoleSelect value={create.role} onChange={(role) => setCreate({ ...create, role })} /></Field>
            <Field label="كلمة مرور مؤقتة" hint="8 أحرف على الأقل"><input className="input" dir="ltr" value={create.password} onChange={(e) => setCreate({ ...create, password: e.target.value })} /></Field>
          </div>
        )}
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="تعديل مستخدم"
        footer={<><button className="btn-primary flex-1" onClick={doSave} disabled={busy}><UserCog className="h-5 w-5" /> حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="space-y-3">
            <Field label="الاسم الكامل"><input className="input" value={edit.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></Field>
            <Field label="الجوال"><input className="input" dir="ltr" value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label="الدور"><RoleSelect value={edit.role} onChange={(role) => setEdit({ ...edit, role })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> حساب فعّال</label>
            <Field label="كلمة مرور جديدة (اختياري)"><div className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-muted" /><input className="input" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} disabled={!online} /></div></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

function RoleSelect({ value, onChange }: { value: Role; onChange: (r: Role) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
        <button key={r} type="button" onClick={() => onChange(r)} className={`btn btn-sm ${value === r ? "bg-navy text-white" : "bg-sand-light"}`}>{ROLE_LABELS[r]}</button>
      ))}
    </div>
  );
}
