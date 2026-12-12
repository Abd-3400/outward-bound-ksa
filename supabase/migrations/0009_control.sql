-- =====================================================================================================
-- OBKSA Operations — Phase 7: control & hardening.
-- Control summary for the dashboard, configurable notification rules with a daily scan (pg_cron),
-- saved views, attachments (private storage, type/size checks), API rate limits, import log.
-- Safe to re-run. Depends on 0004–0008.
-- =====================================================================================================

-- ------------------------------------------------------------------ control summary (permission-aware)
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
                        and (me is null or has_perm('internal.manage') or responsible_department_id = dep or responsible_user_id = me)),
    'requests_overdue', (select count(*) from internal_requests where status in ('new','accepted','in_progress','waiting') and due_date < today
                        and (me is null or has_perm('internal.manage') or responsible_department_id = dep or responsible_user_id = me)),
    'internal_tasks_open', (select count(*) from tasks where deleted_at is null and workstream = 'internal_task' and status not in ('completed','cancelled')
                        and (me is null or has_perm('tasks.view_all') or department_id = dep or assignee_user_id = me)),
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
revoke execute on function public.ops_control_summary() from anon;

-- ------------------------------------------------------------------ notification rules + scan
create table if not exists notification_rules (
  key text primary key,
  name_ar text not null, name_en text not null, description text,
  enabled boolean not null default true,
  days_before int check (days_before is null or days_before between 0 and 60),
  weekday int check (weekday is null or weekday between 0 and 6),   -- 0 = Sunday (Riyadh)
  channel text not null default 'in_app' check (channel = 'in_app'),  -- no external channel without a real integration
  last_run_at timestamptz, last_run_count int,
  updated_at timestamptz not null default now(), updated_by uuid references profiles(id)
);
insert into notification_rules(key, name_ar, name_en, description, days_before, weekday) values
  ('task_due_soon','مهمة يقترب استحقاقها','Task due soon','تنبيه المسؤول عن المهمة قبل الاستحقاق بعدد الأيام المحدد', 2, null),
  ('task_overdue','مهمة متأخرة','Task overdue','تنبيه يومي للمسؤول ولمدير القسم بالمهام المتأخرة', null, null),
  ('course_approaching','كورس يقترب موعده','Course approaching','تنبيه المنسق والمدرب ومدير المشروع قبل بدء الكورس مع نسبة الجاهزية', 7, null),
  ('weekly_update','تذكير التحديث الأسبوعي','Weekly update reminder','تذكير مديري المشاريع بتحديث المهام التي لم تُحدّث منذ 7 أيام', null, 0),
  ('recurring_tasks','توليد المهام الدورية','Recurring task generation','إنشاء المهام الدورية المستحقة وتنبيه المسؤولين', null, null),
  ('decision_due','قرار مطلوب قريبًا','Decision due','تذكير صاحب القرار بالقرارات المعلقة القريبة أو المتأخرة', 2, null),
  ('request_overdue','طلب داخلي متأخر','Internal request overdue','تنبيه المسؤول عن الطلبات الداخلية المتأخرة', null, null),
  ('maintenance_due','صيانة أصل مستحقة','Asset maintenance due','تنبيه مسؤولي الأصول بالأصول التي حان موعد صيانتها', 7, null),
  ('risk_review_due','مراجعة تقييم مخاطر','Risk review due','تنبيه المسؤول عن تقييم المخاطر عند حلول موعد مراجعته', 3, null)
on conflict (key) do nothing;

create or replace function public.rule_on(k text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from notification_rules where key = k), false) $$;
create or replace function public.rule_days(k text, d int) returns int language sql stable security definer set search_path = public as $$
  select coalesce((select days_before from notification_rules where key = k), d) $$;

-- managers of a department: holders of the department's manager job title
create or replace function public.dept_managers(d uuid) returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(p.id), '{}') from departments x join profiles p on p.job_title_id = x.manager_role_id and p.active where x.id = d $$;

-- Daily scan: creates in-app notifications per enabled rule (idempotent per day via dedupe keys).
create or replace function public.run_notification_scan(p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Riyadh')::date; r record; n0 bigint; res jsonb := '{}'::jsonb; k text; n int;
begin
  if auth.uid() is not null and not has_perm('settings.manage') then raise exception 'تشغيل فحص التنبيهات يتطلب صلاحية الإعدادات'; end if;
  foreach k in array array['task_due_soon','task_overdue','course_approaching','weekly_update','recurring_tasks','decision_due','request_overdue','maintenance_due','risk_review_due'] loop
    continue when not rule_on(k);
    select count(*) into n0 from notifications;
    if k = 'task_due_soon' then
      for r in select t.id, t.title, t.due_date, t.assignee_user_id from tasks t
               where t.deleted_at is null and t.status not in ('completed','cancelled') and t.assignee_user_id is not null
                 and t.due_date between today and today + rule_days(k, 2) loop
        perform notify_users(array[r.assignee_user_id], 'ops_due_soon', 'يقترب استحقاق: ' || r.title, 'الاستحقاق ' || r.due_date, '/ops/task?id=' || r.id, 'due:' || r.id || ':' || r.due_date);
      end loop;
    elsif k = 'task_overdue' then
      for r in select t.id, t.title, t.due_date, t.assignee_user_id, t.department_id from tasks t
               where t.deleted_at is null and t.status not in ('completed','cancelled') and t.due_date < today loop
        perform notify_users(array[r.assignee_user_id] || dept_managers(r.department_id), 'ops_overdue', 'مهمة متأخرة: ' || r.title,
          'كان الاستحقاق ' || r.due_date || ' (' || (today - r.due_date) || ' يوم)', '/ops/task?id=' || r.id, 'od:' || r.id || ':' || today);
      end loop;
    elsif k = 'course_approaching' then
      for r in select c.id, c.name, c.start_date, c.readiness_percentage, c.go_no_go_decision, c.coordinator_id, c.trainer_id, p.project_manager_user_id
               from courses c left join projects p on p.id = c.project_id
               where c.deleted_at is null and c.project_id is not null and c.lifecycle_status not in ('closed','cancelled','completed','in_progress')
                 and c.start_date between today and today + rule_days(k, 7) loop
        perform notify_users(array[r.coordinator_id, r.trainer_id, r.project_manager_user_id], 'ops_course_soon', 'يبدأ قريبًا: ' || r.name,
          'البداية ' || r.start_date || ' · الجاهزية ' || coalesce(r.readiness_percentage, 0) || '% · القرار: ' || coalesce(r.go_no_go_decision, 'pending'),
          '/ops/course?id=' || r.id, 'cs:' || r.id || ':' || r.start_date);
      end loop;
    elsif k = 'weekly_update' then
      continue when not p_force and extract(dow from today) <> coalesce((select weekday from notification_rules where key = k), 0);
      for r in select p.id, p.project_name, p.project_manager_user_id, count(t.*) stale from projects p
               join tasks t on t.project_id = p.id and t.deleted_at is null and t.status not in ('completed','cancelled') and t.last_update < now() - interval '7 days'
               where p.deleted_at is null and p.status not in ('completed','cancelled') and p.project_manager_user_id is not null group by p.id loop
        perform notify_users(array[r.project_manager_user_id], 'ops_weekly', 'التحديث الأسبوعي: ' || r.project_name, r.stale || ' مهمة لم تُحدّث منذ أسبوع',
          '/ops/project?id=' || r.id, 'wk:' || r.id || ':' || to_char(today, 'IYYY-IW'));
      end loop;
    elsif k = 'recurring_tasks' then
      perform recurring_generate(null, null);
    elsif k = 'decision_due' then
      for r in select d.id, d.title, d.due_date, d.decision_owner_user_id from decisions d
               where d.status = 'pending' and d.due_date <= today + rule_days(k, 2) loop
        perform notify_users(case when r.decision_owner_user_id is not null then array[r.decision_owner_user_id] else (select array_agg(u) from users_with_perm('decisions.decide') u) end,
          'ops_decision', 'قرار مطلوب ' || case when r.due_date < today then '(متأخر)' else 'قريبًا' end || ': ' || r.title, 'مطلوب قبل ' || r.due_date,
          '/ops/internal?tab=decisions', 'decdue:' || r.id || ':' || today);
      end loop;
    elsif k = 'request_overdue' then
      for r in select i.id, i.title, i.request_code, i.responsible_user_id, i.responsible_department_id from internal_requests i
               where i.status in ('new','accepted','in_progress','waiting') and i.due_date < today loop
        perform notify_users(case when r.responsible_user_id is not null then array[r.responsible_user_id] else dept_managers(r.responsible_department_id) end,
          'ops_request', 'طلب متأخر ' || r.request_code || ': ' || r.title, null, '/ops/internal?tab=requests', 'irod:' || r.id || ':' || today);
      end loop;
    elsif k = 'maintenance_due' then
      for r in select a.id, a.asset_name, a.asset_code, coalesce(a.last_maintenance_date, a.purchase_date, a.created_at::date) + a.maintenance_interval_days due
               from assets a where a.deleted_at is null and a.status <> 'retired' and a.maintenance_interval_days is not null
                 and coalesce(a.last_maintenance_date, a.purchase_date, a.created_at::date) + a.maintenance_interval_days <= today + rule_days(k, 7) loop
        perform notify_users((select array_agg(u) from users_with_perm('assets.manage') u), 'ops_maintenance', 'صيانة مستحقة: ' || r.asset_code || ' ' || r.asset_name,
          'الموعد ' || r.due, '/ops/logistics?tab=assets', 'mt:' || r.id || ':' || r.due);
      end loop;
    elsif k = 'risk_review_due' then
      for r in select x.id, x.risk_code, x.hazard, x.review_date, x.responsible_user_id from risk_assessments x
               where x.status = 'approved' and x.review_date <= today + rule_days(k, 3) loop
        perform notify_users(case when r.responsible_user_id is not null then array[r.responsible_user_id] else (select array_agg(u) from users_with_perm('safety.manage') u) end,
          'ops_risk_review', 'مراجعة تقييم المخاطر ' || r.risk_code, r.hazard || ' · الموعد ' || r.review_date, '/ops/safety', 'rr:' || r.id || ':' || r.review_date);
      end loop;
    end if;
    select count(*) - n0 into n from notifications;
    update notification_rules set last_run_at = now(), last_run_count = n where key = k;
    res := res || jsonb_build_object(k, n);
  end loop;
  return res;
end $$;
revoke execute on function public.run_notification_scan(boolean) from anon;

alter table notification_rules enable row level security;
drop policy if exists nr_read on notification_rules;
drop policy if exists nr_upd on notification_rules;
create policy nr_read on notification_rules for select to authenticated using (has_ops_access());
create policy nr_upd on notification_rules for update to authenticated using (has_perm('settings.manage')) with check (has_perm('settings.manage'));
drop trigger if exists touch_notification_rules on notification_rules;
create trigger touch_notification_rules before update on notification_rules for each row execute function touch_row();
drop trigger if exists audit_notification_rules on notification_rules;
create trigger audit_notification_rules after update on notification_rules for each row execute function audit_row();

-- daily at 07:10 Riyadh (04:10 UTC), when pg_cron is available
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ops-notification-scan';
    perform cron.schedule('ops-notification-scan', '10 4 * * *', 'select public.run_notification_scan()');
  end if;
end $$;

-- ------------------------------------------------------------------ saved views
create table if not exists saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade default auth.uid(),
  page text not null check (page ~ '^[a-z_]+$'),
  name text not null check (length(trim(name)) between 1 and 60),
  filters jsonb not null default '{}'::jsonb check (pg_column_size(filters) < 8000),
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, page, name)
);
alter table saved_views enable row level security;
drop policy if exists sv_read on saved_views;
drop policy if exists sv_write on saved_views;
create policy sv_read on saved_views for select to authenticated using (user_id = auth.uid() or (is_shared and has_ops_access()));
create policy sv_write on saved_views for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and has_ops_access());

-- ------------------------------------------------------------------ attachments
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
                               or x.responsible_user_id = auth.uid() or x.responsible_department_id = my_department() or x.requesting_department_id = my_department()))
    when 'meeting' then has_ops_access()
    when 'sop' then has_ops_access()
    when 'deliverable' then exists(select 1 from development_deliverables x where x.id = i and can_see_initiative(x.initiative_id))
    else false end
$$;

create table if not exists attachments (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('task','project','course','initiative','incident','expense','budget','internal_request','meeting','sop','deliverable')),
  entity_id uuid not null,
  file_name text not null check (length(file_name) between 1 and 200),
  mime_type text not null check (mime_type in (
    'application/pdf','image/jpeg','image/png','image/webp','text/csv','text/plain',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation')),
  size_bytes int not null check (size_bytes between 1 and 10485760),
  storage_path text not null unique,
  description text,
  uploaded_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (storage_path like entity_type || '/' || entity_id || '/%')
);
create index if not exists attachments_entity_idx on attachments(entity_type, entity_id);
alter table attachments enable row level security;
drop policy if exists att_read on attachments;
drop policy if exists att_ins on attachments;
drop policy if exists att_del on attachments;
create policy att_read on attachments for select to authenticated using (can_see_entity(entity_type, entity_id));
create policy att_ins on attachments for insert to authenticated with check (uploaded_by = auth.uid() and can_see_entity(entity_type, entity_id));
create policy att_del on attachments for delete to authenticated using (uploaded_by = auth.uid() or is_admin());
drop trigger if exists audit_attachments on attachments;
create trigger audit_attachments after insert or delete on attachments for each row execute function audit_row();

-- private bucket; objects live at <entity_type>/<entity_id>/<uuid>-<name>
insert into storage.buckets (id, name, public) values ('ops-attachments', 'ops-attachments', false) on conflict (id) do update set public = false;
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute $q$update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array[
      'application/pdf','image/jpeg','image/png','image/webp','text/csv','text/plain',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/msword',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'] where id = 'ops-attachments'$q$;
  end if;
end $$;
create or replace function public.attachment_path_ok(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p, '/', 2) ~ '^[0-9a-f-]{36}$' and can_see_entity(split_part(p, '/', 1), split_part(p, '/', 2)::uuid)
$$;
drop policy if exists "ops att read" on storage.objects;
drop policy if exists "ops att upload" on storage.objects;
drop policy if exists "ops att delete" on storage.objects;
create policy "ops att read" on storage.objects for select to authenticated using (bucket_id = 'ops-attachments' and attachment_path_ok(name));
create policy "ops att upload" on storage.objects for insert to authenticated with check (bucket_id = 'ops-attachments' and has_ops_access() and attachment_path_ok(name));
create policy "ops att delete" on storage.objects for delete to authenticated using (bucket_id = 'ops-attachments' and (owner = auth.uid() or is_admin()));

-- ------------------------------------------------------------------ API rate limiting (fixed window, called by the server)
create table if not exists rate_limits (
  key text not null, window_start timestamptz not null, hits int not null default 0,
  primary key (key, window_start)
);
alter table rate_limits enable row level security;   -- no policies: service role only
create or replace function public.rate_limit_hit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds); h int;
begin
  insert into rate_limits(key, window_start, hits) values (p_key, w, 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1 returning hits into h;
  if random() < 0.01 then delete from rate_limits where window_start < now() - interval '1 day'; end if;
  return h <= p_max;
end $$;
revoke execute on function public.rate_limit_hit(text, int, int) from public, anon, authenticated;

-- ------------------------------------------------------------------ import log
create table if not exists import_logs (
  id uuid primary key default gen_random_uuid(),
  entity text not null,
  file_name text,
  total_rows int not null default 0, inserted int not null default 0, updated int not null default 0, skipped int not null default 0, failed int not null default 0,
  duplicate_mode text not null default 'skip' check (duplicate_mode in ('skip','update')),
  errors jsonb not null default '[]'::jsonb,
  imported_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
alter table import_logs enable row level security;
drop policy if exists il_read on import_logs;
drop policy if exists il_ins on import_logs;
create policy il_read on import_logs for select to authenticated using (imported_by = auth.uid() or has_perm('audit.view'));
create policy il_ins on import_logs for insert to authenticated with check (imported_by = auth.uid() and has_ops_access());
drop trigger if exists audit_import_logs on import_logs;
create trigger audit_import_logs after insert on import_logs for each row execute function audit_row();
