import "server-only";
import type { Ctx } from "./context";
import { notify, responsibleStaff } from "./notify";

export async function createTask(
  ctx: Ctx,
  t: { courseId: string | null; participantId?: string | null; kind: string; title: string; details?: string; dueHours?: number; dedupeKey?: string; assigneeId?: string | null; createdBy?: string | null },
) {
  const assignee = t.assigneeId ?? (await responsibleStaff(ctx, t.courseId))[0] ?? null;
  const { data, error } = await ctx.db
    .from("staff_tasks")
    .insert({
      course_id: t.courseId, participant_id: t.participantId ?? null, kind: t.kind, title: t.title, details: t.details ?? null,
      assignee_id: assignee, due_at: new Date(ctx.now.getTime() + (t.dueHours ?? 24) * 3600_000).toISOString(),
      dedupe_key: t.dedupeKey ?? null, created_by: t.createdBy ?? null, created_at: ctx.now.toISOString(),
    })
    .select("id")
    .single();
  if (error) return null; // already exists
  if (assignee && assignee !== t.createdBy)
    await notify(ctx, { kind: "task_assigned", title: `مهمة جديدة: ${t.title}`, body: t.details, link: `/tasks`, userIds: [assignee], dedupeKey: `task:${data.id}` });
  return data.id as string;
}
