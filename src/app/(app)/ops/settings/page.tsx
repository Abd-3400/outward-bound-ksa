"use client";
import { useEffect, useMemo, useState } from "react";
import { Plus, Save } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import type { Department, JobTitle, Organization, OpsProfile, OpsRole, Permission } from "@/lib/ops/types";
import { Badge, Field, Modal, PageHeader, useToast } from "@/components/ui";
import { Crumbs, Empty, Pick, SearchBox, Tabs, fmtDT } from "@/components/ops/ui";
import { Spinner } from "@/components/brand";

type Tab = "org" | "departments" | "roles" | "users" | "notifications";

export default function SettingsPage() {
  const ops = useOps();
  const tabs = ([
    { key: "users", label: "المستخدمون", perm: "users.manage" },
    { key: "departments", label: "الأقسام والمسميات", perm: "departments.manage" },
    { key: "roles", label: "الأدوار والصلاحيات", perm: "roles.manage" },
    { key: "org", label: "المؤسسة", perm: "settings.manage" },
    { key: "notifications", label: "قواعد التنبيهات", perm: "settings.manage" },
  ] as const).filter((t) => ops.can(t.perm));
  const [tab, setTab] = useState<Tab>(tabs[0]?.key ?? "users");
  if (!tabs.length) return <Empty title="لا تملك صلاحية الإعدادات" />;
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "الإعدادات والصلاحيات" }]} />
      <PageHeader title="الأقسام والأدوار والصلاحيات" subtitle="الأقسام والمسميات والأدوار وربط المستخدمين" />
      <Tabs tabs={tabs.map((t) => ({ key: t.key, label: t.label }))} value={tab} onChange={setTab} />
      {tab === "org" && <OrgTab />}
      {tab === "departments" && <DepartmentsTab />}
      {tab === "roles" && <RolesTab />}
      {tab === "users" && <UsersTab />}
      {tab === "notifications" && <NotificationRules />}
    </div>
  );
}

// ------------------------------------------------------------------ organization
function OrgTab() {
  const toast = useToast();
  const org = useLoad<Organization>(() => sb().from("organizations").select("*").limit(1).single(), []);
  const [f, setF] = useState<Partial<Organization> | null>(null);
  useEffect(() => { if (org.data) setF(org.data); }, [org.data]);
  if (!f) return <Spinner />;
  const rules = ((f.settings_json ?? {}) as { go_rules?: { min_readiness?: number; allow_safety_override?: boolean } }).go_rules ?? {};
  const setRules = (patch: Record<string, unknown>) => setF({ ...f, settings_json: { ...(f.settings_json ?? {}), go_rules: { ...rules, ...patch } } });
  const fin = ((f.settings_json ?? {}) as { finance_rules?: { alert_pct?: number; separation_of_duties?: boolean } }).finance_rules ?? {};
  const setFin = (patch: Record<string, unknown>) => setF({ ...f, settings_json: { ...(f.settings_json ?? {}), finance_rules: { ...fin, ...patch } } });
  const save = async () => {
    const { error } = await sb().from("organizations").update({ name: f.name, legal_name: f.legal_name, logo_url: f.logo_url, timezone: f.timezone, default_currency: f.default_currency, default_locale: f.default_locale, settings_json: f.settings_json }).eq("id", f.id!);
    toast(error ? error.message : "تم الحفظ ✓", error ? "err" : undefined);
  };
  return (
    <div className="card grid max-w-2xl gap-3 p-4">
      <Field label="الاسم"><input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="الاسم القانوني"><input className="input" value={f.legal_name ?? ""} onChange={(e) => setF({ ...f, legal_name: e.target.value })} /></Field>
      <Field label="رابط الشعار"><input className="input" dir="ltr" value={f.logo_url ?? ""} onChange={(e) => setF({ ...f, logo_url: e.target.value })} /></Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="المنطقة الزمنية"><input className="input" dir="ltr" value={f.timezone ?? ""} onChange={(e) => setF({ ...f, timezone: e.target.value })} /></Field>
        <Field label="العملة"><input className="input" dir="ltr" maxLength={3} value={f.default_currency ?? ""} onChange={(e) => setF({ ...f, default_currency: e.target.value.toUpperCase() })} /></Field>
        <Field label="اللغة"><select className="input" value={f.default_locale} onChange={(e) => setF({ ...f, default_locale: e.target.value })}><option value="ar">العربية</option><option value="en">English</option></select></Field>
      </div>
      <div className="rounded-2xl border border-sand p-3">
        <h3 className="mb-2 text-sm font-bold">شروط قرار GO</h3>
        <p className="mb-2 text-xs text-muted">GO يُرفض دائمًا عند وجود عنصر سلامة حرج غير مكتمل. يمكنك إضافة حد أدنى لنسبة الجاهزية.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الحد الأدنى لنسبة الجاهزية %"><input type="number" min={0} max={100} className="input" value={Number(rules.min_readiness ?? 0)} onChange={(e) => setRules({ min_readiness: Math.max(0, Math.min(100, Number(e.target.value))) })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!rules.allow_safety_override} onChange={(e) => setRules({ allow_safety_override: e.target.checked })} /> السماح باستثناء موثق (لمن يملك صلاحية الاستثناء فقط)</label>
        </div>
      </div>
      <div className="rounded-2xl border border-sand p-3">
        <h3 className="mb-2 text-sm font-bold">القواعد المالية</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="تنبيه الميزانية عند استخدام %" hint="الالتزامات + الفعلي مقارنة بالمعتمد"><input type="number" min={1} max={100} className="input" value={Number(fin.alert_pct ?? 90)} onChange={(e) => setFin({ alert_pct: Math.max(1, Math.min(100, Number(e.target.value))) })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fin.separation_of_duties !== false} onChange={(e) => setFin({ separation_of_duties: e.target.checked })} /> فصل المهام: لا يعتمد المستخدم ميزانية أو مصروفًا قدّمه بنفسه</label>
        </div>
      </div>
      <button className="btn-primary" onClick={save}><Save className="h-4 w-4" /> حفظ</button>
    </div>
  );
}

// ------------------------------------------------------------------ departments & job titles
function DepartmentsTab() {
  const ops = useOps();
  const toast = useToast();
  const [dEdit, setDEdit] = useState<Partial<Department> | null>(null);
  const [tEdit, setTEdit] = useState<Partial<JobTitle> | null>(null);
  const saveDept = async () => {
    const kind = dEdit!.kind ?? "section";
    const v = { code: dEdit!.code?.toUpperCase().trim(), name_ar: dEdit!.name_ar?.trim(), name_en: dEdit!.name_en?.trim(), manager_role_id: dEdit!.manager_role_id || null, is_active: dEdit!.is_active ?? true, sort_order: dEdit!.sort_order ?? ops.departments.length + 1,
      kind, parent_id: kind === "section" ? dEdit!.parent_id || null : null };
    if (!v.code || !v.name_ar || !v.name_en) return toast("أكمل الرمز والاسمين", "warn");
    if (kind === "section" && !v.parent_id) return toast("اختر الإدارة التي يتبعها القسم", "warn");
    const { error } = dEdit!.id ? await sb().from("departments").update(v).eq("id", dEdit!.id) : await sb().from("departments").insert(v);
    if (error) return toast(error.message, "err");
    setDEdit(null); toast("تم الحفظ ✓"); void ops.reload();
  };
  const saveTitle = async () => {
    const v = { department_id: tEdit!.department_id, name_ar: tEdit!.name_ar?.trim(), name_en: tEdit!.name_en?.trim(), description: tEdit!.description || null, is_manager: !!tEdit!.is_manager, is_active: tEdit!.is_active ?? true };
    if (!v.department_id || !v.name_ar || !v.name_en) return toast("أكمل القسم والاسمين", "warn");
    const { error } = tEdit!.id ? await sb().from("job_titles").update(v).eq("id", tEdit!.id) : await sb().from("job_titles").insert(v);
    if (error) return toast(error.message, "err");
    setTEdit(null); toast("تم الحفظ ✓"); void ops.reload();
  };
  const [showOff, setShowOff] = useState(false);
  const visible = ops.departments.filter((d) => showOff || d.is_active);
  const office = visible.filter((d) => d.kind === "office");
  const dirs = visible.filter((d) => d.kind === "directorate");
  const placed = new Set([...office, ...dirs].map((d) => d.id).concat(visible.filter((d) => d.kind === "section" && dirs.some((x) => x.id === d.parent_id)).map((d) => d.id)));
  const orphans = visible.filter((d) => !placed.has(d.id));
  const KIND = { office: "مكتب", directorate: "إدارة", section: "قسم" } as const;
  const unit = (d: Department, head: boolean) => {
    const titles = ops.titles.filter((t) => t.department_id === d.id && (showOff || t.is_active));
    return (
      <div key={d.id} className={`${head ? "" : "card p-4"} ${d.is_active ? "" : "opacity-60"}`}>
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <div className={`font-bold text-navy ${head ? "text-lg" : ""}`}><Badge tone={d.kind === "section" ? "muted" : "navy"}>{KIND[d.kind] ?? d.kind}</Badge> {d.name_ar} <span className="text-xs font-normal text-muted" dir="ltr">· {d.code}</span></div>
            <div className="text-xs text-muted">المسؤول: {ops.title(d.manager_role_id)} · الأعضاء: {ops.people.filter((p) => p.department_id === d.id).length}{d.is_active ? "" : " · موقوف"}</div>
          </div>
          <button className="btn-ghost btn-sm" onClick={() => setDEdit(d)}>تعديل</button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {titles.map((t) => <button key={t.id} onClick={() => setTEdit(t)} className={`rounded-full border px-2.5 py-1 text-xs ${t.is_active ? "border-sand" : "border-dashed text-muted"}`}>{t.name_ar}{t.is_manager ? " ★" : ""}</button>)}
          <button onClick={() => setTEdit({ department_id: d.id, is_active: true })} className="rounded-full border border-dashed border-navy/40 px-2.5 py-1 text-xs text-navy">+ مسمى</button>
        </div>
      </div>
    );
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <label className="me-auto flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> إظهار الوحدات الموقوفة</label>
        <button className="btn-ghost btn-sm" onClick={() => setDEdit({ is_active: true, kind: "directorate" })}><Plus className="h-4 w-4" /> إدارة</button>
        <button className="btn-primary btn-sm" onClick={() => setDEdit({ is_active: true, kind: "section" })}><Plus className="h-4 w-4" /> قسم</button>
      </div>
      {office.map((d) => unit(d, true))}
      {dirs.map((dir) => (
        <section key={dir.id} className={`rounded-2xl border border-sand p-3 ${dir.is_active ? "" : "opacity-60"}`}>
          {unit(dir, true)}
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {visible.filter((d) => d.kind === "section" && d.parent_id === dir.id).map((d) => unit(d, false))}
            <button onClick={() => setDEdit({ is_active: true, kind: "section", parent_id: dir.id })} className="rounded-xl border border-dashed border-navy/40 p-3 text-sm text-navy">+ قسم في {dir.name_ar}</button>
          </div>
        </section>
      ))}
      {orphans.length > 0 && <div className="grid gap-3 lg:grid-cols-2">{orphans.map((d) => unit(d, false))}</div>}
      <Modal open={!!dEdit} onClose={() => setDEdit(null)} title={dEdit?.id ? `تعديل ${KIND[dEdit.kind ?? "section"]}` : dEdit?.kind === "directorate" ? "إدارة جديدة" : "قسم جديد"} footer={<><button className="btn-primary flex-1" onClick={saveDept}>حفظ</button><button className="btn-ghost" onClick={() => setDEdit(null)}>إلغاء</button></>}>
        {dEdit && (
          <div className="grid gap-3">
            {dEdit.kind !== "office" && (
              <Field label="النوع"><select className="input" value={dEdit.kind ?? "section"} onChange={(e) => setDEdit({ ...dEdit, kind: e.target.value as Department["kind"] })}>
                <option value="directorate">إدارة (تحتها أقسام)</option><option value="section">قسم داخل إدارة</option>
              </select></Field>
            )}
            {(dEdit.kind ?? "section") === "section" && (
              <Field label="الإدارة التي يتبعها"><Pick value={dEdit.parent_id} onChange={(v) => setDEdit({ ...dEdit, parent_id: v })} options={ops.departments.filter((d) => d.kind === "directorate" && (d.is_active || d.id === dEdit.parent_id)).map((d) => ({ id: d.id, label: d.name_ar }))} /></Field>
            )}
            <Field label="الرمز (إنجليزي كبير)"><input className="input" dir="ltr" value={dEdit.code ?? ""} onChange={(e) => setDEdit({ ...dEdit, code: e.target.value })} /></Field>
            <Field label="الاسم بالعربية"><input className="input" value={dEdit.name_ar ?? ""} onChange={(e) => setDEdit({ ...dEdit, name_ar: e.target.value })} /></Field>
            <Field label="الاسم بالإنجليزية"><input className="input" dir="ltr" value={dEdit.name_en ?? ""} onChange={(e) => setDEdit({ ...dEdit, name_en: e.target.value })} /></Field>
            {dEdit.id && <Field label="المسمى المسؤول"><Pick value={dEdit.manager_role_id} onChange={(v) => setDEdit({ ...dEdit, manager_role_id: v })} options={ops.titles.filter((t) => t.department_id === dEdit.id).map((t) => ({ id: t.id, label: t.name_ar }))} /></Field>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={dEdit.is_active ?? true} onChange={(e) => setDEdit({ ...dEdit, is_active: e.target.checked })} /> نشط</label>
          </div>
        )}
      </Modal>
      <Modal open={!!tEdit} onClose={() => setTEdit(null)} title={tEdit?.id ? "تعديل مسمى" : "مسمى جديد"} footer={<><button className="btn-primary flex-1" onClick={saveTitle}>حفظ</button><button className="btn-ghost" onClick={() => setTEdit(null)}>إلغاء</button></>}>
        {tEdit && (
          <div className="grid gap-3">
            <Field label="القسم"><Pick value={tEdit.department_id} onChange={(v) => setTEdit({ ...tEdit, department_id: v ?? undefined })} options={ops.deptOptions(tEdit.department_id)} /></Field>
            <Field label="المسمى بالعربية"><input className="input" value={tEdit.name_ar ?? ""} onChange={(e) => setTEdit({ ...tEdit, name_ar: e.target.value })} /></Field>
            <Field label="المسمى بالإنجليزية"><input className="input" dir="ltr" value={tEdit.name_en ?? ""} onChange={(e) => setTEdit({ ...tEdit, name_en: e.target.value })} /></Field>
            <Field label="الوصف"><textarea className="input" value={tEdit.description ?? ""} onChange={(e) => setTEdit({ ...tEdit, description: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!tEdit.is_manager} onChange={(e) => setTEdit({ ...tEdit, is_manager: e.target.checked })} /> مسمى قيادي (مدير إدارة / رئيس قسم)</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={tEdit.is_active ?? true} onChange={(e) => setTEdit({ ...tEdit, is_active: e.target.checked })} /> نشط</label>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ roles & permission matrix
function RolesTab() {
  const ops = useOps();
  const toast = useToast();
  const perms = useLoad<Permission[]>(() => sb().from("permissions").select("*").order("sort_order"), []);
  const rp = useLoad<{ role_id: string; permission_key: string }[]>(() => sb().from("role_permissions").select("role_id,permission_key"), []);
  const [roleId, setRoleId] = useState<string | null>(null);
  const [newRole, setNewRole] = useState<Partial<OpsRole> | null>(null);
  const role = ops.roles.find((r) => r.id === (roleId ?? ops.roles[0]?.id));
  const has = useMemo(() => new Set((rp.data ?? []).filter((x) => x.role_id === role?.id).map((x) => x.permission_key)), [rp.data, role]);
  const modules = useMemo(() => {
    const m = new Map<string, Permission[]>();
    for (const p of perms.data ?? []) (m.get(p.module) ?? m.set(p.module, []).get(p.module)!).push(p);
    return [...m.entries()];
  }, [perms.data]);
  const toggle = async (key: string, on: boolean) => {
    if (!role) return;
    if (role.key === "system_admin" && !on) return toast("دور مدير النظام يملك كل الصلاحيات دائمًا", "warn");
    const { error } = on ? await sb().from("role_permissions").insert({ role_id: role.id, permission_key: key }) : await sb().from("role_permissions").delete().eq("role_id", role.id).eq("permission_key", key);
    if (error) return toast(error.message, "err");
    void rp.reload();
  };
  const create = async () => {
    const key = newRole?.key?.trim().toLowerCase();
    if (!key || !/^[a-z][a-z0-9_]*$/.test(key) || !newRole?.name_ar || !newRole?.name_en) return toast("الرمز بحروف إنجليزية صغيرة، والاسمان مطلوبان", "warn");
    const { error } = await sb().from("roles").insert({ key, name_ar: newRole.name_ar, name_en: newRole.name_en, description: newRole.description || null });
    if (error) return toast(error.message, "err");
    setNewRole(null); void ops.reload();
  };
  if (!perms.data || !rp.data) return <Spinner />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select className="input max-w-xs" value={role?.id ?? ""} onChange={(e) => setRoleId(e.target.value)}>
          {ops.roles.map((r) => <option key={r.id} value={r.id}>{r.name_ar} — {r.name_en}</option>)}
        </select>
        <span className="text-xs text-muted">{ops.people.filter((p) => p.ops_role_id === role?.id).length} مستخدم بهذا الدور</span>
        <button className="btn-ghost btn-sm ms-auto" onClick={() => setNewRole({})}><Plus className="h-4 w-4" /> دور جديد</button>
      </div>
      {role?.description && <p className="text-sm text-muted">{role.description}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {modules.map(([mod, ps]) => (
          <div key={mod} className="card p-3">
            <div className="mb-2 text-xs font-bold uppercase text-muted" dir="ltr">{mod}</div>
            {ps.map((p) => (
              <label key={p.key} className="flex items-center gap-2 py-1 text-sm">
                <input type="checkbox" checked={has.has(p.key) || role?.key === "system_admin"} disabled={role?.key === "system_admin"} onChange={(e) => toggle(p.key, e.target.checked)} />
                <span className="flex-1">{p.description}</span><code className="text-[10px] text-muted" dir="ltr">{p.key}</code>
              </label>
            ))}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted">التغييرات تُطبَّق فورًا على مستوى قاعدة البيانات وتُسجَّل في سجل التدقيق. لا يستطيع أحد منح دور يملك صلاحيات لا يملكها هو.</p>
      <Modal open={!!newRole} onClose={() => setNewRole(null)} title="دور جديد" footer={<><button className="btn-primary flex-1" onClick={create}>إنشاء</button><button className="btn-ghost" onClick={() => setNewRole(null)}>إلغاء</button></>}>
        {newRole && (
          <div className="grid gap-3">
            <Field label="الرمز (مثال: site_lead)"><input className="input" dir="ltr" value={newRole.key ?? ""} onChange={(e) => setNewRole({ ...newRole, key: e.target.value })} /></Field>
            <Field label="الاسم بالعربية"><input className="input" value={newRole.name_ar ?? ""} onChange={(e) => setNewRole({ ...newRole, name_ar: e.target.value })} /></Field>
            <Field label="الاسم بالإنجليزية"><input className="input" dir="ltr" value={newRole.name_en ?? ""} onChange={(e) => setNewRole({ ...newRole, name_en: e.target.value })} /></Field>
            <Field label="الوصف"><input className="input" value={newRole.description ?? ""} onChange={(e) => setNewRole({ ...newRole, description: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ users
function UsersTab() {
  const ops = useOps();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<OpsProfile | null>(null);
  const hist = useLoad<{ id: number; field: string; old_value: string | null; new_value: string | null; changed_by: string | null; changed_at: string }[]>(
    () => (edit ? sb().from("membership_history").select("*").eq("user_id", edit.id).order("changed_at", { ascending: false }).limit(20) : Promise.resolve({ data: [], error: null })), [edit?.id]);
  const list = ops.people.filter((p) => !q || p.full_name.includes(q) || (p.email ?? "").includes(q));
  const save = async () => {
    if (!edit) return;
    const { error } = await sb().from("profiles").update({ department_id: edit.department_id, job_title_id: edit.job_title_id, ops_role_id: edit.ops_role_id, manager_id: edit.manager_id }).eq("id", edit.id);
    if (error) return toast(error.message, "err");
    toast("تم الحفظ ✓"); setEdit(null); void ops.reload();
  };
  const label = (field: string, v: string | null) =>
    field === "department_id" ? ops.dept(v) : field === "job_title_id" ? ops.title(v) : field === "ops_role_id" ? ops.roles.find((r) => r.id === v)?.name_ar ?? "—" : field === "manager_id" ? ops.person(v) : v ?? "—";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="بحث بالاسم أو البريد" />
        <span className="text-xs text-muted">إنشاء الحسابات وتعطيلها من صفحة «المستخدمون» في القائمة الرئيسية.</span>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-3 text-start">المستخدم</th><th className="p-3 text-start">القسم</th><th className="p-3 text-start">المسمى</th><th className="p-3 text-start">الدور التشغيلي</th><th className="p-3 text-start">المدير المباشر</th><th className="p-3 text-start">آخر دخول</th><th className="p-3" /></tr></thead>
          <tbody className="divide-y divide-sand">
            {list.map((p) => (
              <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                <td className="p-3"><div className="font-semibold">{p.full_name}</div><div className="text-xs text-muted" dir="ltr">{p.email}</div></td>
                <td className="p-3">{ops.dept(p.department_id)}</td>
                <td className="p-3">{ops.title(p.job_title_id)}</td>
                <td className="p-3">{p.ops_role_id ? <Badge tone="navy">{ops.roles.find((r) => r.id === p.ops_role_id)?.name_ar}</Badge> : <span className="text-muted">بدون</span>}</td>
                <td className="p-3">{ops.person(p.manager_id)}</td>
                <td className="p-3 text-xs">{fmtDT(p.last_login_at)}</td>
                <td className="p-3"><button className="btn-ghost btn-sm" onClick={() => setEdit(p)}>تعديل</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.full_name ?? ""} footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="grid gap-3">
            <Field label="القسم"><Pick value={edit.department_id} onChange={(v) => setEdit({ ...edit, department_id: v, job_title_id: null })} options={ops.deptOptions(edit.department_id)} /></Field>
            <Field label="المسمى الوظيفي"><Pick value={edit.job_title_id} onChange={(v) => setEdit({ ...edit, job_title_id: v })} options={ops.titles.filter((t) => t.is_active && (!edit.department_id || t.department_id === edit.department_id)).map((t) => ({ id: t.id, label: t.name_ar }))} /></Field>
            <Field label="الدور التشغيلي (الصلاحيات)"><Pick value={edit.ops_role_id} onChange={(v) => setEdit({ ...edit, ops_role_id: v })} options={ops.roles.map((r) => ({ id: r.id, label: r.name_ar }))} empty="بدون وصول لمنظومة التشغيل" /></Field>
            <Field label="المدير المباشر / مسؤول الاعتماد"><Pick value={edit.manager_id} onChange={(v) => setEdit({ ...edit, manager_id: v })} options={ops.people.filter((p) => p.id !== edit.id && p.active).map((p) => ({ id: p.id, label: p.full_name }))} /></Field>
            <div>
              <div className="mb-1 text-xs font-bold text-muted">سجل تغييرات العضوية والصلاحيات</div>
              {(hist.data ?? []).length ? (
                <ul className="max-h-40 space-y-1 overflow-y-auto text-xs">
                  {hist.data!.map((h) => <li key={h.id}>{fmtDT(h.changed_at)} · {h.field}: {label(h.field, h.old_value)} ← {label(h.field, h.new_value)} · {ops.person(h.changed_by)}</li>)}
                </ul>
              ) : <p className="text-xs text-muted">لا توجد تغييرات بعد.</p>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ------------------------------------------------------------------ notification rules
type Rule = { key: string; name_ar: string; description: string | null; enabled: boolean; days_before: number | null; weekday: number | null; last_run_at: string | null; last_run_count: number | null };
const DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
function NotificationRules() {
  const toast = useToast();
  const rules = useLoad<Rule[]>(() => sb().from("notification_rules").select("*").order("key") as never, []);
  const [busy, setBusy] = useState(false);
  const upd = async (r: Rule, v: Partial<Rule>) => {
    const { data, error } = await sb().from("notification_rules").update(v).eq("key", r.key).select("key");
    if (error || !data?.length) return toast(error?.message ?? "ليست لديك صلاحية", "err");
    toast("تم الحفظ ✓"); void rules.reload();
  };
  const run = async () => {
    setBusy(true);
    const { data, error } = await sb().rpc("run_notification_scan", { p_force: true });
    setBusy(false);
    if (error) return toast(error.message, "err");
    const total = Object.values((data ?? {}) as Record<string, number>).reduce((a, b) => a + b, 0);
    toast(`اكتمل الفحص: ${total} تنبيه جديد ✓`); void rules.reload();
  };
  if (!rules.data) return <Spinner />;
  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
        <p className="me-auto text-muted">يعمل الفحص تلقائيًا كل يوم الساعة 7:10 صباحًا بتوقيت الرياض. التنبيهات داخل التطبيق فقط — لا يُرسل بريد أو رسائل خارجية بدون تكامل حقيقي. التنبيه نفسه لا يتكرر في اليوم نفسه.</p>
        <button className="btn-primary btn-sm" disabled={busy} onClick={run}>{busy ? "جارٍ الفحص…" : "تشغيل الفحص الآن"}</button>
      </div>
      <div className="card divide-y divide-sand p-0">
        {rules.data.map((r) => (
          <div key={r.key} className="flex flex-wrap items-center gap-3 p-4">
            <label className="flex items-center gap-2"><input type="checkbox" aria-label={`تفعيل ${r.name_ar}`} checked={r.enabled} onChange={(e) => upd(r, { enabled: e.target.checked })} /><b>{r.name_ar}</b></label>
            <span className="text-xs text-muted">{r.description}</span>
            <span className="ms-auto flex items-center gap-2 text-xs">
              {r.days_before != null && <label className="flex items-center gap-1">قبل
                <input type="number" min={0} max={60} className="input w-16 py-1" defaultValue={r.days_before} onBlur={(e) => Number(e.target.value) !== r.days_before && upd(r, { days_before: Number(e.target.value) })} /> يوم</label>}
              {r.weekday != null && <select aria-label="يوم الإرسال" className="input w-auto py-1" value={r.weekday} onChange={(e) => upd(r, { weekday: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>}
              <span className="text-muted">{r.last_run_at ? `آخر تشغيل ${fmtDT(r.last_run_at)} · ${r.last_run_count ?? 0}` : "لم يعمل بعد"}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
