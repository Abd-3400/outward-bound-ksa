-- 0013: the working rhythm around the dashboards.
--   1. Course lead: what is required of them before / during / after a course, with reminders.
--   2. (interface only: field buttons live in the field app.)
--   3. Dashboards: headline KPI + 3 supporting; the rest under "details".
--   4. Small samples are shown as "being measured", not red.
--   5. Alerts have one owner, a due time, done / snooze with reason, and escalate only when overdue.
--   6. (interface only: phone tab bar per section.)
--   7. Collaborating instructors (per-course, no permanent contract): calls per course in waves, fair rotation,
--      a seat for newcomers, newcomers never lead before two rated courses, and a message journey like participants.
--   8. Weekly summary to each director on Sunday morning.
-- Safe to re-run.

-- ------------------------------------------------------------------ my unit (for the home page and the tab bar)
create or replace function public.my_unit() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('department', d.code, 'kind', d.kind,
                    'directorate', case when d.kind = 'section' then p.code else d.code end,
                    'manager', exists(select 1 from profiles me where me.id = auth.uid() and me.job_title_id = d.manager_role_id))
                     from profiles me join departments d on d.id = me.department_id left join departments p on p.id = d.parent_id
                    where me.id = auth.uid()), '{}'::jsonb)
$$;
grant execute on function public.my_unit() to authenticated;

-- ------------------------------------------------------------------ 7. collaborating instructors
alter table instructors add column if not exists employment_type text not null default 'staff';
do $$ begin
  alter table instructors add constraint instructors_employment_chk check (employment_type in ('staff','collaborator'));
exception when duplicate_object then null; end $$;

create table if not exists instructor_calls (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  needed int not null check (needed between 1 and 30),
  role text not null default 'assistant' check (role in ('lead','assistant','safety','specialist')),
  competency text,
  note text,
  status text not null default 'open' check (status in ('open','filled','closed')),
  wave int not null default 0,
  last_wave_at timestamptz,
  filled_at timestamptz,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists instructor_calls_course_idx on instructor_calls(course_id);
create table if not exists call_invites (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references instructor_calls(id) on delete cascade,
  instructor_id uuid not null references instructors(id) on delete cascade,
  wave int not null default 1,
  token uuid not null unique default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending','available','unavailable','selected','not_selected','expired')),
  note text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  responded_at timestamptz,
  thanked_at timestamptz,
  unique (call_id, instructor_id)
);
-- messages to instructors (invites, confirmations, reminders): one row per message, never sent twice
create table if not exists instructor_messages (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references instructors(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  kind text not null,
  body text not null,
  recipient text,
  status text not null default 'queued',
  error text,
  dedupe_key text unique,
  created_at timestamptz not null default now()
);
alter table instructor_calls enable row level security;
alter table call_invites enable row level security;
alter table instructor_messages enable row level security;
drop policy if exists ic_read on instructor_calls;
create policy ic_read on instructor_calls for select to authenticated using (has_perm('instructors.view') or has_perm('instructors.manage'));
drop policy if exists cv_read on call_invites;
create policy cv_read on call_invites for select to authenticated using (has_perm('instructors.view') or has_perm('instructors.manage'));
drop policy if exists im_read on instructor_messages;
create policy im_read on instructor_messages for select to authenticated using (has_perm('instructors.manage'));
grant select on instructor_calls, call_invites, instructor_messages to authenticated;
drop trigger if exists audit_instructor_calls on instructor_calls;
create trigger audit_instructor_calls after insert or update or delete on instructor_calls for each row execute function audit_trigger();
drop trigger if exists audit_call_invites on call_invites;
create trigger audit_call_invites after insert or update or delete on call_invites for each row execute function audit_trigger();

-- ------------------------------------------------------------------ 4. minimum sample per KPI
alter table kpi_targets add column if not exists min_n int;
insert into kpi_targets(key, label_ar, target, direction, unit) values
  ('call_response', 'الاستجابة لنداء المتعاونين', 60, 'higher', '%'),
  ('crew_hours',    'ساعات اكتمال الطاقم من النداء', 48, 'lower', 'ساعة')
on conflict (key) do nothing;
update kpi_targets k set min_n = v.n from (values
  ('full_delivery', 3), ('activity_score', 10), ('instructor_score', 10), ('improvement', 10), ('satisfaction', 10), ('response_rate', 10),
  ('followup_rate', 10), ('incident_rate', 3), ('logistics_ok', 3), ('bus_on_time', 5), ('call_response', 10), ('crew_hours', 3)) v(key, n)
 where k.key = v.key and k.min_n is null;

-- how many observations stand behind a KPI in the period
create or replace function public.kpi_sample(p_key text, p_from date, p_to date) returns int
language sql stable security definer set search_path = public as $$
  select (case p_key
    when 'full_delivery' then (select count(*) from courses c where c.deleted_at is null and c.lifecycle_status <> 'cancelled'
                                 and c.start_date + c.days - 1 between p_from and least(p_to, (now() at time zone 'Asia/Riyadh')::date - 1))
    when 'incident_rate' then (select count(*) from courses c where c.deleted_at is null and c.lifecycle_status <> 'cancelled'
                                 and c.start_date + c.days - 1 between p_from and least(p_to, (now() at time zone 'Asia/Riyadh')::date - 1))
    when 'activity_score' then (select count(*) from activity_feedback f join courses c on c.id = f.course_id where c.start_date between p_from and p_to)
                             + (select count(*) from activity_reviews r join courses c on c.id = r.course_id where c.start_date between p_from and p_to)
    when 'instructor_score' then (select count(*) from instructor_feedback f join courses c on c.id = f.course_id where c.start_date between p_from and p_to)
                               + (select count(*) from instructor_reviews r join courses c on c.id = r.course_id where c.start_date between p_from and p_to)
    when 'improvement' then (select count(*) from participant_assessments a join participant_assessments b on b.participant_id = a.participant_id and b.phase = 'post'
                               join courses c on c.id = a.course_id where a.phase = 'pre' and c.start_date between p_from and p_to)
    when 'satisfaction' then (select count(*) from feedback_responses f join courses c on c.id = f.course_id where c.start_date between p_from and p_to)
    when 'response_rate' then (select count(*) from feedback_responses f join courses c on c.id = f.course_id where c.start_date between p_from and p_to)
    when 'followup_rate' then (select count(*) from participant_assessments a join courses c on c.id = a.course_id where a.phase = 'followup' and c.start_date between p_from and p_to)
    when 'logistics_ok' then (select count(*) from course_logistics_reviews r join courses c on c.id = r.course_id where c.start_date between p_from and p_to)
    when 'bus_on_time' then (select count(*) from bus_trips b join courses c on c.id = b.course_id where b.departed_at is not null and c.start_date between p_from and p_to)
    when 'call_response' then (select count(*) from call_invites v join instructor_calls k on k.id = v.call_id where v.created_at::date between p_from and p_to)
    when 'crew_hours' then (select count(*) from instructor_calls k where k.filled_at is not null and k.created_at::date between p_from and p_to)
  end)::int
$$;
revoke execute on function public.kpi_sample(text, date, date) from anon, authenticated;

create or replace function public.kpi_measuring(k jsonb, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m int; n int;
begin
  if k is null or k->>'key' is null then return k; end if;
  select min_n into m from kpi_targets where key = k->>'key';
  if m is null then return k; end if;
  n := coalesce(kpi_sample(k->>'key', p_from, p_to), 0);
  if n < m then return k || jsonb_build_object('status', 'measuring', 'n', n, 'min_n', m); end if;
  return k || jsonb_build_object('n', n);
end $$;
revoke execute on function public.kpi_measuring(jsonb, date, date) from anon, authenticated;

-- rated courses of an instructor (participants or the course lead rated them)
create or replace function public.rated_courses(p_instructor uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct course_id)::int from instructor_course_items where instructor_id = p_instructor and score is not null
$$;
revoke execute on function public.rated_courses(uuid) from anon;

-- a new collaborator never leads before being rated in two courses
create or replace function public.collaborator_lead_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assigned_role = 'lead' and new.assignment_status in ('proposed','confirmed')
     and (tg_op = 'INSERT' or old.assigned_role is distinct from new.assigned_role or old.assignment_status is distinct from new.assignment_status)
     and exists(select 1 from instructors i where i.id = new.instructor_id and i.employment_type = 'collaborator')
     and rated_courses(new.instructor_id) < 2 then
    raise exception 'المتعاون الجديد لا يُكلَّف مدربًا رئيسيًا قبل تقييمه في كورسين';
  end if;
  return new;
end $$;
drop trigger if exists collaborator_lead_guard on course_instructors;
create trigger collaborator_lead_guard before insert or update on course_instructors for each row execute function collaborator_lead_guard();

-- candidates for a call, best first: rating over the last year, minus recent load so the same names do not take every course
create or replace function public.call_candidates(p_call uuid)
returns table(instructor_id uuid, full_name text, score numeric, rated int, recent int, is_new boolean, missing_file boolean, rank_score numeric)
language sql stable security definer set search_path = public as $$
  with k as (select x.*, c.start_date, c.start_date + c.days - 1 as end_date from instructor_calls x join courses c on c.id = x.course_id where x.id = p_call),
  b as (
    select i.id, i.full_name,
           (select round(avg(t.score), 2) from instructor_course_items t where t.instructor_id = i.id and t.start_date >= k.start_date - 365) as score,
           rated_courses(i.id) as rated,
           (select count(*) from course_instructors ci join courses o on o.id = ci.course_id
             where ci.instructor_id = i.id and ci.assignment_status = 'confirmed' and o.deleted_at is null
               and o.start_date between k.start_date - 90 and k.start_date)::int as recent,
           (i.first_aid_expiry is null) as missing_file,
           k.role
      from instructors i cross join k
     where i.deleted_at is null and i.status = 'active' and i.employment_type = 'collaborator' and i.availability_status <> 'unavailable'
       and i.phone is not null
       and (k.competency is null or k.competency = any(i.competencies))
       and (i.first_aid_expiry is null or i.first_aid_expiry >= k.end_date)
       and not exists(select 1 from call_invites v where v.call_id = k.id and v.instructor_id = i.id)
       and not exists(select 1 from course_instructors ci join courses o on o.id = ci.course_id
                       where ci.instructor_id = i.id and ci.assignment_status in ('proposed','confirmed') and o.deleted_at is null
                         and o.lifecycle_status not in ('cancelled','closed') and o.id <> k.course_id
                         and daterange(o.start_date, o.start_date + o.days, '[)') && daterange(k.start_date, k.end_date + 1, '[)')))
  select id, full_name, score, rated, recent, rated < 2, missing_file, round(coalesce(score, 3.8) - 0.25 * recent, 2)
    from b where not (role = 'lead' and rated < 2)
   order by 8 desc, full_name
$$;
revoke execute on function public.call_candidates(uuid) from anon;
grant execute on function public.call_candidates(uuid) to authenticated;

-- next wave of invites: twice the open seats, keeping one seat for a newcomer (never for a lead call)
create or replace function public.send_call_wave(p_call uuid) returns int
language plpgsql security definer set search_path = public as $$
declare k instructor_calls; n int; cnt int := 0; has_new boolean := false; r record; nb record;
begin
  if auth.uid() is not null and not has_perm('instructors.manage') then raise exception 'إرسال النداء لقسم التكليف'; end if;
  select * into k from instructor_calls where id = p_call for update;
  if k.id is null or k.status <> 'open' then return 0; end if;
  n := greatest(k.needed * 2 - (select count(*) from call_invites where call_id = p_call and status in ('pending','available','selected')), 1);
  for r in select * from call_candidates(p_call) loop
    exit when cnt >= n;
    if cnt = n - 1 and n > 1 and not has_new and not r.is_new and k.role <> 'lead' then
      select * into nb from call_candidates(p_call) c where c.is_new limit 1;
      if nb.instructor_id is not null then
        insert into call_invites(call_id, instructor_id, wave) values (p_call, nb.instructor_id, k.wave + 1) on conflict do nothing;
        cnt := cnt + 1; exit;
      end if;
    end if;
    if r.is_new then has_new := true; end if;
    insert into call_invites(call_id, instructor_id, wave) values (p_call, r.instructor_id, k.wave + 1) on conflict do nothing;
    cnt := cnt + 1;
  end loop;
  update instructor_calls set wave = wave + 1, last_wave_at = now() where id = p_call and cnt > 0;
  return cnt;
end $$;
revoke execute on function public.send_call_wave(uuid) from anon;
grant execute on function public.send_call_wave(uuid) to authenticated;

create or replace function public.create_call(p_course uuid, p_needed int, p_role text default 'assistant', p_competency text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; c courses;
begin
  if not has_perm('instructors.manage') then raise exception 'إنشاء النداء لقسم التكليف'; end if;
  select * into c from courses where id = p_course and deleted_at is null;
  if c.id is null then raise exception 'الكورس غير موجود'; end if;
  if c.start_date + c.days - 1 < (now() at time zone 'Asia/Riyadh')::date then raise exception 'الكورس انتهى'; end if;
  if exists(select 1 from instructor_calls where course_id = p_course and status = 'open' and role = coalesce(p_role, 'assistant')) then
    raise exception 'يوجد نداء مفتوح لنفس الدور في هذا الكورس';
  end if;
  insert into instructor_calls(course_id, needed, role, competency, note) values (p_course, p_needed, coalesce(p_role, 'assistant'), nullif(trim(p_competency), ''), nullif(trim(p_note), ''))
  returning id into v_id;
  perform send_call_wave(v_id);
  return v_id;
end $$;
grant execute on function public.create_call(uuid, int, text, text, text) to authenticated;
revoke execute on function public.create_call(uuid, int, text, text, text) from anon;

-- coordinator picks one of those who answered "available"
create or replace function public.select_call_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v call_invites; k instructor_calls; chosen int;
begin
  if not has_perm('instructors.manage') then raise exception 'الاختيار لقسم التكليف'; end if;
  select * into v from call_invites where id = p_invite for update;
  select * into k from instructor_calls where id = v.call_id for update;
  if v.status <> 'available' then raise exception 'المدرب لم يؤكد توفره'; end if;
  if k.status <> 'open' then raise exception 'النداء مغلق'; end if;
  insert into course_instructors(course_id, instructor_id, assigned_role, assignment_status)
  values (k.course_id, v.instructor_id, k.role, 'confirmed');
  update call_invites set status = 'selected' where id = p_invite;
  select count(*) into chosen from call_invites where call_id = k.id and status = 'selected';
  if chosen >= k.needed then
    update instructor_calls set status = 'filled', filled_at = now() where id = k.id;
    update call_invites set status = 'not_selected' where call_id = k.id and status in ('pending','available');
  end if;
end $$;
grant execute on function public.select_call_invite(uuid) to authenticated;
revoke execute on function public.select_call_invite(uuid) from anon;

create or replace function public.close_call(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_perm('instructors.manage') then raise exception 'إغلاق النداء لقسم التكليف'; end if;
  update instructor_calls set status = 'closed', closed_at = now() where id = p_call and status = 'open';
  update call_invites set status = 'not_selected' where call_id = p_call and status in ('pending','available');
end $$;
grant execute on function public.close_call(uuid) to authenticated;
revoke execute on function public.close_call(uuid) from anon;

-- public invite page (/i/<token>): no account needed
create or replace function public.get_call_invite(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', i.full_name, 'course', c.name, 'start', c.start_date, 'days', c.days, 'site', s.name, 'role', k.role,
                            'note', k.note, 'status', v.status, 'call_status', k.status)
    from call_invites v join instructor_calls k on k.id = v.call_id join instructors i on i.id = v.instructor_id
    join courses c on c.id = k.course_id left join sites s on s.id = c.location_id
   where v.token = p_token
$$;
create or replace function public.respond_call_invite(p_token uuid, p_available boolean, p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v call_invites; k instructor_calls; c courses; nm text;
begin
  select * into v from call_invites where token = p_token for update;
  if v.id is null then raise exception 'الرابط غير صحيح'; end if;
  select * into k from instructor_calls where id = v.call_id;
  if v.status in ('selected','not_selected','expired') or k.status <> 'open' then return v.status; end if;
  update call_invites set status = case when p_available then 'available' else 'unavailable' end, responded_at = now(),
         note = left(nullif(trim(p_note), ''), 300) where id = v.id;
  if p_available then
    select * into c from courses where id = k.course_id;
    select full_name into nm from instructors where id = v.instructor_id;
    perform notify_users(array(select distinct u from unnest(array[k.created_by] || dept_managers((select id from departments where code = 'INSTR'))) u),
      'ops_call', 'متاح للكورس: ' || nm, c.name || ' · يبدأ ' || to_char(c.start_date, 'YYYY-MM-DD'), '/ops/calls?id=' || k.id, 'call-avail:' || v.id);
  end if;
  return case when p_available then 'available' else 'unavailable' end;
end $$;
grant execute on function public.get_call_invite(uuid), public.respond_call_invite(uuid, boolean, text) to anon, authenticated;

-- every journey tick: fill or expire calls, and send the next wave after 24 hours without enough answers
create or replace function public.advance_calls() returns int
language plpgsql security definer set search_path = public as $$
declare k record; n int := 0; today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  for k in select x.*, c.start_date from instructor_calls x join courses c on c.id = x.course_id where x.status = 'open' loop
    if k.start_date <= today then
      update instructor_calls set status = 'closed', closed_at = now() where id = k.id;
      update call_invites set status = 'expired' where call_id = k.id and status in ('pending','available');
    elsif coalesce(k.last_wave_at, k.created_at) < now() - interval '24 hours'
      and (select count(*) from call_invites where call_id = k.id and status in ('available','selected')) < k.needed then
      n := n + send_call_wave(k.id);
    end if;
  end loop;
  return n;
end $$;
revoke execute on function public.advance_calls() from anon, authenticated;

-- ------------------------------------------------------------------ 5. alerts with an owner
create or replace function public.alert(p_title text, p_detail text, p_href text, p_level text default 'red') returns jsonb
language sql immutable as $$
  select jsonb_build_object('key', md5(coalesce(p_title, '') || '|' || coalesce(p_href, '')), 'title', p_title, 'detail', p_detail, 'href', p_href, 'level', p_level)
$$;

create table if not exists alert_routes (
  pattern text primary key,          -- LIKE pattern on the alert title
  section_code text not null,        -- owning unit (section, directorate or OPS)
  hours int                          -- time to act; default red 24h, amber 72h
);
insert into alert_routes(pattern, section_code, hours) values
  ('بدون قرار انطلاق:%', 'OPS', 24), ('عائق مصعّد:%', 'OPS', 24), ('%تحت الهدف', 'OPS', 168),
  ('قرار طقس مطلوب:%', 'SAFE', 12), ('حادث %', 'SAFE', 24), ('إجراء تصحيحي متأخر%', 'SAFE', 72), ('خطر مرتفع بلا ضبط:%', 'SAFE', 72),
  ('تصريح الموقع غير ساري:%', 'SITE', 48), ('الموقع لم يُفحص:%', 'SITE', 48),
  ('طلب لم يُخطَّط:%', 'SCHED', 48), ('نشاط تقييمه منخفض:%', 'PD', 168),
  ('ينقصه مدربون:%', 'INSTR', 24), ('نداء لم يكتمل:%', 'INSTR', 24), ('%شهادة الإسعافات%', 'INSTR_Q', 72), ('متعاون ملفه ناقص:%', 'INSTR_Q', 48),
  ('يحتاج تدريبًا:%', 'INSTR_E', 168),
  ('ملفات ناقصة:%', 'PART', 24), ('ردود الاستبيان قليلة:%', 'PART_I', 72),
  ('لم يكتمل التجهيز:%', 'EQUIP', 24), ('تقرير لوجستي ناقص:%', 'LOG', 72), ('تقرير القائد ناقص:%', 'OPS', 72)
on conflict (pattern) do nothing;
alter table alert_routes enable row level security;
drop policy if exists ar_read on alert_routes;
create policy ar_read on alert_routes for select to authenticated using (true);
grant select on alert_routes to authenticated;

create table if not exists ops_alerts (
  key text primary key,
  dir_code text not null,
  unit_code text,
  title text not null,
  detail text,
  href text,
  level text not null default 'red',
  owner_id uuid references profiles(id) on delete set null,
  status text not null default 'open' check (status in ('open','done','snoozed','resolved')),
  due_at timestamptz,
  snooze_until timestamptz,
  note text,
  acted_by uuid references profiles(id) on delete set null,
  acted_at timestamptz,
  escalated_at timestamptz,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists ops_alerts_owner_idx on ops_alerts(owner_id, status);
create index if not exists ops_alerts_dir_idx on ops_alerts(dir_code, status);
alter table ops_alerts enable row level security;
drop policy if exists oa_read on ops_alerts;
create policy oa_read on ops_alerts for select to authenticated using (
  owner_id = auth.uid() or is_admin() or has_perm('reports.view')
  or exists(select 1 from departments d where d.code in (ops_alerts.dir_code, ops_alerts.unit_code) and in_my_scope(d.id)));
grant select on ops_alerts to authenticated;

-- owner: the unit's manager, then the directorate's, then the operations director
create or replace function public.alert_owner(p_unit text, p_dir text) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select (dept_managers(id))[1] from departments where code = p_unit),
    (select (dept_managers(id))[1] from departments where code = p_dir),
    (select p.id from profiles p join roles r on r.id = p.ops_role_id where r.key = 'ops_director' and p.active order by p.created_at limit 1))
$$;
revoke execute on function public.alert_owner(text, text) from anon, authenticated;

create or replace function public.ops_directors() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(p.id), '{}') from profiles p join roles r on r.id = p.ops_role_id where r.key = 'ops_director' and p.active
$$;
revoke execute on function public.ops_directors() from anon, authenticated;

-- every journey tick: keep the alert list in step with the dashboards, notify new owners, escalate overdue ones
create or replace function public.sync_ops_alerts() returns jsonb
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; run_at timestamptz := clock_timestamp(); v_code text; a jsonb;
  rt alert_routes; unit text; dir text; hrs int; new_n int := 0; esc_n int := 0; r ops_alerts;
begin
  foreach v_code in array array['SAS','INS','PTC','LGS','PRG','OPS'] loop
    for a in select * from jsonb_array_elements(coalesce(directorate_dashboard_raw(v_code, today - 90, today + 30)->'alerts', '[]')) loop
      select * into rt from alert_routes where (a->>'title') like pattern order by length(pattern) desc limit 1;
      unit := coalesce(rt.section_code, v_code);
      dir := coalesce((select case when d.kind = 'section' then p.code else d.code end from departments d left join departments p on p.id = d.parent_id where d.code = unit), v_code);
      hrs := coalesce(rt.hours, case when a->>'level' = 'red' then 24 else 72 end);
      select * into r from ops_alerts where key = a->>'key';
      if r.key is null then
        insert into ops_alerts(key, dir_code, unit_code, title, detail, href, level, owner_id, due_at, last_seen)
        values (a->>'key', dir, unit, a->>'title', a->>'detail', a->>'href', coalesce(a->>'level', 'red'), alert_owner(unit, dir), now() + make_interval(hours => hrs), run_at);
        new_n := new_n + 1;
        perform notify_users(array[alert_owner(unit, dir)], 'ops_alert', a->>'title', coalesce(a->>'detail', '') || ' · المهلة ' || hrs || ' ساعة', a->>'href', 'alert:' || (a->>'key') || ':' || today);
      else
        update ops_alerts set title = a->>'title', detail = a->>'detail', href = a->>'href', level = coalesce(a->>'level', 'red'), last_seen = run_at,
               status = case when status = 'resolved' or (status = 'snoozed' and snooze_until < now()) then 'open' else status end,
               due_at = case when status = 'resolved' or (status = 'snoozed' and snooze_until < now()) then now() + make_interval(hours => hrs) else due_at end,
               escalated_at = case when status = 'resolved' or (status = 'snoozed' and snooze_until < now()) then null else escalated_at end
         where key = r.key;
      end if;
    end loop;
  end loop;
  -- conditions that went away
  update ops_alerts set status = 'resolved' where last_seen < run_at and status in ('open','snoozed');
  -- overdue and nobody moved: escalate once to the directorate manager and the operations director
  for r in select * from ops_alerts where status = 'open' and due_at < now() and escalated_at is null loop
    perform notify_users(ops_directors() || dept_managers((select id from departments where code = r.dir_code)), 'ops_escalation',
      'تصعيد: ' || r.title, 'تجاوز المهلة دون إجراء · المسؤول: ' || coalesce((select full_name from profiles where id = r.owner_id), 'غير محدد'), r.href, 'esc:' || r.key || ':' || r.first_seen::date);
    update ops_alerts set escalated_at = now() where key = r.key;
    esc_n := esc_n + 1;
  end loop;
  return jsonb_build_object('new', new_n, 'escalated', esc_n);
end $$;
revoke execute on function public.sync_ops_alerts() from anon, authenticated;

-- done / snooze (with a reason) / reassign
create or replace function public.act_on_alert(p_key text, p_action text, p_note text default null, p_until date default null, p_owner uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare r ops_alerts; mgr boolean;
begin
  select * into r from ops_alerts where key = p_key for update;
  if r.key is null then raise exception 'التنبيه غير موجود'; end if;
  mgr := is_admin() or has_perm('reports.view') or exists(select 1 from departments d where d.code in (r.dir_code, r.unit_code) and in_my_scope(d.id));
  if not (mgr or r.owner_id = auth.uid()) then raise exception 'ليس لك هذا التنبيه'; end if;
  if p_action = 'done' then
    update ops_alerts set status = 'done', note = nullif(trim(p_note), ''), acted_by = auth.uid(), acted_at = now() where key = p_key;
  elsif p_action = 'snooze' then
    if coalesce(length(trim(p_note)), 0) < 3 then raise exception 'اكتب سبب التأجيل'; end if;
    if p_until is null or p_until <= (now() at time zone 'Asia/Riyadh')::date or p_until > (now() at time zone 'Asia/Riyadh')::date + 14 then
      raise exception 'التأجيل من يوم إلى 14 يومًا';
    end if;
    update ops_alerts set status = 'snoozed', snooze_until = p_until::timestamp at time zone 'Asia/Riyadh', note = trim(p_note), acted_by = auth.uid(), acted_at = now() where key = p_key;
  elsif p_action = 'assign' then
    if not mgr then raise exception 'إعادة التعيين للمدير'; end if;
    if not exists(select 1 from profiles where id = p_owner and active) then raise exception 'الموظف غير موجود'; end if;
    update ops_alerts set owner_id = p_owner, escalated_at = null where key = p_key;
    perform notify_users(array[p_owner], 'ops_alert', r.title, coalesce(r.detail, '') || ' · أُسند إليك', r.href, 'alert-assign:' || p_key || ':' || p_owner);
  else
    raise exception 'إجراء غير معروف';
  end if;
end $$;
grant execute on function public.act_on_alert(text, text, text, date, uuid) to authenticated;
revoke execute on function public.act_on_alert(text, text, text, date, uuid) from anon;

-- ------------------------------------------------------------------ 3 + 4 + 7: shape of each dashboard
create table if not exists dash_support_order (code text primary key, keys text[] not null);
insert into dash_support_order(code, keys) values
  ('PRG', array['plan_fast','cohort_coverage','طلبات تشغيل مفتوحة']),
  ('INS', array['staffed_7d','call_response','الاعتماد على المتعاونين','utilization']),
  ('PTC', array['response_rate','files_72h','attendance','satisfaction','followup_rate']),
  ('SAS', array['actions_on_time','site_inspected','permits_ok']),
  ('LGS', array['prep_48h','bus_on_time','معدات تالفة أو مفقودة'])
on conflict (code) do nothing;
alter table dash_support_order enable row level security;

-- collaborators on the instructors dashboard
create or replace function public.dash_ins_calls(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; resp numeric; hrs numeric; share numeric; alerts jsonb := '[]'; calls jsonb; best jsonb; avoid jsonb;
begin
  select round(100.0 * count(*) filter (where v.status in ('available','selected','not_selected') and v.responded_at is not null) / nullif(count(*) filter (where v.sent_at is not null or v.responded_at is not null), 0), 1)
    into resp from call_invites v where v.created_at::date between p_from and p_to;
  select round(avg(extract(epoch from k.filled_at - k.created_at) / 3600), 1) into hrs from instructor_calls k where k.filled_at is not null and k.created_at::date between p_from and p_to;
  select round(100.0 * sum(c.days) filter (where i.employment_type = 'collaborator') / nullif(sum(c.days), 0), 1) into share
    from course_instructors ci join instructors i on i.id = ci.instructor_id join courses c on c.id = ci.course_id
   where ci.assignment_status = 'confirmed' and c.deleted_at is null and c.start_date between p_from and p_to;

  alerts := alerts || coalesce((select jsonb_agg(alert('نداء لم يكتمل: ' || c.name, 'مطلوب ' || k.needed || ' · تم اختيار ' || (select count(*) from call_invites v where v.call_id = k.id and v.status = 'selected')
              || ' · متاح ' || (select count(*) from call_invites v where v.call_id = k.id and v.status = 'available') || ' · يبدأ ' || to_char(c.start_date, 'YYYY-MM-DD'), '/ops/calls?id=' || k.id))
      from instructor_calls k join courses c on c.id = k.course_id where k.status = 'open' and c.start_date <= today + 7), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('متعاون ملفه ناقص: ' || i.full_name, c.name || ' · شهادة الإسعافات غير مسجلة أو تنتهي قبل نهاية الكورس', '/ops/instructor?id=' || i.id, 'amber'))
      from course_instructors ci join instructors i on i.id = ci.instructor_id join courses c on c.id = ci.course_id
     where i.employment_type = 'collaborator' and ci.assignment_status = 'confirmed' and c.deleted_at is null and c.start_date between today and today + 14
       and (i.first_aid_expiry is null or i.first_aid_expiry < c.start_date + c.days - 1)), '[]');

  select jsonb_agg(row_to_json(r) order by r.start_date) into calls from (
    select k.id, c.name, c.start_date, k.role, k.needed, k.wave,
           (select count(*) from call_invites v where v.call_id = k.id) invited,
           (select count(*) from call_invites v where v.call_id = k.id and v.status = 'available') available,
           (select count(*) from call_invites v where v.call_id = k.id and v.status = 'selected') selected
      from instructor_calls k join courses c on c.id = k.course_id where k.status = 'open') r;
  -- best collaborators: rating, answers to calls, no drop-outs
  select jsonb_agg(row_to_json(r) order by r.score desc nulls last) into best from (
    select i.id, i.full_name as name, round(avg(t.score), 2) score, rated_courses(i.id) courses,
           (select round(100.0 * count(*) filter (where v.status in ('available','selected','not_selected')) / nullif(count(*), 0)) from call_invites v where v.instructor_id = i.id) answered
      from instructors i left join instructor_course_items t on t.instructor_id = i.id and t.start_date >= today - 365
     where i.employment_type = 'collaborator' and i.deleted_at is null and i.status = 'active'
     group by i.id having avg(t.score) >= 4 or count(t.*) = 0 limit 15) r;
  select jsonb_agg(row_to_json(r)) into avoid from (
    select i.id, i.full_name as name, round(avg(t.score), 2) score,
           (select count(*) from course_instructors ci where ci.instructor_id = i.id and ci.assignment_status = 'declined') dropped
      from instructors i left join instructor_course_items t on t.instructor_id = i.id and t.start_date >= today - 365
     where i.employment_type = 'collaborator' and i.deleted_at is null
     group by i.id
    having (avg(t.score) < 3.5 and count(distinct t.course_id) >= 2)
        or (select count(*) from course_instructors ci where ci.instructor_id = i.id and ci.assignment_status = 'declined') >= 2) r;

  return jsonb_build_object(
    'support', jsonb_build_array(kpi('call_response', resp, 'من دُعوا لكورس وردّوا «متاح»', '/ops/calls'),
                                 kpi('crew_hours', hrs, 'متوسط الساعات من فتح النداء حتى اكتمال الطاقم', '/ops/calls'),
                                 jsonb_build_object('label', 'الاعتماد على المتعاونين', 'value', share, 'unit', '%', 'status', 'none', 'hint', 'أيام التدريب التي غطاها متعاونون')),
    'alerts', alerts,
    'lists', jsonb_build_array(
      jsonb_build_object('title', 'نداءات مفتوحة', 'kind', 'calls', 'rows', coalesce(calls, '[]')),
      jsonb_build_object('title', 'أفضل المتعاونين — الأولى بالدعوة', 'kind', 'collaborators', 'rows', coalesce(best, '[]')),
      jsonb_build_object('title', 'متعاونون لا يُنصح بإعادتهم', 'kind', 'collaborators', 'rows', coalesce(avoid, '[]'))));
end $$;
revoke execute on function public.dash_ins_calls(date, date) from anon, authenticated;

-- course leads who have not finished the post-course report
create or replace function public.lead_report_gaps(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(alert('تقرير القائد ناقص: ' || c.name, 'انتهى ' || to_char(c.start_date + c.days - 1, 'YYYY-MM-DD') || ' · ' ||
            concat_ws('، ', case when not exists(select 1 from instructor_reviews r where r.course_id = c.id) then 'تقييم المدربين' end,
                            case when not exists(select 1 from course_logistics_reviews r where r.course_id = c.id) then 'اللوجستيات' end,
                            case when exists(select 1 from course_day_activities d where d.course_id = c.id) and not exists(select 1 from activity_reviews r where r.course_id = c.id) then 'الأنشطة' end),
            '/ops/course?id=' || c.id || '&tab=report', 'amber') order by c.start_date), '[]')
    from courses c
   where c.deleted_at is null and c.lifecycle_status in ('in_progress','completed','closed')
     and c.start_date + c.days - 1 between greatest(p_from, (now() at time zone 'Asia/Riyadh')::date - 30) and (now() at time zone 'Asia/Riyadh')::date - 3
     and (not exists(select 1 from instructor_reviews r where r.course_id = c.id) or not exists(select 1 from course_logistics_reviews r where r.course_id = c.id))
$$;
revoke execute on function public.lead_report_gaps(date, date) from anon, authenticated;

create or replace function public.directorate_dashboard_raw(p_code text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; x jsonb; sup jsonb; ord text[]; sorted jsonb := '[]'; e jsonb;
begin
  v := case p_code when 'OPS' then dash_office(p_from, p_to) when 'PRG' then dash_prg(p_from, p_to) when 'INS' then dash_ins(p_from, p_to)
    when 'PTC' then dash_ptc(p_from, p_to) when 'SAS' then dash_sas(p_from, p_to) when 'LGS' then dash_lgs(p_from, p_to) end;
  if v is null then return null; end if;
  if p_code = 'INS' then
    x := dash_ins_calls(p_from, p_to);
    v := jsonb_set(v, '{support}', (v->'support') || (x->'support'));
    v := jsonb_set(v, '{alerts}', (v->'alerts') || (x->'alerts'));
    v := jsonb_set(v, '{lists}', (x->'lists'->0) || (v->'lists') || (x->'lists'->1) || (x->'lists'->2));
  elsif p_code = 'OPS' then
    v := jsonb_set(v, '{alerts}', (v->'alerts') || lead_report_gaps(p_from, p_to));
  end if;
  -- small samples are "being measured", not red
  v := jsonb_set(v, '{main}', kpi_measuring(v->'main', p_from, p_to));
  select coalesce(jsonb_agg(kpi_measuring(s, p_from, p_to)), '[]') into sup from jsonb_array_elements(v->'support') s;
  -- headline + 3 supporting; the rest under "details"
  select keys into ord from dash_support_order where code = p_code;
  if ord is not null then
    select coalesce(jsonb_agg(s order by coalesce(array_position(ord, coalesce(s->>'key', s->>'label')), 99), n), '[]') into sorted
      from jsonb_array_elements(sup) with ordinality t(s, n);
    sup := sorted;
  end if;
  select coalesce(jsonb_agg(s order by n), '[]') into e from jsonb_array_elements(sup) with ordinality t(s, n) where n > 3;
  select coalesce(jsonb_agg(s order by n), '[]') into sup from jsonb_array_elements(sup) with ordinality t(s, n) where n <= 3;
  return v || jsonb_build_object('support', sup, 'more', e);
end $$;
revoke execute on function public.directorate_dashboard_raw(text, date, date) from anon, authenticated;

-- ------------------------------------------------------------------ 1. the course lead's checklist
create or replace function public.my_lead_courses() returns jsonb
language sql stable security definer set search_path = public as $$
  with today as (select (now() at time zone 'Asia/Riyadh')::date d),
  mine as (
    select c.* from courses c, today t
     where c.deleted_at is null and c.lifecycle_status not in ('cancelled','draft')
       and c.start_date <= t.d + 3 and c.start_date + c.days - 1 >= t.d - 7
       and (c.trainer_id = auth.uid() or c.coordinator_id = auth.uid()
            or exists(select 1 from course_instructors ci join instructors i on i.id = ci.instructor_id
                       where ci.course_id = c.id and ci.assigned_role = 'lead' and ci.assignment_status = 'confirmed' and i.profile_id = auth.uid())))
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'name', m.name, 'start', m.start_date, 'days', m.days,
    'phase', case when t.d < m.start_date then 'before' when t.d <= m.start_date + m.days - 1 then 'during' else 'after' end,
    'items', case
      when t.d < m.start_date then jsonb_build_array(
        jsonb_build_object('label', 'الجاهزية ' || round(m.readiness_percentage) || '%', 'done', m.readiness_percentage >= 100, 'href', '/ops/course?id=' || m.id || '&tab=readiness'),
        jsonb_build_object('label', 'قرار الطقس', 'done', not exists(select 1 from course_readiness_checks r where r.course_id = m.id and r.item_title = 'مراجعة الطقس' and r.status <> 'ready'), 'href', '/ops/course?id=' || m.id || '&tab=weather'),
        jsonb_build_object('label', 'إحاطة المدربين', 'done', not exists(select 1 from course_instructors ci where ci.course_id = m.id and ci.assignment_status = 'confirmed' and ci.briefing_status <> 'done'), 'href', '/ops/course?id=' || m.id || '&tab=instructors'),
        jsonb_build_object('label', 'موعد حافلة الذهاب', 'done', exists(select 1 from bus_trips b where b.course_id = m.id and b.direction = 'outbound'), 'href', '/ops/course?id=' || m.id || '&tab=report'))
      when t.d <= m.start_date + m.days - 1 then jsonb_build_array(
        jsonb_build_object('label', 'انطلاق الحافلة', 'done', exists(select 1 from bus_trips b where b.course_id = m.id and b.direction = 'outbound' and b.departed_at is not null), 'href', '/course?id=' || m.id),
        jsonb_build_object('label', 'التقييم اليومي', 'done', false, 'href', '/evaluate?course=' || m.id),
        jsonb_build_object('label', 'بلاغ حادث عند الحاجة', 'done', true, 'href', '/ops/safety?tab=incidents'))
      else jsonb_build_array(
        jsonb_build_object('label', 'تقييم المدربين', 'done', exists(select 1 from instructor_reviews r where r.course_id = m.id and r.reviewer_id = auth.uid()), 'href', '/ops/course?id=' || m.id || '&tab=report'),
        jsonb_build_object('label', 'تقييم الأنشطة', 'done', not exists(select 1 from course_day_activities d where d.course_id = m.id) or exists(select 1 from activity_reviews r where r.course_id = m.id), 'href', '/ops/course?id=' || m.id || '&tab=report'),
        jsonb_build_object('label', 'تقييم اللوجستيات', 'done', exists(select 1 from course_logistics_reviews r where r.course_id = m.id), 'href', '/ops/course?id=' || m.id || '&tab=report'),
        jsonb_build_object('label', 'وصول حافلة العودة', 'done', exists(select 1 from bus_trips b where b.course_id = m.id and b.direction = 'return' and b.arrived_at is not null), 'href', '/ops/course?id=' || m.id || '&tab=report'))
    end) order by m.start_date), '[]')
  from mine m, today t
$$;
grant execute on function public.my_lead_courses() to authenticated;
revoke execute on function public.my_lead_courses() from anon;

-- reminders to the course lead: 2 and 5 days after the end while the report is missing
create or replace function public.lead_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int := 0; today date := (now() at time zone 'Asia/Riyadh')::date; leads uuid[];
begin
  for c in select x.* from courses x where x.deleted_at is null and x.lifecycle_status in ('in_progress','completed','closed')
             and today - (x.start_date + x.days - 1) in (2, 5)
             and (not exists(select 1 from instructor_reviews r where r.course_id = x.id) or not exists(select 1 from course_logistics_reviews r where r.course_id = x.id)) loop
    leads := array[c.trainer_id, c.coordinator_id] || array(select i.profile_id from course_instructors ci join instructors i on i.id = ci.instructor_id
               where ci.course_id = c.id and ci.assigned_role = 'lead' and ci.assignment_status = 'confirmed');
    perform notify_users(leads, 'ops_lead_report', 'تقرير ما بعد الكورس: ' || c.name,
      'قيّم المدربين والأنشطة واللوجستيات — خمس دقائق تكفي، وبدونها لا تظهر مؤشرات الإدارات', '/ops/course?id=' || c.id || '&tab=report', 'lead-report:' || c.id || ':' || today);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.lead_reminders() from anon, authenticated;

-- ------------------------------------------------------------------ 8. Sunday-morning summary to each director
create or replace function public.weekly_digest(p_force boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare v_local timestamp := now() at time zone 'Asia/Riyadh'; today date := v_local::date; d record; v jsonb; m jsonb; body text; wk text; n int := 0; who uuid[];
begin
  if not p_force and (extract(dow from v_local) <> 0 or extract(hour from v_local) < 7) then return 0; end if;
  wk := to_char(today, 'IYYY-IW');
  for d in select code, name_ar, id from departments where code in ('OPS','PRG','INS','PTC','SAS','LGS') and is_active loop
    v := directorate_dashboard_raw(d.code, today - 30, today + 7);
    m := v->'main';
    body := coalesce(m->>'label', '') || ': ' || case when m->>'status' = 'measuring' then 'قيد القياس' else coalesce(m->>'value', '—') || coalesce(' ' || (m->>'unit'), '') end
         || ' (الهدف ' || coalesce(m->>'target', '—') || ')';
    body := body || coalesce(' • ' || (select string_agg(a.title, ' • ') from (select title from ops_alerts where dir_code = d.code and status = 'open'
               order by (level = 'red') desc, due_at limit 3) a), ' • لا تنبيهات مفتوحة');
    body := body || ' • كورسات هذا الأسبوع: ' || (select count(*) from courses c where c.deleted_at is null and c.lifecycle_status not in ('cancelled','draft')
               and c.start_date <= today + 6 and c.start_date + c.days - 1 >= today);
    who := dept_managers(d.id) || case when d.code = 'OPS' then ops_directors() else '{}'::uuid[] end;
    perform notify_users(who, 'ops_weekly', 'ملخص الأسبوع — ' || d.name_ar, body, '/ops/dashboards?d=' || d.code, 'weekly:' || d.code || ':' || wk);
    n := n + coalesce(cardinality(who), 0);
  end loop;
  return n;
end $$;
revoke execute on function public.weekly_digest(boolean) from anon, authenticated;

-- one call from the journey tick
create or replace function public.ops_cycle() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a jsonb;
begin
  a := sync_ops_alerts();
  return a || jsonb_build_object('call_invites', advance_calls(), 'lead_reminders', lead_reminders(), 'weekly', weekly_digest());
end $$;
revoke execute on function public.ops_cycle() from anon, authenticated;
