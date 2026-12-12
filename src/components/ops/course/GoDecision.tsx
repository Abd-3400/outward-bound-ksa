"use client";
import { useState } from "react";
import { CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import type { GoDecision as Decision, OpenCritical, OpsCourse } from "@/lib/ops/types";
import { READINESS } from "@/lib/ops/labels";
import { Field, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Pill, fmtDT } from "../ui";

const DECIDABLE = ["preparation", "readiness_review", "ready", "go", "no_go"];

export function GoDecision({ course, onDone }: { course: OpsCourse; onDone: () => void }) {
  const ops = useOps();
  const toast = useToast();
  const [decision, setDecision] = useState<"go" | "no_go">("go");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState("");
  const [override, setOverride] = useState("");
  const [busy, setBusy] = useState(false);
  const crit = useLoad<OpenCritical[]>(() => sb().rpc("open_critical_items", { c: course.id }), [course.id, course.readiness_percentage]);
  const hist = useLoad<Decision[]>(() => sb().from("go_no_go_decisions").select("*").eq("course_id", course.id).order("decided_at", { ascending: false }), [course.id, course.go_no_go_decision]);
  const org = useLoad<{ settings_json: { go_rules?: { min_readiness?: number; allow_safety_override?: boolean } } }>(() => sb().from("organizations").select("settings_json").limit(1).single(), []);
  if (!crit.data || !hist.data) return <Spinner />;
  const rules = org.data?.settings_json?.go_rules ?? {};
  const min = Number(rules.min_readiness ?? 0);
  const blockers = crit.data.length > 0 || course.readiness_percentage < min;
  const canOverride = !!rules.allow_safety_override && ops.can("readiness.override");
  const can = ops.can("readiness.decide") && DECIDABLE.includes(course.lifecycle_status);
  const submit = async () => {
    if (reason.trim().length < 5) return toast("اكتب مبرر القرار", "warn");
    setBusy(true);
    const { error } = await sb().rpc("decide_go_no_go", { p_course: course.id, p_decision: decision, p_reason: reason.trim(), p_review_due: review ? new Date(review).toISOString() : null, p_override: decision === "go" && blockers && override.trim() ? override.trim() : null });
    setBusy(false);
    if (error) return toast(error.message, "err");
    setReason(""); setOverride(""); toast(decision === "go" ? "سُجّل قرار GO ✓" : "سُجّل قرار NO-GO"); onDone(); void hist.reload(); void crit.reload();
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-bold">شروط القرار</h3>
          <ul className="space-y-2 text-sm">
            <li className="flex items-center gap-2">{crit.data.length ? <XCircle className="h-5 w-5 text-danger" /> : <CheckCircle2 className="h-5 w-5 text-forest" />} عناصر السلامة الحرجة مكتملة {crit.data.length > 0 && <b className="text-danger">({crit.data.length} مفتوحة)</b>}</li>
            <li className="flex items-center gap-2">{course.readiness_percentage < min ? <XCircle className="h-5 w-5 text-danger" /> : <CheckCircle2 className="h-5 w-5 text-forest" />} نسبة الجاهزية {course.readiness_percentage}% {min > 0 ? `(الحد الأدنى ${min}%)` : "(لا حد أدنى محدد)"}</li>
          </ul>
          <p className="mt-2 text-xs text-muted">نسبة الجاهزية ليست قرار GO: GO يتطلب اكتمال كل عناصر السلامة الحرجة حتى لو كانت النسبة مرتفعة.</p>
          {crit.data.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-xl bg-danger/5 p-2 text-xs">
              {crit.data.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-2"><ShieldAlert className="h-3.5 w-3.5 text-danger" /><b>{c.title}</b><Pill map={READINESS} value={c.status} /><span className="text-muted">{[c.department, c.role, c.user].filter(Boolean).join(" · ")}</span></li>)}
            </ul>
          )}
        </div>
        {can ? (
          <div className="card space-y-3 p-4">
            <h3 className="text-sm font-bold">تسجيل القرار</h3>
            <div className="grid grid-cols-2 gap-2">
              <button className={`rounded-xl border-2 p-3 font-bold ${decision === "go" ? "border-forest bg-forest/10 text-forest" : "border-sand"}`} onClick={() => setDecision("go")}>GO</button>
              <button className={`rounded-xl border-2 p-3 font-bold ${decision === "no_go" ? "border-danger bg-danger/10 text-danger" : "border-sand"}`} onClick={() => setDecision("no_go")}>NO-GO</button>
            </div>
            <Field label="مبرر القرار (إلزامي)"><textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <Field label="موعد إعادة المراجعة (اختياري)"><input type="datetime-local" className="input" value={review} onChange={(e) => setReview(e.target.value)} /></Field>
            {decision === "go" && blockers && (canOverride ? (
              <Field label="مبرر الاستثناء الموثق (يُسجّل في سجل التدقيق)"><textarea className="input border-danger/50" value={override} onChange={(e) => setOverride(e.target.value)} placeholder="اذكر البديل المعتمد ومن وافق عليه" /></Field>
            ) : <p className="rounded-xl bg-danger/5 p-2 text-xs text-danger">لا يمكن تسجيل GO قبل استكمال الشروط أعلاه.</p>)}
            <button className={decision === "go" ? "btn-primary w-full" : "btn-primary w-full bg-danger"} disabled={busy || (decision === "go" && blockers && !(canOverride && override.trim().length >= 20))} onClick={submit}>
              {busy ? "جارٍ…" : decision === "go" ? "تسجيل قرار GO" : "تسجيل قرار NO-GO"}
            </button>
          </div>
        ) : <div className="card p-4 text-sm text-muted">{ops.can("readiness.decide") ? "لا يُتخذ القرار في هذه المرحلة من الكورس." : "قرار GO/NO-GO لمن يملك صلاحية اتخاذ القرار."}</div>}
      </div>
      <div className="card p-4">
        <h3 className="mb-3 text-sm font-bold">سجل القرارات</h3>
        {!hist.data.length ? <p className="text-sm text-muted">لم يُتخذ قرار بعد.</p> : (
          <ul className="space-y-3 text-sm">
            {hist.data.map((d) => (
              <li key={d.id} className="border-b border-sand pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <b className={d.decision === "go" ? "text-forest" : d.decision === "no_go" ? "text-danger" : "text-warn"}>{d.decision === "go" ? "GO" : d.decision === "no_go" ? "NO-GO" : "سحب القرار"}</b>
                  {d.is_override && <span className="rounded-full bg-danger/10 px-2 text-[11px] font-bold text-danger">استثناء موثق</span>}
                  {d.is_automatic && <span className="rounded-full bg-warn/10 px-2 text-[11px] font-bold text-warn">تلقائي</span>}
                  <span className="text-xs text-muted">{fmtDT(d.decided_at)} · {d.decision_maker_user_id ? ops.person(d.decision_maker_user_id) : "النظام"} · جاهزية {d.readiness_percentage ?? "—"}%</span>
                </div>
                <div className="whitespace-pre-wrap">{d.decision_reason}</div>
                {d.override_justification && <div className="text-xs text-danger">مبرر الاستثناء: {d.override_justification}</div>}
                {d.open_items_count > 0 && <div className="text-xs text-muted">بنود حرجة مفتوحة وقت القرار: {d.open_critical_items.map((x) => x.title).join("، ")}</div>}
                {d.review_due_at && <div className="text-xs text-muted">مراجعة: {fmtDT(d.review_due_at)}</div>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
