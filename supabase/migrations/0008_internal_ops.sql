-- =====================================================================================================
-- OBKSA Operations — Phase 6: internal operations.
-- Development initiatives (9 areas) and their deliverables, SOP register, internal requests,
-- recurring task rules (with generation of the next occurrence), meetings and action items,
-- issues (blockers log), decisions, change requests.
-- Safe to re-run. Depends on 0004–0007.
-- =====================================================================================================

do $$
begin
  if not exists (select 1 from permissions where key = 'decisions.decide') then
    insert into permissions(key, module, action, description, sort_order) values
      ('decisions.decide','decisions','decide','اتخاذ القرارات المسجلة في سجل القرارات',830),
      ('sops.approve','sops','approve','اعتماد ونشر الإجراءات التشغيلية (SOP)',840)
    on conflict (key) do nothing;
    insert into role_permissions(role_id, permission_key)
    select r.id, p from roles r, unnest(case r.key
        when 'ops_director'    then array['decisions.decide','sops.approve']
        when 'quality_auditor' then array['sops.approve']
        else array[]::text[] end) p
    on conflict do nothing;
  end if;
  insert into role_permissions(role_id, permission_key)
  select r.id, p.key from roles r cross join permissions p where r.key = 'system_admin' on conflict do nothing;
end $$;

-- ------------------------------------------------------------------ development areas & initiatives
create table if not exists development_areas (
  code text primary key, name_ar text not null, name_en text not null, sort_order int not null default 0, is_active boolean not null default true
);
insert into development_areas(code, name_ar, name_en, sort_order) values
  ('PROCESS','تطوير العمليات والإجراءات','Process & SOP Development',1),
  ('PROGRAM','تطوير البرامج والأنشطة','Program & Activity Development',2),
  ('INSTRUCTOR','تطوير قدرات المدربين','Instructor Capability Development',3),
  ('SAFETY','تطوير نظام السلامة','Safety System Development',4),
  ('SITES','تطوير المواقع والطاقة الاستيعابية','Sites & Capacity Development',5),
  ('ASSETS','تطوير الأصول واللوجستيات','Assets & Logistics Development',6),
  ('QUALITY','الجودة والتحسين المستمر','Quality & Continuous Improvement',7),
  ('KPI','تطوير مؤشرات الأداء','Performance & KPI Development',8),
  ('TECH','التقنية والأتمتة','Technology & Automation',9)
on conflict (code) do nothing;

create table if not exists development_initiatives (
  id uuid primary key default gen_random_uuid(),
  initiative_code text unique,
  title text not null check (length(trim(title)) > 2),
  development_area text not null references development_areas(code),
  problem_statement text,
  objective text,
  expected_deliverable text,
  success_metrics text,
  sponsor_role_id uuid references job_titles(id) on delete set null,
  owner_role_id uuid references job_titles(id) on delete set null,
  owner_user_id uuid references profiles(id) on delete set null,
  department_id uuid references departments(id) on delete set null,
  start_date date, target_date date,
  priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
  status text not null default 'backlog' check (status in ('backlog','planned','in_progress','waiting','blocked','completed','cancelled')),
  progress_method text not null default 'tasks' check (progress_method in ('tasks','manual')),
  progress_percent int not null default 0 check (progress_percent between 0 and 100),
  blocker_description text,
  outcome text,
  notes text,
  completed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  deleted_at timestamptz,
  check (target_date is null or start_date is null or target_date >= start_date),
  check (status <> 'blocked' or coalesce(trim(blocker_description), '') <> '')
);

create table if not exists development_deliverables (
  id uuid primary key default gen_random_uuid(),
  initiative_id uuid not null references development_initiatives(id) on delete cascade,
  title text not null check (length(trim(title)) > 1),
  acceptance_criteria text,
  due_date date,
  status text not null default 'pending' check (status in ('pending','in_progress','submitted','approved','rejected','cancelled')),
  evidence_attachment_id uuid,
  evidence_note text,
  submitted_by uuid references profiles(id), submitted_at timestamptz,
  approved_by uuid references profiles(id), approved_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);

-- link the initiative FKs prepared in earlier phases
do $$
declare t text;
begin
  foreach t in array array['tasks','budgets','purchase_requests','financial_commitments','expenses'] loop
    if not exists (select 1 from pg_constraint where conname = t || '_dev_init_fk') then
      execute format('alter table %I add constraint %I foreign key (development_initiative_id) references development_initiatives(id) on delete restrict', t, t || '_dev_init_fk');
    end if;
  end loop;
end $$;
create index if not exists tasks_initiative_idx on tasks(development_initiative_id) where deleted_at is null;

create or replace function public.can_see_initiative(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_perm('development.view') or has_perm('development.manage')
      or exists(select 1 from development_initiatives d where d.id = i and (d.owner_user_id = auth.uid() or d.created_by = auth.uid()))
      or exists(select 1 from tasks t where t.development_initiative_id = i and t.deleted_at is null and t.assignee_user_id = auth.uid())
$$;

create or replace function public.initiative_progress(i uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case when d.progress_method = 'manual' then d.progress_percent
    else coalesce((select round(sum(t.weight * t.progress_percent) / nullif(sum(t.weight), 0), 1)
                     from tasks t where t.development_initiative_id = i and t.status <> 'cancelled' and t.deleted_at is null and t.parent_task_id is null), 0) end
  from development_initiatives d where d.id = i
$$;

create or replace function public.initiative_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare n_t int; n_d int;
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and not has_perm('development.manage') then
    -- the owner reports progress; structure stays with development managers
    if (to_jsonb(new) - array['status','progress_percent','blocker_description','outcome','notes','updated_at','updated_by','completed_at'])
       is distinct from (to_jsonb(old) - array['status','progress_percent','blocker_description','outcome','notes','updated_at','updated_by','completed_at']) then
      raise exception 'يمكن لمسؤول المبادرة تحديث الحالة والتقدم والملاحظات فقط';
    end if;
  end if;
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
    select count(*) into n_t from tasks where development_initiative_id = new.id and deleted_at is null and status not in ('completed','cancelled');
    select count(*) into n_d from development_deliverables where initiative_id = new.id and status not in ('approved','cancelled');
    if n_t + n_d > 0 then raise exception 'لا تكتمل المبادرة: % مهمة مفتوحة و% مخرج غير معتمد', n_t, n_d; end if;
    if coalesce(trim(new.outcome), '') = '' then raise exception 'سجّل النتيجة المتحققة قبل الإكمال'; end if;
    new.completed_at := now(); new.progress_percent := 100;
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  return new;
end $$;
drop trigger if exists initiative_before on development_initiatives;
create trigger initiative_before before insert or update on development_initiatives for each row execute function initiative_before();

create or replace function public.dev_deliverable_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status <> 'submitted') then
    new.submitted_by := auth.uid(); new.submitted_at := now();
  end if;
  if new.status in ('approved','rejected') and (tg_op = 'INSERT' or old.status <> new.status) then
    if auth.uid() is not null and not has_perm('development.manage') then raise exception 'اعتماد مخرجات التطوير يتطلب صلاحية إدارة التطوير'; end if;
    if auth.uid() is not null and auth.uid() = new.submitted_by then raise exception 'لا يمكن اعتماد مخرج قدّمته بنفسك'; end if;
    if new.status = 'approved' then new.approved_by := auth.uid(); new.approved_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists dev_deliverable_before on development_deliverables;
create trigger dev_deliverable_before before insert or update on development_deliverables for each row execute function dev_deliverable_before();

-- ------------------------------------------------------------------ SOP register
create table if not exists sop_documents (
  id uuid primary key default gen_random_uuid(),
  document_code text unique,
  title text not null check (length(trim(title)) > 2),
  category text not null default 'operations' check (category in ('operations','safety','programs','logistics','finance','hr','quality','other')),
  version text not null default '1.0',
  summary text,
  document_url text check (document_url is null or document_url ~* '^https://'),
  file_attachment_id uuid,
  owner_department_id uuid references departments(id) on delete set null,
  owner_role_id uuid references job_titles(id) on delete set null,
  initiative_id uuid references development_initiatives(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','under_review','approved','published','obsolete')),
  effective_date date, review_date date,
  approved_by uuid references profiles(id), approved_at timestamptz,
  supersedes_id uuid references sop_documents(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  deleted_at timestamptz
);

create or replace function public.sop_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.status in ('approved','published') and new.status = old.status
     and (to_jsonb(new) - array['updated_at','updated_by','review_date','deleted_at']) is distinct from (to_jsonb(old) - array['updated_at','updated_by','review_date','deleted_at']) then
    raise exception 'الإجراء المعتمد لا يُعدَّل؛ أنشئ إصدارًا جديدًا';
  end if;
  if new.status in ('approved','published') and (tg_op = 'INSERT' or old.status not in ('approved','published')) then
    if auth.uid() is not null and not has_perm('sops.approve') then raise exception 'اعتماد الإجراءات يتطلب صلاحية اعتماد SOP'; end if;
    if auth.uid() is not null and auth.uid() = new.created_by then raise exception 'لا يمكن اعتماد إجراء أعددته بنفسك'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if tg_op = 'UPDATE' and old.status <> 'approved' then raise exception 'يُنشر الإجراء بعد اعتماده'; end if;
    new.effective_date := coalesce(new.effective_date, current_date);
  end if;
  return new;
end $$;
drop trigger if exists sop_before on sop_documents;
create trigger sop_before before insert or update on sop_documents for each row execute function sop_before();

-- publishing a new version makes the one it supersedes obsolete
create or replace function public.sop_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and old.status <> 'published' and new.supersedes_id is not null then
    update sop_documents set status = 'obsolete' where id = new.supersedes_id and status <> 'obsolete';
  end if;
  return null;
end $$;
drop trigger if exists sop_after on sop_documents;
create trigger sop_after after update of status on sop_documents for each row execute function sop_after();

-- ------------------------------------------------------------------ internal requests
create table if not exists internal_requests (
  id uuid primary key default gen_random_uuid(),
  request_code text unique,
  title text not null check (length(trim(title)) > 2),
  description text,
  request_type text not null default 'support' check (request_type in ('support','procurement','maintenance','hr','it','facilities','information','other')),
  requesting_department_id uuid references departments(id) on delete set null,
  responsible_department_id uuid not null references departments(id) on delete restrict,
  responsible_role_id uuid references job_titles(id) on delete set null,
  responsible_user_id uuid references profiles(id) on delete set null,
  requester_user_id uuid references profiles(id) default auth.uid(),
  priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
  status text not null default 'new' check (status in ('new','accepted','in_progress','waiting','completed','rejected','cancelled')),
  due_date date,
  resolution text,
  linked_initiative_id uuid references development_initiatives(id) on delete set null,
  linked_project_id uuid references projects(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create index if not exists ir_resp_idx on internal_requests(responsible_department_id, status);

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
               or old.responsible_department_id = my_department(), false);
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
drop trigger if exists internal_request_before on internal_requests;
create trigger internal_request_before before insert or update on internal_requests for each row execute function internal_request_before();

create or replace function public.internal_request_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform notify_users(coalesce(array[new.responsible_user_id], '{}') || coalesce((select array_agg(p.id) from departments d join profiles p on p.job_title_id = d.manager_role_id where d.id = new.responsible_department_id), '{}'),
      'ops_request', 'طلب داخلي جديد ' || new.request_code || ': ' || new.title, new.description, '/ops/internal?tab=requests', 'ir:' || new.id);
  elsif new.status <> old.status then
    perform notify_users(array[new.requester_user_id], 'ops_request', 'تحديث طلبك ' || new.request_code || ': ' || new.status,
      coalesce(new.resolution, new.title), '/ops/internal?tab=requests', 'ir:' || new.id || ':' || new.status);
  end if;
  if tg_op = 'UPDATE' and new.responsible_user_id is distinct from old.responsible_user_id and new.responsible_user_id is not null then
    perform notify_users(array[new.responsible_user_id], 'ops_request', 'أُسند إليك الطلب ' || new.request_code, new.title, '/ops/internal?tab=requests', 'ir-as:' || new.id || ':' || new.responsible_user_id);
  end if;
  return null;
end $$;
drop trigger if exists internal_request_after on internal_requests;
create trigger internal_request_after after insert or update on internal_requests for each row execute function internal_request_after();

-- ------------------------------------------------------------------ recurring task rules
alter table tasks add column if not exists recurring_rule_id uuid;
create table if not exists recurring_task_rules (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 2),
  description text,
  frequency text not null check (frequency in ('daily','weekly','monthly','quarterly','yearly')),
  interval_count int not null default 1 check (interval_count between 1 and 12),
  start_date date not null,
  end_date date,
  lead_days int not null default 7 check (lead_days between 0 and 90),
  department_id uuid not null references departments(id) on delete restrict,
  responsible_role_id uuid references job_titles(id) on delete set null,
  assignee_user_id uuid references profiles(id) on delete set null,
  task_template_id uuid references task_templates(id) on delete set null,
  initiative_id uuid references development_initiatives(id) on delete set null,
  priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
  is_active boolean not null default true,
  last_generated_due date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (end_date is null or end_date >= start_date)
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_recurring_fk') then
    alter table tasks add constraint tasks_recurring_fk foreign key (recurring_rule_id) references recurring_task_rules(id) on delete set null;
  end if;
end $$;
create unique index if not exists tasks_recurring_due_uq on tasks(recurring_rule_id, due_date) where recurring_rule_id is not null;

-- next occurrence strictly after p_after (or the start date itself when nothing generated yet)
create or replace function public.next_occurrence(r recurring_task_rules, p_after date) returns date
language plpgsql immutable as $$
declare step interval; d date := r.start_date; n int := 0;
begin
  step := case r.frequency when 'daily' then make_interval(days => r.interval_count) when 'weekly' then make_interval(weeks => r.interval_count)
               when 'monthly' then make_interval(months => r.interval_count) when 'quarterly' then make_interval(months => 3 * r.interval_count)
               else make_interval(years => r.interval_count) end;
  if p_after is null then return r.start_date; end if;
  -- months/years: always step from the start date so day-of-month is preserved
  while d <= p_after and n < 5000 loop
    n := n + 1;
    d := (r.start_date + step * n)::date;
  end loop;
  return d;
end $$;

-- Generate tasks for every active rule whose next due date falls within its lead window (up to p_until).
create or replace function public.recurring_generate(p_rule uuid, p_until date) returns int
language plpgsql security definer set search_path = public as $$
declare r recurring_task_rules%rowtype; due date; today date := (now() at time zone 'Asia/Riyadh')::date; made int := 0; tid uuid;
begin
  for r in select * from recurring_task_rules where is_active and (p_rule is null or id = p_rule) loop
    loop
      due := next_occurrence(r, r.last_generated_due);
      exit when due is null or (r.end_date is not null and due > r.end_date) or due > coalesce(p_until, today + r.lead_days);
      insert into tasks(title, description, workstream, development_initiative_id, department_id, responsible_role_id, assignee_user_id, priority,
                        start_date, due_date, recurring_rule_id, template_id, created_by)
      values (r.title, r.description, case when r.initiative_id is null then 'internal_task' else 'internal_development' end, r.initiative_id,
              r.department_id, r.responsible_role_id, r.assignee_user_id, r.priority, greatest(due - r.lead_days, r.start_date), due, r.id, null, r.created_by)
      on conflict do nothing returning id into tid;
      update recurring_task_rules set last_generated_due = due where id = r.id;
      r.last_generated_due := due;
      if tid is not null then
        made := made + 1;
        perform notify_users(array[r.assignee_user_id], 'ops_recurring', 'مهمة دورية: ' || r.title, 'الاستحقاق ' || due, '/ops/task?id=' || tid, 'rec:' || tid);
      end if;
    end loop;
  end loop;
  return made;
end $$;
revoke execute on function public.recurring_generate(uuid, date) from public, anon, authenticated;

create or replace function public.generate_recurring_tasks(p_rule uuid default null, p_until date default null) returns int
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not has_perm('internal.manage') then raise exception 'توليد المهام الدورية يتطلب صلاحية الأعمال الداخلية'; end if;
  return recurring_generate(p_rule, p_until);
end $$;
revoke execute on function public.generate_recurring_tasks(uuid, date) from anon;

-- completing a recurring task immediately creates the next occurrence
create or replace function public.recurring_task_done() returns trigger
language plpgsql security definer set search_path = public as $$
declare r recurring_task_rules%rowtype;
begin
  if new.recurring_rule_id is not null and new.status = 'completed' and old.status <> 'completed' then
    select * into r from recurring_task_rules where id = new.recurring_rule_id and is_active;
    if found and not exists(select 1 from tasks t where t.recurring_rule_id = r.id and t.due_date > new.due_date and t.deleted_at is null) then
      perform recurring_generate(r.id, next_occurrence(r, greatest(r.last_generated_due, new.due_date)));
    end if;
  end if;
  return null;
end $$;
drop trigger if exists recurring_task_done on tasks;
create trigger recurring_task_done after update of status on tasks for each row execute function recurring_task_done();

create or replace view recurring_rules_v with (security_invoker = true) as
select r.*, next_occurrence(r, r.last_generated_due) as next_due,
  (select count(*) from tasks t where t.recurring_rule_id = r.id and t.deleted_at is null) as generated_count,
  (select count(*) from tasks t where t.recurring_rule_id = r.id and t.deleted_at is null and t.status not in ('completed','cancelled')) as open_count
from recurring_task_rules r;

-- ------------------------------------------------------------------ meetings & action items
create table if not exists meetings (
  id uuid primary key default gen_random_uuid(),
  meeting_code text unique,
  title text not null check (length(trim(title)) > 2),
  meeting_type text not null default 'weekly_ops' check (meeting_type in ('weekly_ops','project','course','safety','development','management','other')),
  meeting_date timestamptz not null,
  organizer_role_id uuid references job_titles(id) on delete set null,
  organizer_user_id uuid references profiles(id) default auth.uid(),
  department_id uuid references departments(id) on delete set null,
  project_id uuid references projects(id) on delete set null,
  course_id uuid references courses(id) on delete set null,
  initiative_id uuid references development_initiatives(id) on delete set null,
  attendees text,
  agenda text,
  minutes text,
  status text not null default 'scheduled' check (status in ('scheduled','held','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (status <> 'held' or coalesce(trim(minutes), '') <> '')
);

create table if not exists meeting_actions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  action_title text not null check (length(trim(action_title)) > 2),
  owner_role_id uuid references job_titles(id) on delete set null,
  owner_user_id uuid references profiles(id) on delete set null,
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','done','cancelled')),
  task_id uuid references tasks(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);

create or replace function public.meeting_action_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.owner_user_id is not null and (tg_op = 'INSERT' or new.owner_user_id is distinct from old.owner_user_id) then
    perform notify_users(array[new.owner_user_id], 'ops_meeting_action', 'إجراء من اجتماع: ' || new.action_title, 'الاستحقاق ' || coalesce(new.due_date::text, '—'),
      '/ops/meeting?id=' || new.meeting_id, 'ma:' || new.id || ':' || new.owner_user_id);
  end if;
  return null;
end $$;
drop trigger if exists meeting_action_after on meeting_actions;
create trigger meeting_action_after after insert or update of owner_user_id on meeting_actions for each row execute function meeting_action_after();

-- Turn an action item into a tracked task (internal, or delivery when the meeting is about a project).
create or replace function public.meeting_action_to_task(p_action uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare a meeting_actions%rowtype; m meetings%rowtype; tid uuid; dep uuid;
begin
  select * into a from meeting_actions where id = p_action;
  if not found then raise exception 'الإجراء غير موجود'; end if;
  if a.task_id is not null then return a.task_id; end if;
  select * into m from meetings where id = a.meeting_id;
  if auth.uid() is not null and not (has_perm('tasks.create') and (has_perm('internal.manage') or m.organizer_user_id = auth.uid())) then
    raise exception 'تحويل الإجراء إلى مهمة يتطلب صلاحية إنشاء المهام';
  end if;
  dep := coalesce((select department_id from job_titles where id = a.owner_role_id), (select department_id from profiles where id = a.owner_user_id), m.department_id);
  insert into tasks(title, description, workstream, project_id, course_id, development_initiative_id, department_id, responsible_role_id, assignee_user_id, due_date)
  values (a.action_title, 'من اجتماع ' || m.meeting_code || ': ' || m.title,
          case when m.project_id is not null then 'delivery' when m.initiative_id is not null then 'internal_development' else 'internal_task' end,
          m.project_id, case when m.project_id is not null then m.course_id end, case when m.project_id is null then m.initiative_id end,
          dep, a.owner_role_id, a.owner_user_id, a.due_date)
  returning id into tid;
  update meeting_actions set task_id = tid where id = a.id;
  return tid;
end $$;
revoke execute on function public.meeting_action_to_task(uuid) from anon;

-- keep the action item in step with its task
create or replace function public.meeting_action_task_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    update meeting_actions set status = case new.status when 'completed' then 'done' when 'cancelled' then 'cancelled' when 'not_started' then 'open' else 'in_progress' end
     where task_id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists meeting_action_task_sync on tasks;
create trigger meeting_action_task_sync after update of status on tasks for each row execute function meeting_action_task_sync();

-- ------------------------------------------------------------------ issues (blockers log)
create table if not exists issues (
  id uuid primary key default gen_random_uuid(),
  issue_code text unique,
  title text not null check (length(trim(title)) > 2),
  description text,
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  category text not null default 'operations' check (category in ('operations','resources','client','safety','finance','schedule','technical','other')),
  project_id uuid references projects(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  development_initiative_id uuid references development_initiatives(id) on delete cascade,
  owner_role_id uuid references job_titles(id) on delete set null,
  owner_user_id uuid references profiles(id) on delete set null,
  status text not null default 'open' check (status in ('open','in_progress','escalated','resolved','closed')),
  raised_by uuid references profiles(id) default auth.uid(),
  raised_at timestamptz not null default now(),
  due_date date,
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create index if not exists issues_status_idx on issues(status, severity);

create or replace function public.issue_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.course_id is not null then select project_id into new.project_id from courses where id = new.course_id; end if;
  if new.status in ('resolved','closed') and (tg_op = 'INSERT' or old.status not in ('resolved','closed')) then
    if coalesce(trim(new.resolution), '') = '' then raise exception 'سجّل طريقة حل العائق'; end if;
    new.resolved_at := now();
  elsif new.status not in ('resolved','closed') then new.resolved_at := null; end if;
  return new;
end $$;
drop trigger if exists issue_before on issues;
create trigger issue_before before insert or update on issues for each row execute function issue_before();

create or replace function public.issue_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.owner_user_id is not null and (tg_op = 'INSERT' or new.owner_user_id is distinct from old.owner_user_id) then
    perform notify_users(array[new.owner_user_id], 'ops_issue', 'عائق مسند إليك: ' || new.title, new.description, '/ops/internal?tab=issues', 'iss:' || new.id || ':' || new.owner_user_id);
  end if;
  if new.status = 'escalated' and (tg_op = 'INSERT' or old.status <> 'escalated') then
    perform notify_users((select array_agg(u) from users_with_perm('decisions.decide') u) || (select array_agg(project_manager_user_id) from projects where id = new.project_id),
      'ops_issue', 'تصعيد عائق: ' || new.title, new.description, '/ops/internal?tab=issues', 'iss-esc:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists issue_after on issues;
create trigger issue_after after insert or update on issues for each row execute function issue_after();

-- ------------------------------------------------------------------ decisions
create table if not exists decisions (
  id uuid primary key default gen_random_uuid(),
  decision_code text unique,
  title text not null check (length(trim(title)) > 2),
  description text,
  decision_type text not null default 'operational' check (decision_type in ('operational','financial','safety','strategic','program','staffing','other')),
  related_entity_type text not null default 'none' check (related_entity_type in ('none','project','course','initiative','meeting','issue')),
  related_entity_id uuid,
  requested_by uuid references profiles(id) default auth.uid(),
  decision_owner_role_id uuid references job_titles(id) on delete set null,
  decision_owner_user_id uuid references profiles(id) on delete set null,
  due_date date,
  status text not null default 'pending' check (status in ('pending','approved','rejected','deferred','cancelled')),
  decision text,
  rationale text,
  decided_by uuid references profiles(id), decided_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (related_entity_type = 'none' or related_entity_id is not null)
);
create index if not exists decisions_rel_idx on decisions(related_entity_type, related_entity_id);

create or replace function public.decision_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.status := 'pending'; new.requested_by := coalesce(auth.uid(), new.requested_by); end if;
  if tg_op = 'UPDATE' and old.status in ('approved','rejected') and auth.uid() is not null
     and (to_jsonb(new) - array['updated_at','updated_by']) is distinct from (to_jsonb(old) - array['updated_at','updated_by']) then
    raise exception 'القرار المتخذ لا يُعدَّل؛ سجّل قرارًا جديدًا';
  end if;
  if new.status in ('approved','rejected','deferred') and (tg_op = 'INSERT' or old.status <> new.status) then
    if auth.uid() is not null and not coalesce(has_perm('decisions.decide') or new.decision_owner_user_id = auth.uid(), false) then
      raise exception 'اتخاذ القرار لصاحب القرار أو لمن يملك صلاحية القرارات';
    end if;
    if coalesce(trim(new.rationale), '') = '' or (new.status <> 'deferred' and coalesce(trim(new.decision), '') = '') then
      raise exception 'سجّل القرار والمبرر';
    end if;
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  return new;
end $$;
drop trigger if exists decision_before on decisions;
create trigger decision_before before insert or update on decisions for each row execute function decision_before();

create or replace function public.decision_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform notify_users(case when new.decision_owner_user_id is not null then array[new.decision_owner_user_id] else (select array_agg(u) from users_with_perm('decisions.decide') u) end,
      'ops_decision', 'قرار مطلوب: ' || new.title, new.description, '/ops/internal?tab=decisions', 'dec:' || new.id);
  elsif new.status <> old.status and new.status in ('approved','rejected','deferred') then
    perform notify_users(array[new.requested_by], 'ops_decision', 'صدر القرار: ' || new.title, coalesce(new.decision, new.rationale), '/ops/internal?tab=decisions', 'dec:' || new.id || ':' || new.status);
  end if;
  return null;
end $$;
drop trigger if exists decision_after on decisions;
create trigger decision_after after insert or update of status on decisions for each row execute function decision_after();

-- ------------------------------------------------------------------ change requests
create table if not exists change_requests (
  id uuid primary key default gen_random_uuid(),
  change_code text unique,
  project_id uuid not null references projects(id) on delete cascade,
  course_id uuid references courses(id) on delete set null,
  requested_change text not null check (length(trim(requested_change)) > 4),
  reason text,
  impact_scope text, impact_schedule text,
  impact_budget numeric(14,2),
  impact_safety text,
  requested_by uuid references profiles(id) default auth.uid(),
  approval_status text not null default 'draft' check (approval_status in ('draft','submitted','approved','rejected','implemented','cancelled')),
  approved_by uuid references profiles(id), approved_at timestamptz,
  decision_notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);

create or replace function public.change_request_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.requested_by := coalesce(auth.uid(), new.requested_by);
    if new.approval_status not in ('draft','submitted') then new.approval_status := 'draft'; end if;
  end if;
  if new.course_id is not null and new.project_id is null then select project_id into new.project_id from courses where id = new.course_id; end if;
  if tg_op = 'UPDATE' and old.approval_status in ('approved','rejected','implemented') and new.approval_status = old.approval_status and auth.uid() is not null
     and (to_jsonb(new) - array['updated_at','updated_by']) is distinct from (to_jsonb(old) - array['updated_at','updated_by']) then
    raise exception 'طلب التغيير المعتمد لا يُعدَّل';
  end if;
  if new.approval_status in ('approved','rejected') and (tg_op = 'INSERT' or old.approval_status <> new.approval_status) then
    if tg_op = 'UPDATE' and old.approval_status <> 'submitted' then raise exception 'الاعتماد يكون للطلب المقدم فقط'; end if;
    if auth.uid() is not null and not has_perm('projects.approve') then raise exception 'اعتماد طلب التغيير يتطلب صلاحية اعتماد المشاريع'; end if;
    if auth.uid() is not null and auth.uid() = new.requested_by then raise exception 'لا يمكن اعتماد طلب تغيير قدمته بنفسك'; end if;
    if coalesce(trim(new.decision_notes), '') = '' then raise exception 'سجّل ملاحظات القرار'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  end if;
  if new.approval_status = 'implemented' and (tg_op = 'INSERT' or old.approval_status <> 'approved') and (tg_op = 'INSERT' or old.approval_status <> 'implemented') then
    raise exception 'يُنفذ طلب التغيير بعد اعتماده';
  end if;
  return new;
end $$;
drop trigger if exists change_request_before on change_requests;
create trigger change_request_before before insert or update on change_requests for each row execute function change_request_before();

-- ------------------------------------------------------------------ codes, touch, audit
create or replace function public.ops_codes_internal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'development_initiatives' then
    if new.initiative_code is null then new.initiative_code := next_code('DI'); end if;
  elsif tg_table_name = 'sop_documents' then
    if new.document_code is null then new.document_code := next_code('SOP'); end if;
  elsif tg_table_name = 'internal_requests' then
    if new.request_code is null then new.request_code := next_code('IR'); end if;
  elsif tg_table_name = 'meetings' then
    if new.meeting_code is null then new.meeting_code := next_code('M'); end if;
  elsif tg_table_name = 'issues' then
    if new.issue_code is null then new.issue_code := next_code('ISS'); end if;
  elsif tg_table_name = 'decisions' then
    if new.decision_code is null then new.decision_code := next_code('D'); end if;
  elsif tg_table_name = 'change_requests' then
    if new.change_code is null then new.change_code := next_code('CR'); end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['development_initiatives','sop_documents','internal_requests','meetings','issues','decisions','change_requests'] loop
    execute format('drop trigger if exists codes_i_%1$s on %1$s', t);
    execute format('create trigger codes_i_%1$s before insert on %1$s for each row execute function ops_codes_internal()', t);
  end loop;
  foreach t in array array['development_initiatives','development_deliverables','sop_documents','internal_requests','recurring_task_rules','meetings',
                           'meeting_actions','issues','decisions','change_requests'] loop
    execute format('drop trigger if exists touch_%1$s on %1$s', t);
    execute format('create trigger touch_%1$s before update on %1$s for each row execute function touch_row()', t);
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_row()', t);
    execute format('alter table %I enable row level security', t);
  end loop;
  alter table development_areas enable row level security;
end $$;

-- ------------------------------------------------------------------ views
create or replace view initiatives_v with (security_invoker = true) as
select d.*, a.name_ar as area_name,
  initiative_progress(d.id) as progress,
  (select count(*) from tasks t where t.development_initiative_id = d.id and t.deleted_at is null) as task_count,
  (select count(*) from tasks t where t.development_initiative_id = d.id and t.deleted_at is null and t.status not in ('completed','cancelled')) as open_tasks,
  (select count(*) from tasks t where t.development_initiative_id = d.id and t.deleted_at is null and t.status not in ('completed','cancelled')
     and t.due_date < (now() at time zone 'Asia/Riyadh')::date) as overdue_tasks,
  (select count(*) from development_deliverables x where x.initiative_id = d.id) as deliverables,
  (select count(*) from development_deliverables x where x.initiative_id = d.id and x.status = 'approved') as deliverables_approved,
  (select count(*) from issues i where i.development_initiative_id = d.id and i.status not in ('resolved','closed')) as open_issues,
  (d.target_date is not null and d.target_date < (now() at time zone 'Asia/Riyadh')::date and d.status not in ('completed','cancelled')) as is_overdue
from development_initiatives d join development_areas a on a.code = d.development_area
where d.deleted_at is null;

create or replace view sop_register_v with (security_invoker = true) as
select s.*, (s.review_date is not null and s.review_date < (now() at time zone 'Asia/Riyadh')::date and s.status in ('approved','published')) as review_overdue
from sop_documents s where s.deleted_at is null;

-- tasks_v gains the recurring rule column and the initiative code
drop view if exists tasks_v;
create view tasks_v with (security_invoker = true) as
select t.*,
  (t.due_date is not null and t.due_date < (now() at time zone 'Asia/Riyadh')::date and t.status not in ('completed','cancelled')) as is_overdue,
  p.project_code, p.project_name, pg.program_code, pg.name as program_name, c.course_code, c.name as course_name,
  d.name_ar as department_name, jt.name_ar as responsible_role_name, u.full_name as assignee_name,
  di.initiative_code, di.title as initiative_title
from tasks t
left join projects p on p.id = t.project_id
left join programs pg on pg.id = t.program_id
left join courses c on c.id = t.course_id
left join departments d on d.id = t.department_id
left join job_titles jt on jt.id = t.responsible_role_id
left join profiles u on u.id = t.assignee_user_id
left join development_initiatives di on di.id = t.development_initiative_id
where t.deleted_at is null;
grant select on tasks_v to authenticated;
revoke all on tasks_v from anon;

grant select on initiatives_v, sop_register_v, recurring_rules_v to authenticated;
revoke all on initiatives_v, sop_register_v, recurring_rules_v from anon;

-- ------------------------------------------------------------------ tasks visibility (row-based, so RETURNING after insert works) + initiatives
create or replace function public.can_see_task(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from tasks x where x.id = t and (
      has_perm('tasks.view_all') or x.assignee_user_id = auth.uid() or x.created_by = auth.uid()
      or (has_perm('tasks.view_department') and x.department_id = my_department())
      or (x.project_id is not null and exists(select 1 from projects p where p.id = x.project_id and p.project_manager_user_id = auth.uid()))
      or (x.development_initiative_id is not null and (has_perm('development.view') or has_perm('development.manage')))
      or exists(select 1 from task_assignments a where a.task_id = x.id and a.assigned_user_id = auth.uid() and a.status = 'active')))
$$;
drop policy if exists tasks_read on tasks;
create policy tasks_read on tasks for select to authenticated using (deleted_at is null and (
  has_perm('tasks.view_all') or assignee_user_id = auth.uid() or created_by = auth.uid()
  or (has_perm('tasks.view_department') and department_id = my_department())
  or (project_id is not null and exists(select 1 from projects p where p.id = project_id and p.project_manager_user_id = auth.uid()))
  or (development_initiative_id is not null and (has_perm('development.view') or has_perm('development.manage')))
  or exists(select 1 from task_assignments a where a.task_id = tasks.id and a.assigned_user_id = auth.uid() and a.status = 'active')));
drop policy if exists tasks_ins on tasks;
create policy tasks_ins on tasks for insert to authenticated with check (
  has_perm('tasks.create') and (project_id is null or can_see_project(project_id) or has_perm('projects.view_all'))
  and (development_initiative_id is null or has_perm('development.manage') or can_see_initiative(development_initiative_id)));

-- ------------------------------------------------------------------ RLS
drop policy if exists da_read on development_areas;
drop policy if exists da_write on development_areas;
create policy da_read on development_areas for select to authenticated using (true);
create policy da_write on development_areas for all to authenticated using (has_perm('development.manage')) with check (has_perm('development.manage'));

drop policy if exists di_read on development_initiatives;
drop policy if exists di_ins on development_initiatives;
drop policy if exists di_upd on development_initiatives;
create policy di_read on development_initiatives for select to authenticated
  using (deleted_at is null and (has_perm('development.view') or has_perm('development.manage') or owner_user_id = auth.uid() or created_by = auth.uid()
         or exists(select 1 from tasks t where t.development_initiative_id = development_initiatives.id and t.assignee_user_id = auth.uid() and t.deleted_at is null)));
create policy di_ins on development_initiatives for insert to authenticated with check (has_perm('development.manage'));
create policy di_upd on development_initiatives for update to authenticated using (has_perm('development.manage') or owner_user_id = auth.uid());

drop policy if exists dd_read on development_deliverables;
drop policy if exists dd_write on development_deliverables;
drop policy if exists dd_upd on development_deliverables;
create policy dd_read on development_deliverables for select to authenticated using (can_see_initiative(initiative_id));
create policy dd_write on development_deliverables for insert to authenticated with check (has_perm('development.manage'));
create policy dd_upd on development_deliverables for update to authenticated
  using (has_perm('development.manage') or exists(select 1 from development_initiatives d where d.id = initiative_id and d.owner_user_id = auth.uid()));
drop policy if exists dd_del on development_deliverables;
create policy dd_del on development_deliverables for delete to authenticated using (has_perm('development.manage') and status in ('pending','cancelled'));

drop policy if exists sop_read on sop_documents;
drop policy if exists sop_ins on sop_documents;
drop policy if exists sop_upd on sop_documents;
create policy sop_read on sop_documents for select to authenticated
  using (deleted_at is null and has_ops_access() and (status in ('published','obsolete') or has_perm('development.manage') or has_perm('sops.approve')
         or owner_department_id = my_department() or created_by = auth.uid()));
create policy sop_ins on sop_documents for insert to authenticated with check (has_perm('development.manage') or has_perm('internal.manage'));
create policy sop_upd on sop_documents for update to authenticated using (has_perm('development.manage') or has_perm('sops.approve') or created_by = auth.uid());

drop policy if exists ir_read on internal_requests;
drop policy if exists ir_ins on internal_requests;
drop policy if exists ir_upd on internal_requests;
drop policy if exists ir_del on internal_requests;
create policy ir_read on internal_requests for select to authenticated
  using (has_perm('internal.manage') or requester_user_id = auth.uid() or responsible_user_id = auth.uid()
         or responsible_department_id = my_department() or requesting_department_id = my_department());
create policy ir_ins on internal_requests for insert to authenticated with check (has_ops_access());
create policy ir_upd on internal_requests for update to authenticated
  using (has_perm('internal.manage') or requester_user_id = auth.uid() or responsible_user_id = auth.uid() or responsible_department_id = my_department());
create policy ir_del on internal_requests for delete to authenticated using (requester_user_id = auth.uid() and status = 'new');

drop policy if exists rr_read on recurring_task_rules;
drop policy if exists rr_write on recurring_task_rules;
create policy rr_read on recurring_task_rules for select to authenticated
  using (has_perm('internal.manage') or department_id = my_department() or assignee_user_id = auth.uid());
create policy rr_write on recurring_task_rules for all to authenticated using (has_perm('internal.manage')) with check (has_perm('internal.manage'));

drop policy if exists mt_read on meetings;
drop policy if exists mt_ins on meetings;
drop policy if exists mt_upd on meetings;
drop policy if exists mt_del on meetings;
create policy mt_read on meetings for select to authenticated using (has_ops_access());
create policy mt_ins on meetings for insert to authenticated with check (has_ops_access());
create policy mt_upd on meetings for update to authenticated using (has_perm('internal.manage') or organizer_user_id = auth.uid() or created_by = auth.uid());
create policy mt_del on meetings for delete to authenticated using ((has_perm('internal.manage') or created_by = auth.uid()) and status = 'scheduled');

drop policy if exists ma_read on meeting_actions;
drop policy if exists ma_write on meeting_actions;
drop policy if exists ma_upd on meeting_actions;
create policy ma_read on meeting_actions for select to authenticated using (has_ops_access() or owner_user_id = auth.uid());
create policy ma_write on meeting_actions for insert to authenticated
  with check (has_perm('internal.manage') or exists(select 1 from meetings m where m.id = meeting_id and (m.organizer_user_id = auth.uid() or m.created_by = auth.uid())));
create policy ma_upd on meeting_actions for update to authenticated
  using (has_perm('internal.manage') or owner_user_id = auth.uid() or exists(select 1 from meetings m where m.id = meeting_id and (m.organizer_user_id = auth.uid() or m.created_by = auth.uid())));
drop policy if exists ma_del on meeting_actions;
create policy ma_del on meeting_actions for delete to authenticated
  using (task_id is null and (has_perm('internal.manage') or exists(select 1 from meetings m where m.id = meeting_id and m.organizer_user_id = auth.uid())));

drop policy if exists is_read on issues;
drop policy if exists is_ins on issues;
drop policy if exists is_upd on issues;
create policy is_read on issues for select to authenticated using (
  has_perm('internal.manage') or owner_user_id = auth.uid() or raised_by = auth.uid()
  or (project_id is not null and can_see_project(project_id)) or (course_id is not null and can_see_course(course_id))
  or (development_initiative_id is not null and can_see_initiative(development_initiative_id))
  or (project_id is null and course_id is null and development_initiative_id is null and has_ops_access()));
create policy is_ins on issues for insert to authenticated with check (has_ops_access());
create policy is_upd on issues for update to authenticated using (
  has_perm('internal.manage') or owner_user_id = auth.uid() or raised_by = auth.uid()
  or (project_id is not null and has_perm('projects.edit') and can_see_project(project_id)));

drop policy if exists dc_read on decisions;
drop policy if exists dc_ins on decisions;
drop policy if exists dc_upd on decisions;
create policy dc_read on decisions for select to authenticated using (has_ops_access());
create policy dc_ins on decisions for insert to authenticated with check (has_ops_access());
create policy dc_upd on decisions for update to authenticated
  using (has_perm('decisions.decide') or decision_owner_user_id = auth.uid() or (requested_by = auth.uid() and status = 'pending'));

drop policy if exists cr_read on change_requests;
drop policy if exists cr_ins on change_requests;
drop policy if exists cr_upd on change_requests;
create policy cr_read on change_requests for select to authenticated using (can_see_project(project_id) or requested_by = auth.uid());
create policy cr_ins on change_requests for insert to authenticated with check (has_ops_access() and can_see_project(project_id));
create policy cr_upd on change_requests for update to authenticated
  using (has_perm('projects.approve') or has_perm('projects.edit') or (requested_by = auth.uid() and approval_status in ('draft','rejected')));
