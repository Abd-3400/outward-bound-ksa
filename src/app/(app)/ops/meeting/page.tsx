"use client";
import { Attachments } from "@/components/ops/Attachments";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { MEETING_STATUS, MEETING_TYPE, type Tone } from "@/lib/ops/labels";
import { PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pill, fmtDT } from "@/components/ops/ui";
import { Registry, type Row } from "@/components/ops/Registry";
import { ACTION_COLS, ACTION_FIELDS, Act, DecisionsPanel } from "@/components/ops/internal";

const M = (m: Record<string, { label: string; tone: Tone }>) => m;

/** One meeting: minutes, action items (convertible to tracked tasks) and decisions taken or requested. */
export default function MeetingPage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const toast = useToast();
  const me = useAuth().profile?.id;
  const m = useLoad<Row | null>(() => sb().from("meetings").select("*").eq("id", id!).maybeSingle(), [id]);
  if (m.loading && !m.data) return <Spinner />;
  const x = m.data;
  if (!x) return <Empty title="الاجتماع غير موجود أو ليست لديك صلاحية" />;
  const organizer = ops.can("internal.manage") || x.organizer_user_id === me || x.created_by === me;
  const toTask = async (r: Row, reload: () => void) => {
    const { error } = await sb().rpc("meeting_action_to_task", { p_action: r.id });
    if (error) return toast(error.message, "err");
    toast("أُنشئت مهمة مرتبطة ✓"); reload();
  };
  const I = ({ k, v }: { k: string; v: unknown }) => <div><div className="text-xs text-muted">{k}</div><div className="whitespace-pre-wrap">{v ? String(v) : "—"}</div></div>;
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "الأعمال الداخلية", href: "/ops/internal?tab=meetings" }, { label: String(x.meeting_code) }]} />
      <PageHeader title={String(x.title)} subtitle={`${x.meeting_code} · ${fmtDT(x.meeting_date as string)}`} />
      <div className="flex flex-wrap items-center gap-2"><Pill map={M(MEETING_TYPE)} value={String(x.meeting_type)} /><Pill map={M(MEETING_STATUS)} value={String(x.status)} />
        {organizer && x.status === "scheduled" && <Act table="meetings" id={String(x.id)} label="تسجيل الانعقاد والمحضر" className="btn-primary btn-sm" patch={{ status: "held" }} onDone={() => void m.reload()}
          ask={[{ key: "minutes", label: "المحضر", required: true }, { key: "attendees", label: "الحضور" }]} />}
      </div>
      <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2">
        <I k="المنظم" v={ops.person(x.organizer_user_id as string)} /><I k="القسم" v={ops.dept(x.department_id as string)} />
        <I k="الحضور" v={x.attendees} /><I k="جدول الأعمال" v={x.agenda} />
        <div className="sm:col-span-2"><I k="المحضر" v={x.minutes} /></div>
      </div>
      <Registry title="الإجراءات المطلوبة" table="meeting_actions" scope={{ meeting_id: String(x.id) }} fields={ACTION_FIELDS} columns={ACTION_COLS}
        order={[{ col: "due_date", nullsFirst: false }]} defaults={{ status: "open" }} canCreate={organizer}
        canEdit={(r: Row) => organizer || r.owner_user_id === me} canDelete={(r: Row) => organizer && !r.task_id}
        actions={(r, c) => !r.task_id && organizer && ops.can("tasks.create") && !["done", "cancelled"].includes(String(r.status))
          ? <button className="btn-ghost btn-sm" onClick={() => toTask(r, c.reload)}>تحويل إلى مهمة</button> : null}
        addLabel="إجراء" empty="لا توجد إجراءات" />
      <Attachments entity="meeting" id={String(x.id)} />
      <DecisionsPanel title="القرارات" rel={{ type: "meeting", id: String(x.id) }} />
    </div>
  );
}
