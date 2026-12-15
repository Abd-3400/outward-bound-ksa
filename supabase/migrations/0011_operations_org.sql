-- 0011 — Operations-only organisation.
-- The platform serves the operations (lower) management. Upper management for programs and
-- projects keeps its own system with finance and only exchanges numbers with this one:
-- it files an operating request (entity, program type, participants, cohorts, dates, city)
-- and reads execution numbers back.
-- Structure: the operations director's office, five directorates, and sections under them.
-- Existing department codes are kept as sections so tasks, templates and history stay intact.

-- ------------------------------------------------------------------ hierarchy columns
alter table departments add column if not exists parent_id uuid references departments(id) on delete restrict;
alter table departments add column if not exists kind text not null default 'section';
do $$ begin
  alter table departments add constraint departments_kind_chk check (kind in ('office','directorate','section'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table departments add constraint departments_parent_chk check (parent_id is null or parent_id <> id);
exception when duplicate_object then null; end $$;
create index if not exists departments_parent_idx on departments(parent_id);

-- two levels only: a section's parent is a directorate; directorates and the office have none
create or replace function public.guard_department_tree() returns trigger
language plpgsql security definer set search_path = public as $$
declare pk text;
begin
  -- an insert that will hit ON CONFLICT (re-running the seed) changes nothing: let it through
  if tg_op = 'INSERT' and exists(select 1 from departments where code = new.code) then return new; end if;
  if new.kind = 'section' then
    if new.parent_id is null then raise exception 'القسم يجب أن يتبع إدارة'; end if;
    select kind into pk from departments where id = new.parent_id;
    if pk is distinct from 'directorate' then raise exception 'القسم يتبع إدارة فقط'; end if;
  elsif new.parent_id is not null then
    raise exception 'الإدارة لا تتبع إدارة أخرى';
  end if;
  if tg_op = 'UPDATE' and new.kind <> 'directorate' and old.kind = 'directorate'
     and exists(select 1 from departments where parent_id = new.id) then
    raise exception 'انقل أقسام هذه الإدارة أولًا';
  end if;
  return new;
end $$;

-- ------------------------------------------------------------------ the structure
insert into departments(code, name_ar, name_en, sort_order, kind) values
  ('PRG','إدارة البرامج والمشاريع التشغيلية','Operational Programs & Projects',10,'directorate'),
  ('INS','إدارة المدربين','Instructors',20,'directorate'),
  ('PTC','إدارة المشاركين','Participants',30,'directorate'),
  ('SAS','إدارة المواقع والسلامة','Sites & Safety',40,'directorate'),
  ('LGS','إدارة الدعم اللوجستي','Logistics Support',50,'directorate')
on conflict (code) do update set name_ar = excluded.name_ar, name_en = excluded.name_en, kind = 'directorate', parent_id = null, is_active = true;

update departments set kind = 'office', parent_id = null, name_ar = 'مكتب مدير التشغيل', name_en = 'Operations Director''s Office', sort_order = 0, is_active = true
 where code = 'OPS';

-- existing codes become sections (names follow the new structure)
update departments d set kind = 'section', parent_id = p.id, name_ar = v.name_ar, name_en = v.name_en, sort_order = v.so, is_active = true
  from (values
    ('PD','PRG','قسم تطوير البرامج','Program Development',11),
    ('PM','PRG','قسم متابعة التنفيذ','Execution Follow-up',13),
    ('INSTR','INS','قسم التكليف والجدولة','Assignment & Scheduling',22),
    ('PART','PTC','قسم التسجيل والتواصل','Registration & Communication',31),
    ('SITE','SAS','قسم المواقع والتصاريح','Sites & Permits',41),
    ('SAFE','SAS','قسم السلامة وإدارة المخاطر','Safety & Risk',42),
    ('LOG','LGS','قسم النقل','Transport',51),
    ('EQUIP','LGS','قسم المعدات والمستودع','Equipment & Warehouse',52)
  ) as v(code, parent, name_ar, name_en, so)
  join departments p on p.code = v.parent
 where d.code = v.code;

insert into departments(code, name_ar, name_en, sort_order, kind, parent_id)
select v.code, v.name_ar, v.name_en, v.so, 'section', p.id from (values
    ('SCHED','PRG','قسم الجدولة والتخطيط','Scheduling & Planning',12),
    ('INSTR_Q','INS','قسم الاعتماد والتأهيل','Certification & Qualification',21),
    ('INSTR_E','INS','قسم التقييم والتطوير','Evaluation & Development',23),
    ('PART_F','PTC','قسم الحضور والمتابعة الميدانية','Attendance & Field Follow-up',32),
    ('PART_I','PTC','قسم التقييم وقياس الأثر','Evaluation & Impact',33),
    ('CATER','LGS','قسم الإعاشة والسكن','Catering & Accommodation',53)
  ) as v(code, parent, name_ar, name_en, so)
  join departments p on p.code = v.parent
on conflict (code) do update set parent_id = excluded.parent_id, kind = 'section', name_ar = excluded.name_ar, name_en = excluded.name_en, is_active = true;

-- departments outside operations: quality → execution follow-up, excellence and admin → the office.
-- Finance and procurement belong to upper management's own system: kept for history, made inactive.
do $$
declare r record; src uuid; dst uuid;
  refs text[][] := array[
    ['profiles','department_id'], ['task_templates','department_id'],
    ['task_assignments','department_id'], ['tasks','department_id'], ['readiness_categories','default_department_id'],
    ['readiness_item_templates','department_id'], ['course_readiness_checks','responsible_department_id'],
    ['logistics_requirements','responsible_department_id'], ['purchase_requests','department_id'],
    ['development_initiatives','department_id'], ['sop_documents','owner_department_id'],
    ['internal_requests','requesting_department_id'], ['internal_requests','responsible_department_id'],
    ['recurring_task_rules','department_id'], ['meetings','department_id']];
  i int;
begin
  for r in select * from (values ('QUAL','PM'), ('OPEX','OPS'), ('ADMIN','OPS')) v(s, d) loop
    select id into src from departments where code = r.s;
    select id into dst from departments where code = r.d;
    continue when src is null or dst is null;
    -- titles: move unless the destination already has one by that name (re-runs), then retire leftovers
    update job_titles j set department_id = dst where j.department_id = src
       and not exists(select 1 from job_titles x where x.department_id = dst and x.name_ar = j.name_ar);
    update profiles p set job_title_id = x.id from job_titles j, job_titles x
     where p.job_title_id = j.id and j.department_id = src and x.department_id = dst and x.name_ar = j.name_ar;
    update tasks t set responsible_role_id = x.id from job_titles j, job_titles x
     where t.responsible_role_id = j.id and j.department_id = src and x.department_id = dst and x.name_ar = j.name_ar;
    update job_titles set is_active = false, is_manager = false where department_id = src;
    for i in 1 .. array_length(refs, 1) loop
      execute format('update %I set %I = $1 where %I = $2', refs[i][1], refs[i][2], refs[i][2]) using dst, src;
    end loop;
    update departments set manager_role_id = null where id = src;
  end loop;
  -- operations templates that pointed at finance or procurement move to the office;
  -- finance task templates themselves stop generating (finance lives upstream now)
  select id into dst from departments where code = 'OPS';
  update readiness_item_templates set department_id = dst where department_id in (select id from departments where code in ('FIN','PROC'));
  update readiness_categories set default_department_id = dst where default_department_id in (select id from departments where code in ('FIN','PROC'));
  update task_templates set active = false where department_id in (select id from departments where code in ('FIN','PROC'));
end $$;

update departments set kind = 'section', is_active = false,
       parent_id = (select id from departments where code = 'PRG'), sort_order = 90 + sort_order
 where code in ('QUAL','OPEX','ADMIN','FIN','PROC');
update job_titles set is_active = false where department_id in (select id from departments where code in ('FIN','PROC'));

drop trigger if exists guard_department_tree on departments;
create trigger guard_department_tree before insert or update of parent_id, kind on departments
  for each row execute function guard_department_tree();

-- ------------------------------------------------------------------ job titles
-- managers: a director per directorate, a head per section; the office keeps the director and coordinator
update job_titles j set name_ar = 'مدير التشغيل', name_en = 'Operations Director'
  from departments d where d.id = j.department_id and d.code = 'OPS' and j.name_ar = 'مدير العمليات'
   and not exists(select 1 from job_titles x where x.department_id = d.id and x.name_ar = 'مدير التشغيل');
update job_titles j set name_ar = 'منسق التشغيل', name_en = 'Operations Coordinator'
  from departments d where d.id = j.department_id and d.code = 'OPS' and j.name_ar = 'مراقب تشغيل'
   and not exists(select 1 from job_titles x where x.department_id = d.id and x.name_ar = 'منسق التشغيل');
update job_titles j set is_active = false, is_manager = false
  from departments d where d.id = j.department_id and d.code = 'OPS' and j.name_ar in ('مدير العمليات','مراقب تشغيل');
update job_titles j set is_manager = false
  from departments d where d.id = j.department_id and d.code = 'OPS' and j.name_ar in ('مدير التميز التشغيلي','مدير إداري');

-- quality's manager moved into execution follow-up: one head per section
update job_titles j set is_manager = false
  from departments d where d.id = j.department_id and j.is_manager and d.code = 'PM' and j.name_ar = 'مدير الجودة';
-- old section managers become section heads
update job_titles j set name_ar = 'رئيس ' || d.name_ar, name_en = 'Head of ' || d.name_en
  from departments d where d.id = j.department_id and j.is_manager and d.kind = 'section' and d.is_active
   and not exists(select 1 from job_titles x where x.department_id = d.id and x.name_ar = 'رئيس ' || d.name_ar);

insert into job_titles(department_id, name_ar, name_en, is_manager)
select d.id, t.name_ar, t.name_en, t.mgr from departments d join (values
  ('PRG','مدير إدارة البرامج والمشاريع التشغيلية','Director, Operational Programs',true),
  ('INS','مدير إدارة المدربين','Director, Instructors',true),
  ('PTC','مدير إدارة المشاركين','Director, Participants',true),
  ('SAS','مدير إدارة المواقع والسلامة','Director, Sites & Safety',true),
  ('LGS','مدير إدارة الدعم اللوجستي','Director, Logistics Support',true),
  ('SCHED','رئيس قسم الجدولة والتخطيط','Head of Scheduling',true), ('SCHED','منسق جدولة','Scheduling Coordinator',false),
  ('INSTR_Q','رئيس قسم الاعتماد والتأهيل','Head of Certification',true), ('INSTR_Q','أخصائي اعتماد وتأهيل','Certification Specialist',false),
  ('INSTR_E','رئيس قسم التقييم والتطوير','Head of Instructor Development',true), ('INSTR_E','أخصائي تقييم وتطوير','Development Specialist',false),
  ('INSTR','مدرب مساعد','Assistant Instructor',false), ('INSTR','مدرب سلامة','Safety Instructor',false),
  ('PART_F','رئيس قسم الحضور والمتابعة الميدانية','Head of Field Follow-up',true), ('PART_F','مشرف متابعة ميدانية','Field Supervisor',false),
  ('PART_F','مشرف حافلة','Bus Supervisor',false),
  ('PART_I','رئيس قسم التقييم وقياس الأثر','Head of Impact',true), ('PART_I','أخصائي قياس أثر','Impact Specialist',false),
  ('SAFE','مسعف','Paramedic',false),
  ('LOG','سائق / متعهد نقل','Driver / Transport Contractor',false),
  ('CATER','رئيس قسم الإعاشة والسكن','Head of Catering & Accommodation',true), ('CATER','منسق إعاشة وسكن','Catering Coordinator',false)
) as t(code, name_ar, name_en, mgr) on t.code = d.code
on conflict (department_id, name_ar) do nothing;

update departments d set manager_role_id = (select j.id from job_titles j where j.department_id = d.id and j.is_manager and j.is_active order by j.created_at limit 1)
 where d.is_active;

-- one manager title per unit: anything else marked manager in a section that has a head steps down
update job_titles j set is_manager = false
  from departments d where d.id = j.department_id and d.kind = 'section' and j.is_manager and j.name_ar not like 'رئيس %'
   and exists(select 1 from job_titles x where x.department_id = d.id and x.name_ar like 'رئيس %');
update job_titles j set is_manager = false
  from departments d where d.id = j.department_id and d.kind = 'office' and j.is_manager and j.name_ar <> 'مدير التشغيل';

-- ------------------------------------------------------------------ scope: a directorate sees its sections
create or replace function public.in_my_scope(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select d is not null and exists(
    select 1 from profiles p
     where p.id = auth.uid() and p.department_id is not null
       and (d = p.department_id
            or exists(select 1 from departments x where x.id = d and x.parent_id = p.department_id)
            or exists(select 1 from departments o where o.id = p.department_id and o.kind = 'office')))
$$;
grant execute on function public.in_my_scope(uuid) to authenticated;

-- every rule that compared a row's department with the user's now uses the scope
create or replace function public.can_see_project(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_perm('projects.view_all')
      or exists(select 1 from projects where id = p and project_manager_user_id = auth.uid())
      or exists(select 1 from tasks t where t.project_id = p and t.deleted_at is null
                 and (t.assignee_user_id = auth.uid() or (in_my_scope(t.department_id) and has_perm('tasks.view_department'))))
$$;

create or replace function public.can_see_task(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from tasks x where x.id = t and (
      has_perm('tasks.view_all') or x.assignee_user_id = auth.uid() or x.created_by = auth.uid()
      or (has_perm('tasks.view_department') and in_my_scope(x.department_id))
      or (x.project_id is not null and exists(select 1 from projects p where p.id = x.project_id and p.project_manager_user_id = auth.uid()))
      or (x.development_initiative_id is not null and (has_perm('development.view') or has_perm('development.manage')))
      or exists(select 1 from task_assignments a where a.task_id = x.id and a.assigned_user_id = auth.uid() and a.status = 'active')))
$$;

create or replace function public.can_update_task(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from tasks x where x.id = t and (
      has_perm('tasks.edit_all') or x.assignee_user_id = auth.uid()
      or (has_perm('tasks.assign') and (has_perm('tasks.view_all') or in_my_scope(x.department_id)))
      or (has_perm('tasks.edit_department') and in_my_scope(x.department_id))))
$$;

drop policy if exists tasks_read on tasks;
create policy tasks_read on tasks for select to authenticated using (deleted_at is null and (
  has_perm('tasks.view_all') or assignee_user_id = auth.uid() or created_by = auth.uid()
  or (has_perm('tasks.view_department') and in_my_scope(department_id))
  or (project_id is not null and exists(select 1 from projects p where p.id = project_id and p.project_manager_user_id = auth.uid()))
  or (development_initiative_id is not null and (has_perm('development.view') or has_perm('development.manage')))
  or exists(select 1 from task_assignments a where a.task_id = tasks.id and a.assigned_user_id = auth.uid() and a.status = 'active')));


drop policy if exists crc_read on course_readiness_checks;
create policy crc_read on course_readiness_checks for select to authenticated
  using (can_see_course(course_id) or responsible_user_id = auth.uid()
         or (has_perm('readiness.manage') and in_my_scope(responsible_department_id)));


drop policy if exists crc_upd on course_readiness_checks;
create policy crc_upd on course_readiness_checks for update to authenticated
  using ((has_perm('readiness.manage') and (can_see_course(course_id) or in_my_scope(responsible_department_id))) or responsible_user_id = auth.uid())
  with check ((has_perm('readiness.manage') and (can_see_course(course_id) or in_my_scope(responsible_department_id))) or responsible_user_id = auth.uid());


create or replace function public.pr_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.requested_by := coalesce(auth.uid(), new.requested_by);
    if new.department_id is null then new.department_id := my_department(); end if;
    if new.approval_status not in ('draft','submitted') then new.approval_status := 'draft'; end if;
  end if;
  if tg_op = 'UPDATE' and old.approval_status = 'approved' and auth.uid() is not null and not has_perm('finance.manage')
     and (to_jsonb(new) - array['status','updated_at','updated_by']) is distinct from (to_jsonb(old) - array['status','updated_at','updated_by']) then
    raise exception 'الطلب المعتمد لا يُعدَّل';
  end if;
  if new.approval_status in ('approved','rejected') and (tg_op = 'INSERT' or old.approval_status <> new.approval_status) then
    if tg_op = 'UPDATE' and old.approval_status <> 'submitted' then raise exception 'الاعتماد يكون للطلب المقدم فقط'; end if;
    if auth.uid() is not null and not has_perm('finance.approve') then raise exception 'اعتماد طلب الشراء يتطلب صلاحية الاعتماد المالي'; end if;
    if auth.uid() is not null and auth.uid() = new.requested_by then raise exception 'لا يمكن اعتماد طلب شراء قدمته بنفسك'; end if;
    if new.approval_status = 'approved' then new.approved_by := auth.uid(); new.approved_at := now();
    elsif coalesce(trim(new.rejection_reason), '') = '' then raise exception 'اذكر سبب الرفض'; end if;
  end if;
  if new.status in ('ordered','received','closed') and new.approval_status <> 'approved' then
    raise exception 'لا يُنفذ طلب شراء غير معتمد';
  end if;
  return new;
end $$;

create or replace function public.internal_request_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare handler boolean;
begin
  if tg_op = 'INSERT' then
    new.requester_user_id := coalesce(auth.uid(), new.requester_user_id);
    new.requesting_department_id := coalesce(new.requesting_department_id, my_department());
    new.status := 'new';
  else
    handler := coalesce(auth.uid() is null or has_perm('internal.manage') or new.responsible_user_id = auth.uid() or old.responsible_user_id = auth.uid()
               or in_my_scope(old.responsible_department_id), false);
    if not handler then
      -- the requester may edit the request while it is new, or cancel it
      if old.status <> 'new' and new.status <> 'cancelled' then raise exception 'الطلب قيد المعالجة؛ لا يعدله إلا القسم المسؤول'; end if;
      if new.status not in ('new','cancelled') then raise exception 'تغيير حالة الطلب للقسم المسؤول'; end if;
    end if;
  end if;
  if new.status in ('completed','rejected') and (tg_op = 'INSERT' or old.status <> new.status) then
    if coalesce(trim(new.resolution), '') = '' then raise exception 'سجّل نتيجة المعالجة أو سبب الرفض'; end if;
    new.completed_at := now();
  elsif new.status not in ('completed','rejected') then
    new.completed_at := null;
  end if;
  return new;
end $$;

drop policy if exists sop_read on sop_documents;
create policy sop_read on sop_documents for select to authenticated
  using (deleted_at is null and has_ops_access() and (status in ('published','obsolete') or has_perm('development.manage') or has_perm('sops.approve')
         or in_my_scope(owner_department_id) or created_by = auth.uid()));


drop policy if exists ir_read on internal_requests;
create policy ir_read on internal_requests for select to authenticated
  using (has_perm('internal.manage') or requester_user_id = auth.uid() or responsible_user_id = auth.uid()
         or in_my_scope(responsible_department_id) or in_my_scope(requesting_department_id));


drop policy if exists ir_upd on internal_requests;
create policy ir_upd on internal_requests for update to authenticated
  using (has_perm('internal.manage') or requester_user_id = auth.uid() or responsible_user_id = auth.uid() or in_my_scope(responsible_department_id));


drop policy if exists rr_read on recurring_task_rules;
create policy rr_read on recurring_task_rules for select to authenticated
  using (has_perm('internal.manage') or in_my_scope(department_id) or assignee_user_id = auth.uid());


create or replace function public.ops_control_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid(); today date := (now() at time zone 'Asia/Riyadh')::date; dep uuid := my_department();
  out jsonb := '{}'::jsonb;
begin
  if me is not null and not has_ops_access() then return out; end if;
  if me is null or has_perm('safety.view') or has_perm('safety.manage') then
    out := out || jsonb_build_object('safety', jsonb_build_object(
      'risks_open', (select count(*) from risk_assessments where status in ('draft','under_review','approved')),
      'risks_high', (select count(*) from risk_assessments where status in ('draft','under_review','approved') and coalesce(residual_score, risk_score) >= 15),
      'risks_pending_approval', (select count(*) from risk_assessments where status = 'under_review'),
      'risks_review_overdue', (select count(*) from risk_assessments where status = 'approved' and review_date < today),
      'incidents_open', (select count(*) from incidents where investigation_status <> 'closed'),
      'incidents_serious_open', (select count(*) from incidents where investigation_status <> 'closed' and severity in ('major','critical')),
      'incidents_30d', (select count(*) from incidents where incident_datetime >= now() - interval '30 days'),
      'actions_overdue', (select count(*) from corrective_actions where status in ('open','in_progress') and due_date < today)));
  end if;
  if me is null or has_perm('finance.view') then
    out := out || jsonb_build_object('finance', (select jsonb_build_object(
      'approved_budget', coalesce(sum(approved_budget), 0), 'actual', coalesce(sum(actual), 0), 'committed', coalesce(sum(committed), 0),
      'over_budget', count(*) filter (where approved_budget > 0 and actual > approved_budget),
      'near_budget', count(*) filter (where approved_budget > 0 and actual <= approved_budget and actual >= approved_budget * coalesce(finance_rule('alert_pct')::numeric, 90) / 100))
      from finance_overview() where scope = 'project')
      || jsonb_build_object(
      'pending_expenses', (select count(*) from expenses where approval_status = 'submitted'),
      'pending_budgets', (select count(*) from budgets where status = 'submitted'),
      'pending_prs', (select count(*) from purchase_requests where approval_status = 'submitted')));
  end if;
  if me is null or has_perm('development.view') or has_perm('development.manage') then
    out := out || jsonb_build_object('development', jsonb_build_object(
      'active', (select count(*) from development_initiatives where deleted_at is null and status in ('planned','in_progress','waiting','blocked')),
      'blocked', (select count(*) from development_initiatives where deleted_at is null and status = 'blocked'),
      'overdue', (select count(*) from development_initiatives where deleted_at is null and status not in ('completed','cancelled') and target_date < today),
      'completed_90d', (select count(*) from development_initiatives where deleted_at is null and status = 'completed' and completed_at >= now() - interval '90 days'),
      'deliverables_pending', (select count(*) from development_deliverables where status = 'submitted')));
  end if;
  out := out || jsonb_build_object('internal', jsonb_build_object(
    'requests_open', (select count(*) from internal_requests where status in ('new','accepted','in_progress','waiting')
                        and (me is null or has_perm('internal.manage') or in_my_scope(responsible_department_id) or responsible_user_id = me)),
    'requests_overdue', (select count(*) from internal_requests where status in ('new','accepted','in_progress','waiting') and due_date < today
                        and (me is null or has_perm('internal.manage') or in_my_scope(responsible_department_id) or responsible_user_id = me)),
    'internal_tasks_open', (select count(*) from tasks where deleted_at is null and workstream = 'internal_task' and status not in ('completed','cancelled')
                        and (me is null or has_perm('tasks.view_all') or in_my_scope(department_id) or assignee_user_id = me)),
    'issues_open', (select count(*) from issues where status in ('open','in_progress','escalated')),
    'issues_escalated', (select count(*) from issues where status = 'escalated'),
    'meeting_actions_open', (select count(*) from meeting_actions where status in ('open','in_progress') and (me is null or has_perm('internal.manage') or owner_user_id = me)),
    'decisions_pending', (select count(*) from decisions where status = 'pending'),
    'decisions_mine', (select count(*) from decisions where status = 'pending' and (decision_owner_user_id = me or (decision_owner_user_id is null and has_perm('decisions.decide')))),
    'decisions_overdue', (select count(*) from decisions where status = 'pending' and due_date < today),
    'change_requests_pending', (select count(*) from change_requests where approval_status = 'submitted'),
    'sops_review_overdue', (select count(*) from sop_documents where deleted_at is null and status in ('approved','published') and review_date < today)));
  return out;
end $$;

create or replace function public.can_see_entity(t text, i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case t
    when 'task' then can_see_task(i)
    when 'project' then can_see_project(i)
    when 'course' then can_see_course(i) or is_course_staff(i)
    when 'initiative' then can_see_initiative(i)
    when 'incident' then exists(select 1 from incidents x where x.id = i and (has_perm('incidents.view_restricted') or x.reported_by = auth.uid()
                               or x.responsible_user_id = auth.uid() or (not x.restricted_access and has_perm('safety.view'))))
    when 'expense' then exists(select 1 from expenses x where x.id = i and (has_perm('finance.view') or x.created_by = auth.uid()))
    when 'budget' then has_perm('finance.view')
    when 'internal_request' then exists(select 1 from internal_requests x where x.id = i and (has_perm('internal.manage') or x.requester_user_id = auth.uid()
                               or x.responsible_user_id = auth.uid() or in_my_scope(x.responsible_department_id) or in_my_scope(x.requesting_department_id)))
    when 'meeting' then has_ops_access()
    when 'sop' then has_ops_access()
    when 'deliverable' then exists(select 1 from development_deliverables x where x.id = i and can_see_initiative(x.initiative_id))
    else false end
$$;

-- ------------------------------------------------------------------ roles
update roles set name_ar = 'مدير التشغيل', name_en = 'Operations Director', description = 'رؤية شاملة للتشغيل واعتماداته' where key = 'ops_director';
update roles set name_ar = 'مدير إدارة / رئيس قسم', name_en = 'Directorate / Section Head', description = 'متابعة وإسناد مهام إدارته أو قسمه' where key = 'department_manager';
insert into roles(key, name_ar, name_en, description, is_system) values
  ('upper_management','الإدارة العليا','Upper Management','تُدخل طلبات التشغيل وتطّلع على أرقام التنفيذ',true)
on conflict (key) do nothing;
insert into role_permissions(role_id, permission_key)
select r.id, p from roles r, unnest(array['projects.view_all','projects.create','projects.edit','reports.view','reports.export']) p
 where r.key = 'upper_management' and not exists(select 1 from role_permissions x where x.role_id = r.id)
on conflict do nothing;

-- ------------------------------------------------------------------ the operating request
alter table projects add column if not exists requesting_entity text;
alter table projects add column if not exists program_type text;
alter table projects add column if not exists planned_participants int check (planned_participants is null or planned_participants >= 0);
alter table projects add column if not exists planned_cohorts int check (planned_cohorts is null or planned_cohorts >= 0);
alter table projects add column if not exists preferred_city text;
comment on column projects.requesting_entity is 'Entity the upper management contracted with (free text; the client registry lives upstream).';

-- rebuild projects_v and the column grants so the new columns are readable (money stays masked)
drop view if exists projects_v;
do $v$
declare cols text;
begin
  select string_agg(case when column_name in ('budget_amount','contract_value')
                         then format('case when has_perm(''finance.view'') then p.%1$I end as %1$I', column_name)
                         else 'p.' || quote_ident(column_name) end, ', ' order by ordinal_position)
    into cols from information_schema.columns where table_schema = 'public' and table_name = 'projects';
  execute format($q$
    create view projects_v with (security_barrier = true) as
    select %s, coalesce(p.requesting_entity, cl.name) as client_name, jt.name_ar as project_manager_role_name, u.full_name as project_manager_name,
      project_progress(p.id) as progress,
      (select count(*) from programs x where x.project_id = p.id and x.deleted_at is null) as programs_count,
      (select count(*) from courses x where x.project_id = p.id and x.deleted_at is null) as courses_count,
      (select count(*) from tasks x where x.project_id = p.id and x.deleted_at is null and x.status not in ('completed','cancelled')) as open_tasks,
      (select count(*) from tasks x where x.project_id = p.id and x.deleted_at is null and x.status not in ('completed','cancelled')
          and x.due_date < (now() at time zone 'Asia/Riyadh')::date) as overdue_tasks
    from projects p
    left join clients cl on cl.id = p.client_id
    left join job_titles jt on jt.id = p.project_manager_role_id
    left join profiles u on u.id = p.project_manager_user_id
    where p.deleted_at is null and auth.uid() is not null and can_see_project(p.id)$q$, cols);
  select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
   where table_schema = 'public' and table_name = 'projects' and column_name not in ('budget_amount','contract_value');
  execute 'revoke select on projects from anon, authenticated';
  execute format('grant select (%s) on projects to authenticated', cols);
end $v$;
revoke all on projects_v from anon;
grant select on projects_v to authenticated;

-- retire manager titles of the merged units (the office has one director, each section one head)
update job_titles j set is_active = false, is_manager = false
  from departments d where d.id = j.department_id
   and ((d.code = 'OPS' and j.name_ar in ('مدير التميز التشغيلي','مدير إداري')) or (d.code = 'PM' and j.name_ar = 'مدير الجودة'));
