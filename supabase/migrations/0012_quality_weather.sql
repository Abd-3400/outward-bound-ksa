-- =====================================================================
-- 0012 — Measurement for every directorate, and weather per site.
--  * After each course: participants rate each instructor and each activity, and rate themselves
--    (before the course, after it, and a month later); the course leader rates the instructors, the
--    activities and the logistics; the bus supervisor records departure and arrival times.
--  * Weather: the forecast for each course's site, rules per activity type, a critical readiness item
--    "مراجعة الطقس" that holds GO until the safety team decides, and the weather saved with incidents.
--  * KPI targets and one dashboard per directorate (directorate_dashboard) plus org figures for
--    upper management (org_kpis, with a capacity forecast).
-- Safe to re-run.
-- =====================================================================

-- ------------------------------------------------------------------ KPI targets
create table if not exists kpi_targets (
  key text primary key,
  label_ar text not null,
  target numeric not null,
  direction text not null check (direction in ('higher','lower')),
  unit text not null default '%',
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id)
);
insert into kpi_targets(key, label_ar, target, direction, unit) values
  ('full_delivery',     'التنفيذ الكامل',                         90,  'higher', '%'),
  ('activity_score',    'تقييم الأنشطة',                          4.0, 'higher', '/5'),
  ('plan_fast',         'طلبات خُطّطت خلال 5 أيام عمل',            90,  'higher', '%'),
  ('cohort_coverage',   'الدفعات المخططة من المطلوبة',             100, 'higher', '%'),
  ('instructor_score',  'متوسط تقييم المدربين',                    4.5, 'higher', '/5'),
  ('staffed_7d',        'كورسات اكتمل طاقمها قبل 7 أيام',           100, 'higher', '%'),
  ('utilization',       'إشغال المدربين',                          70,  'higher', '%'),
  ('improvement',       'نسبة تحسّن المشاركين',                     75,  'higher', '%'),
  ('response_rate',     'نسبة الردود على الاستبيان',               60,  'higher', '%'),
  ('files_72h',         'ملفات مكتملة قبل 72 ساعة',                100, 'higher', '%'),
  ('attendance',        'الحضور مقابل المطلوب',                    90,  'higher', '%'),
  ('satisfaction',      'رضا المشاركين',                           4.3, 'higher', '/5'),
  ('followup_rate',     'الرد على متابعة الشهر',                   40,  'higher', '%'),
  ('incident_rate',     'الحوادث لكل 1000 يوم-مشارك',              2,   'lower',  ''),
  ('actions_on_time',   'إجراءات تصحيحية أُغلقت في موعدها',        90,  'higher', '%'),
  ('site_inspected',    'كورسات فُحص موقعها قبلها',                100, 'higher', '%'),
  ('permits_ok',        'مواقع تصاريحها سارية',                    100, 'higher', '%'),
  ('logistics_ok',      'كورسات بلا مشكلة لوجستية',                95,  'higher', '%'),
  ('prep_48h',          'كورسات جُهّزت قبل 48 ساعة',               100, 'higher', '%'),
  ('bus_on_time',       'رحلات الباص في وقتها',                    95,  'higher', '%')
on conflict (key) do nothing;
alter table kpi_targets enable row level security;
drop policy if exists kpi_read on kpi_targets;
create policy kpi_read on kpi_targets for select to authenticated using (true);
drop policy if exists kpi_upd on kpi_targets;
create policy kpi_upd on kpi_targets for update to authenticated using (has_perm('settings.manage')) with check (has_perm('settings.manage'));
grant select, update (target, updated_at, updated_by) on kpi_targets to authenticated;

-- green: meets the target; amber: within 10% (25% for "lower is better"); red: beyond
create or replace function public.kpi(p_key text, p_value numeric, p_hint text default null, p_href text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t kpi_targets; st text;
begin
  select * into t from kpi_targets where key = p_key;
  if p_value is null then st := 'none';
  elsif t.direction = 'lower' then
    st := case when p_value <= t.target then 'green' when p_value <= t.target * 1.25 then 'amber' else 'red' end;
  else
    st := case when p_value >= t.target then 'green' when p_value >= t.target * 0.9 then 'amber' else 'red' end;
  end if;
  return jsonb_build_object('key', p_key, 'label', t.label_ar, 'value', round(p_value, 2), 'target', t.target, 'unit', t.unit,
    'direction', t.direction, 'status', st, 'hint', p_hint, 'href', p_href);
end $$;
revoke execute on function public.kpi(text, numeric, text, text) from anon, authenticated;

-- ------------------------------------------------------------------ who leads a course
create or replace function public.is_course_lead(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from courses x where x.id = c and (x.trainer_id = auth.uid() or x.coordinator_id = auth.uid()))
      or exists(select 1 from course_instructors ci join instructors i on i.id = ci.instructor_id
                 where ci.course_id = c and ci.assigned_role = 'lead' and ci.assignment_status = 'confirmed' and i.profile_id = auth.uid())
$$;
grant execute on function public.is_course_lead(uuid) to authenticated;

-- ------------------------------------------------------------------ participants rate instructors and activities
create table if not exists instructor_feedback (
  participant_id uuid not null references participants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  instructor_id uuid not null references instructors(id) on delete cascade,
  clarity int not null check (clarity between 1 and 5),
  safety int not null check (safety between 1 and 5),
  rapport int not null check (rapport between 1 and 5),
  group_mgmt int not null check (group_mgmt between 1 and 5),
  motivation int not null check (motivation between 1 and 5),
  comment text check (comment is null or length(comment) <= 1000),
  created_at timestamptz not null default now(),
  primary key (participant_id, instructor_id)
);
create index if not exists instructor_feedback_course_idx on instructor_feedback(course_id);
create index if not exists instructor_feedback_instr_idx on instructor_feedback(instructor_id);

create table if not exists activity_feedback (
  participant_id uuid not null references participants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  activity_id uuid not null references activities(id) on delete cascade,
  benefit int not null check (benefit between 1 and 5),
  enjoyment int not null check (enjoyment between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (participant_id, activity_id)
);
create index if not exists activity_feedback_course_idx on activity_feedback(course_id);

-- participants rate themselves before the course, after it, and a month later
create table if not exists participant_assessments (
  participant_id uuid not null references participants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  phase text not null check (phase in ('pre','post','followup')),
  teamwork int not null check (teamwork between 1 and 5),
  leadership int not null check (leadership between 1 and 5),
  confidence int not null check (confidence between 1 and 5),
  communication int not null check (communication between 1 and 5),
  responsibility int not null check (responsibility between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (participant_id, phase)
);
create index if not exists participant_assessments_course_idx on participant_assessments(course_id);

create or replace function public.assessment_status_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.phase = 'pre' then update participants set pre_assessment_status = 'done' where id = new.participant_id;
  elsif new.phase = 'post' then update participants set post_assessment_status = 'done' where id = new.participant_id; end if;
  return null;
end $$;
drop trigger if exists assessment_status_sync on participant_assessments;
create trigger assessment_status_sync after insert on participant_assessments for each row execute function assessment_status_sync();

-- ------------------------------------------------------------------ the course leader's report
create table if not exists instructor_reviews (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  instructor_id uuid not null references instructors(id) on delete cascade,
  reviewer_id uuid not null references profiles(id) default auth.uid(),
  clarity int not null check (clarity between 1 and 5),
  safety int not null check (safety between 1 and 5),
  rapport int not null check (rapport between 1 and 5),
  group_mgmt int not null check (group_mgmt between 1 and 5),
  motivation int not null check (motivation between 1 and 5),
  strengths text,
  improvements text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (course_id, instructor_id, reviewer_id)
);
create table if not exists activity_reviews (
  course_id uuid not null references courses(id) on delete cascade,
  activity_id uuid not null references activities(id) on delete cascade,
  success int not null check (success between 1 and 5),
  issue text,
  reviewed_by uuid references profiles(id) default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (course_id, activity_id)
);
create table if not exists course_logistics_reviews (
  course_id uuid primary key references courses(id) on delete cascade,
  transport_on_time boolean,
  catering_on_time boolean,
  catering_sufficient boolean,
  equipment_complete boolean,
  accommodation_ready boolean,
  transport_supplier_id uuid references suppliers(id) on delete set null,
  catering_supplier_id uuid references suppliers(id) on delete set null,
  accommodation_supplier_id uuid references suppliers(id) on delete set null,
  notes text,
  has_issue boolean generated always as (
    coalesce(transport_on_time = false, false) or coalesce(catering_on_time = false, false) or coalesce(catering_sufficient = false, false)
    or coalesce(equipment_complete = false, false) or coalesce(accommodation_ready = false, false)) stored,
  reviewed_by uuid references profiles(id) default auth.uid(),
  reviewed_at timestamptz not null default now()
);
create table if not exists bus_trips (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  direction text not null check (direction in ('outbound','return')),
  planned_at timestamptz not null,
  departed_at timestamptz,
  arrived_at timestamptz,
  supplier_id uuid references suppliers(id) on delete set null,
  notes text,
  recorded_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (course_id, direction),
  check (arrived_at is null or departed_at is null or arrived_at >= departed_at)
);

-- nobody rates themselves
create or replace function public.instructor_review_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists(select 1 from instructors where id = new.instructor_id and profile_id = new.reviewer_id) then
    raise exception 'لا يقيّم المدرب نفسه';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists instructor_review_guard on instructor_reviews;
create trigger instructor_review_guard before insert or update on instructor_reviews for each row execute function instructor_review_guard();

do $$
declare t text;
begin
  foreach t in array array['instructor_feedback','activity_feedback','participant_assessments','instructor_reviews','activity_reviews','course_logistics_reviews','bus_trips'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %1$s_read on %1$I', t);
    execute format('create policy %1$s_read on %1$I for select to authenticated using (can_see_course(course_id))', t);
  end loop;
  -- participant answers come only through the public form functions
  foreach t in array array['instructor_reviews','activity_reviews','course_logistics_reviews'] loop
    execute format('drop policy if exists %1$s_write on %1$I', t);
    execute format('create policy %1$s_write on %1$I for all to authenticated using (is_course_lead(course_id) or has_perm(''instructors.manage'')) with check (is_course_lead(course_id) or has_perm(''instructors.manage''))', t);
  end loop;
  execute 'drop policy if exists bus_trips_write on bus_trips';
  execute 'create policy bus_trips_write on bus_trips for all to authenticated using (is_course_staff(course_id) or is_course_lead(course_id) or has_perm(''logistics.manage'')) with check (is_course_staff(course_id) or is_course_lead(course_id) or has_perm(''logistics.manage''))';
  -- the instructor's own review goes through the policy above, the logistics review stays with logistics too
  execute 'drop policy if exists clr_logistics on course_logistics_reviews';
  execute 'create policy clr_logistics on course_logistics_reviews for all to authenticated using (has_perm(''logistics.manage'')) with check (has_perm(''logistics.manage''))';
  foreach t in array array['instructor_reviews','activity_reviews','course_logistics_reviews','bus_trips','participant_assessments','instructor_feedback','activity_feedback'] loop
    execute format('drop trigger if exists audit_%1$s on %1$I', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$I for each row execute function audit_trigger()', t);
  end loop;
end $$;
grant select on instructor_feedback, activity_feedback, participant_assessments to authenticated;
grant select, insert, update, delete on instructor_reviews, activity_reviews, course_logistics_reviews, bus_trips to authenticated;

-- ------------------------------------------------------------------ the public forms (participants have no login)
create or replace function public.get_feedback_form(token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p participants; c courses;
begin
  select * into p from participants where feedback_token = token;
  if not found then return null; end if;
  select * into c from courses where id = p.course_id;
  return jsonb_build_object(
    'name', p.full_name, 'course', c.name, 'start_date', c.start_date, 'days', c.days,
    'submitted', exists(select 1 from feedback_responses where participant_id = p.id),
    'instructors', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.full_name) order by ci.assigned_role = 'lead' desc, i.full_name)
        from course_instructors ci join instructors i on i.id = ci.instructor_id
       where ci.course_id = c.id and ci.assignment_status = 'confirmed'), '[]'),
    'activities', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name_ar) order by a.name_ar)
        from activities a where a.id in (select activity_id from course_day_activities where course_id = c.id)), '[]'),
    'post_done', exists(select 1 from participant_assessments where participant_id = p.id and phase = 'post'));
end $$;

-- answers: [q1..q5]; instructors: [{id, clarity, safety, rapport, group_mgmt, motivation, comment}];
-- activities: [{id, benefit, enjoyment}]; self: {teamwork, leadership, confidence, communication, responsibility}
create or replace function public.submit_course_feedback(token uuid, answers int[], note text, instructors jsonb, activities jsonb, self jsonb)
returns boolean
language plpgsql security definer set search_path = public as $$
declare p participants; x jsonb; ok boolean;
  v1 int; v2 int; v3 int; v4 int; v5 int;
begin
  select * into p from participants where feedback_token = token;
  if not found or array_length(answers, 1) <> 5 then return false; end if;
  if (select min(a) from unnest(answers) a) < 1 or (select max(a) from unnest(answers) a) > 5 then return false; end if;
  insert into feedback_responses(participant_id, course_id, q1, q2, q3, q4, q5, comment)
  values (p.id, p.course_id, answers[1], answers[2], answers[3], answers[4], answers[5], nullif(left(coalesce(note, ''), 2000), ''))
  on conflict (participant_id) do nothing;
  ok := found;
  if not ok then return false; end if;
  for x in select * from jsonb_array_elements(coalesce(instructors, '[]')) loop
    v1 := (x->>'clarity')::int; v2 := (x->>'safety')::int; v3 := (x->>'rapport')::int; v4 := (x->>'group_mgmt')::int; v5 := (x->>'motivation')::int;
    if least(v1, v2, v3, v4, v5) >= 1 and greatest(v1, v2, v3, v4, v5) <= 5
       and exists(select 1 from course_instructors where course_id = p.course_id and instructor_id = (x->>'id')::uuid and assignment_status = 'confirmed') then
      insert into instructor_feedback(participant_id, course_id, instructor_id, clarity, safety, rapport, group_mgmt, motivation, comment)
      values (p.id, p.course_id, (x->>'id')::uuid, v1, v2, v3, v4, v5, nullif(left(coalesce(x->>'comment', ''), 1000), ''))
      on conflict do nothing;
    end if;
  end loop;
  for x in select * from jsonb_array_elements(coalesce(activities, '[]')) loop
    v1 := (x->>'benefit')::int; v2 := (x->>'enjoyment')::int;
    if least(v1, v2) >= 1 and greatest(v1, v2) <= 5
       and exists(select 1 from course_day_activities where course_id = p.course_id and activity_id = (x->>'id')::uuid) then
      insert into activity_feedback(participant_id, course_id, activity_id, benefit, enjoyment) values (p.id, p.course_id, (x->>'id')::uuid, v1, v2)
      on conflict do nothing;
    end if;
  end loop;
  if self is not null and jsonb_typeof(self) = 'object' then
    v1 := (self->>'teamwork')::int; v2 := (self->>'leadership')::int; v3 := (self->>'confidence')::int; v4 := (self->>'communication')::int; v5 := (self->>'responsibility')::int;
    if least(v1, v2, v3, v4, v5) >= 1 and greatest(v1, v2, v3, v4, v5) <= 5 then
      insert into participant_assessments(participant_id, course_id, phase, teamwork, leadership, confidence, communication, responsibility)
      values (p.id, p.course_id, 'post', v1, v2, v3, v4, v5) on conflict do nothing;
    end if;
  end if;
  return true;
exception when invalid_text_representation then return false;
end $$;

create or replace function public.get_assessment_form(token uuid, p_phase text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p participants; c courses;
begin
  if p_phase not in ('pre','followup') then return null; end if;
  select * into p from participants where feedback_token = token;
  if not found then return null; end if;
  select * into c from courses where id = p.course_id;
  return jsonb_build_object('name', p.full_name, 'course', c.name, 'start_date', c.start_date, 'phase', p_phase,
    'submitted', exists(select 1 from participant_assessments where participant_id = p.id and phase = p_phase));
end $$;

create or replace function public.submit_assessment(token uuid, p_phase text, vals int[]) returns boolean
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  if p_phase not in ('pre','followup') or array_length(vals, 1) <> 5 then return false; end if;
  if (select min(a) from unnest(vals) a) < 1 or (select max(a) from unnest(vals) a) > 5 then return false; end if;
  select * into p from participants where feedback_token = token;
  if not found then return false; end if;
  insert into participant_assessments(participant_id, course_id, phase, teamwork, leadership, confidence, communication, responsibility)
  values (p.id, p.course_id, p_phase, vals[1], vals[2], vals[3], vals[4], vals[5]) on conflict do nothing;
  return found;
end $$;
grant execute on function public.get_feedback_form(uuid), public.submit_course_feedback(uuid, int[], text, jsonb, jsonb, jsonb),
  public.get_assessment_form(uuid, text), public.submit_assessment(uuid, text, int[]) to anon, authenticated;

-- ------------------------------------------------------------------ scores (used by the dashboards and the instructor card)
create or replace view instructor_course_items as
with p as (
  select course_id, instructor_id, count(*) n, avg(clarity) clarity, avg(safety) safety, avg(rapport) rapport, avg(group_mgmt) group_mgmt, avg(motivation) motivation
    from instructor_feedback group by 1, 2),
r as (
  select course_id, instructor_id, count(*) n, avg(clarity) clarity, avg(safety) safety, avg(rapport) rapport, avg(group_mgmt) group_mgmt, avg(motivation) motivation
    from instructor_reviews group by 1, 2),
j as (
  select coalesce(p.course_id, r.course_id) course_id, coalesce(p.instructor_id, r.instructor_id) instructor_id, coalesce(p.n, 0) participant_n, coalesce(r.n, 0) review_n,
         p.clarity pc, p.safety ps, p.rapport pr, p.group_mgmt pg, p.motivation pm, r.clarity rc, r.safety rs, r.rapport rr, r.group_mgmt rg, r.motivation rm
    from p full join r on r.course_id = p.course_id and r.instructor_id = p.instructor_id)
select j.course_id, j.instructor_id, c.start_date, j.participant_n, j.review_n, v.item,
       v.p_score, v.r_score,
       -- participants and the course leader count equally when both exist
       round(case when v.p_score is null then v.r_score when v.r_score is null then v.p_score else (v.p_score + v.r_score) / 2 end, 2) as score
  from j join courses c on c.id = j.course_id
  cross join lateral (values ('clarity', j.pc, j.rc), ('safety', j.ps, j.rs), ('rapport', j.pr, j.rr), ('group_mgmt', j.pg, j.rg), ('motivation', j.pm, j.rm)) v(item, p_score, r_score);
revoke all on instructor_course_items from anon, authenticated;

create or replace function public.item_label(i text) returns text language sql immutable as $$
  select case i when 'clarity' then 'وضوح الشرح' when 'safety' then 'الحرص على السلامة' when 'rapport' then 'التعامل مع المشاركين'
                when 'group_mgmt' then 'إدارة المجموعة' when 'motivation' then 'التحفيز' else i end
$$;

-- an item below 3.5 in the instructor's last two rated courses → needs training in it
create or replace view instructor_flags as
with s as (
  select instructor_id, item, score, start_date, row_number() over (partition by instructor_id, item order by start_date desc, course_id) rn
    from instructor_course_items where score is not null)
select instructor_id, item, round(avg(score), 2) as recent_score
  from s where rn <= 2 group by instructor_id, item having count(*) = 2 and max(score) < 3.5;
revoke all on instructor_flags from anon, authenticated;

create or replace view activity_course_scores as
with p as (select course_id, activity_id, count(*) n, avg(benefit) benefit, avg(enjoyment) enjoyment from activity_feedback group by 1, 2)
select coalesce(p.course_id, r.course_id) course_id, coalesce(p.activity_id, r.activity_id) activity_id, coalesce(p.n, 0) n,
       p.benefit, p.enjoyment, r.success::numeric success, r.issue,
       round((coalesce(p.benefit, 0) + coalesce(p.enjoyment, 0) + coalesce(r.success, 0))
             / nullif((p.benefit is not null)::int + (p.enjoyment is not null)::int + (r.success is not null)::int, 0), 2) as overall
  from p full join activity_reviews r on r.course_id = p.course_id and r.activity_id = p.activity_id;
revoke all on activity_course_scores from anon, authenticated;

-- participants' activity averages for one course, for staff who can see the course
create or replace function public.course_activity_scores(c uuid) returns table(activity_id uuid, benefit numeric, enjoyment numeric, responses bigint)
language sql stable security definer set search_path = public as $$
  select s.activity_id, round(s.benefit, 2), round(s.enjoyment, 2), s.n from activity_course_scores s where s.course_id = c and can_see_course(c)
$$;
revoke all on function public.course_activity_scores(uuid) from anon, public;
grant execute on function public.course_activity_scores(uuid) to authenticated;

create or replace function public.instructor_scorecard(p_instructor uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare items jsonb; courses jsonb; overall numeric; flags jsonb; reviews jsonb;
begin
  if not (has_perm('instructors.view') or exists(select 1 from instructors where id = p_instructor and profile_id = auth.uid())) then
    raise exception 'لا تملك صلاحية عرض تقييمات المدربين';
  end if;
  select jsonb_agg(jsonb_build_object('item', item, 'label', item_label(item), 'score', s, 'participants', ps, 'leader', rs) order by s desc nulls last), avg(s)
    into items, overall
    from (select item, round(avg(score), 2) s, round(avg(p_score), 2) ps, round(avg(r_score), 2) rs from instructor_course_items where instructor_id = p_instructor group by item) x;
  select jsonb_agg(row_to_json(x) order by x.start_date desc) into courses from (
    select c.id, c.name, c.start_date, max(i.participant_n) participants, max(i.review_n) reviews, round(avg(i.score), 2) score
      from instructor_course_items i join courses c on c.id = i.course_id
     where i.instructor_id = p_instructor group by c.id, c.name, c.start_date order by c.start_date desc limit 10) x;
  select jsonb_agg(jsonb_build_object('item', item, 'label', item_label(item), 'score', recent_score)) into flags from instructor_flags where instructor_id = p_instructor;
  select jsonb_agg(jsonb_build_object('course', y.course, 'at', y.at, 'text', y.txt, 'source', y.source) order by y.at desc) into reviews from (
    select c.name course, f.created_at at, f.comment txt, 'participant' source
      from instructor_feedback f join courses c on c.id = f.course_id where f.instructor_id = p_instructor and f.comment is not null
    union all
    select c.name, r.updated_at, concat_ws(' — ', 'نقاط القوة: ' || r.strengths, 'للتحسين: ' || r.improvements), 'leader'
      from instructor_reviews r join courses c on c.id = r.course_id where r.instructor_id = p_instructor and (r.strengths is not null or r.improvements is not null)
    order by 2 desc limit 15) y;
  return jsonb_build_object('overall', round(overall, 2), 'items', coalesce(items, '[]'), 'courses', coalesce(courses, '[]'), 'flags', coalesce(flags, '[]'),
    'comments', coalesce(reviews, '[]'));
end $$;
grant execute on function public.instructor_scorecard(uuid) to authenticated;

-- ------------------------------------------------------------------ weather
alter table activities add column if not exists weather_tags text[] not null default '{}';

create table if not exists weather_rules (
  code text primary key,
  label_ar text not null,
  metric text not null check (metric in ('precip_mm','precip_prob','wind_kmh','gust_kmh','temp_max','temp_min','thunder')),
  op text not null check (op in ('>=','<=')),
  threshold numeric not null,
  level text not null check (level in ('red','amber')),
  applies_to text not null default 'all' check (applies_to in ('all','wadi','height','water','long_walk','exposed','overnight')),
  advice text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id)
);
insert into weather_rules(code, label_ar, metric, op, threshold, level, applies_to, advice, sort_order) values
  ('RAIN_WADI',  'أمطار على أنشطة الأودية',   'precip_mm',   '>=', 2,  'red',   'wadi',      'إيقاف أي نشاط في الأودية ومجاري السيول', 1),
  ('RAIN_PROB',  'احتمال أمطار مرتفع',        'precip_prob', '>=', 60, 'amber', 'wadi',      'راجع مسارات الأودية وجهّز بديلًا', 2),
  ('RAIN_ANY',   'أمطار متوقعة',              'precip_mm',   '>=', 5,  'amber', 'all',       'راجع المسارات والتجهيزات والمبيت', 3),
  ('GUST_HEIGHT','هبات رياح على الأنشطة المرتفعة','gust_kmh', '>=', 40, 'red',   'height',    'إيقاف الحبال العالية والتسلق', 4),
  -- MET Norway gives gusts only in the Nordic area: in Saudi Arabia the sustained wind decides for heights
  ('WIND_HEIGHT','رياح على الأنشطة المرتفعة','wind_kmh', '>=', 30, 'red',   'height',    'إيقاف الحبال العالية والتسلق والمسير على الحواف', 4),
  ('WIND_WATER', 'رياح على الأنشطة المائية',  'wind_kmh',    '>=', 25, 'red',   'water',     'إيقاف الأنشطة البحرية والمائية', 5),
  ('WIND_ALL',   'رياح قوية',                 'wind_kmh',    '>=', 50, 'red',   'all',       'إيقاف الأنشطة المكشوفة', 6),
  ('HEAT_RED',   'حرارة شديدة',               'temp_max',    '>=', 45, 'red',   'all',       'إيقاف الأنشطة النهارية المكشوفة', 7),
  ('HEAT_AMBER', 'حرارة عالية',               'temp_max',    '>=', 40, 'amber', 'all',       'نقل الأنشطة الشاقة للصباح الباكر والمساء، وماء إضافي', 8),
  ('COLD_NIGHT', 'برد ليلي',                  'temp_min',    '<=', 5,  'amber', 'overnight', 'تأكد من أكياس النوم والملابس الدافئة', 9),
  ('THUNDER',    'عواصف رعدية',               'thunder',     '>=', 1,  'red',   'all',       'إيقاف كل نشاط مكشوف فورًا عند البرق', 10)
on conflict (code) do nothing;

create table if not exists course_weather (
  course_id uuid not null references courses(id) on delete cascade,
  day date not null,
  precip_mm numeric, precip_prob numeric, wind_kmh numeric, gust_kmh numeric, temp_max numeric, temp_min numeric,
  thunder boolean not null default false,
  symbol text,
  fetched_at timestamptz not null default now(),
  primary key (course_id, day)
);
create table if not exists weather_decisions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  decision text not null check (decision in ('proceed','modify','postpone')),
  reason text not null check (length(trim(reason)) > 4),
  risks jsonb not null default '[]',
  decided_by uuid references profiles(id) default auth.uid(),
  decided_at timestamptz not null default now()
);
create index if not exists weather_decisions_course_idx on weather_decisions(course_id, decided_at desc);
alter table incidents add column if not exists weather jsonb;

alter table weather_rules enable row level security;
alter table course_weather enable row level security;
alter table weather_decisions enable row level security;
drop policy if exists wr_read on weather_rules;
create policy wr_read on weather_rules for select to authenticated using (has_ops_access() or is_admin());
drop policy if exists wr_write on weather_rules;
create policy wr_write on weather_rules for all to authenticated using (has_perm('safety.manage')) with check (has_perm('safety.manage'));
drop policy if exists cw_read on course_weather;
create policy cw_read on course_weather for select to authenticated using (can_see_course(course_id));
drop policy if exists wd_read on weather_decisions;
create policy wd_read on weather_decisions for select to authenticated using (can_see_course(course_id));
grant select, insert, update, delete on weather_rules to authenticated;
grant select on course_weather, weather_decisions to authenticated;
drop trigger if exists audit_weather_rules on weather_rules;
create trigger audit_weather_rules after insert or update or delete on weather_rules for each row execute function audit_trigger();
drop trigger if exists audit_weather_decisions on weather_decisions;
create trigger audit_weather_decisions after insert or update or delete on weather_decisions for each row execute function audit_trigger();

create or replace function public.weather_value(w course_weather, metric text) returns numeric language sql immutable as $$
  select case metric when 'precip_mm' then w.precip_mm when 'precip_prob' then w.precip_prob when 'wind_kmh' then w.wind_kmh
    when 'gust_kmh' then w.gust_kmh when 'temp_max' then w.temp_max when 'temp_min' then w.temp_min when 'thunder' then w.thunder::int end
$$;

-- every rule a course day breaks, with the activities it touches that day (rules for one kind of activity need one that day)
create or replace view course_weather_risks as
select * from (
  select w.course_id, w.day, (w.day - c.start_date + 1) as day_no, r.code, r.label_ar, r.level, r.advice, r.metric, r.threshold, r.applies_to,
         weather_value(w, r.metric) as value,
         coalesce((select array_agg(distinct a.name_ar) from course_day_activities d join activities a on a.id = d.activity_id
                    where d.course_id = w.course_id and d.day = (w.day - c.start_date + 1)
                      and (r.applies_to = 'all' or r.applies_to = any(a.weather_tags))), '{}') as activities
    from course_weather w join courses c on c.id = w.course_id
    cross join weather_rules r
   where r.is_active and weather_value(w, r.metric) is not null
     and ((r.op = '>=' and weather_value(w, r.metric) >= r.threshold) or (r.op = '<=' and weather_value(w, r.metric) <= r.threshold))
) x where applies_to = 'all' or cardinality(activities) > 0;
revoke all on course_weather_risks from anon;
grant select on course_weather_risks to authenticated;
alter view course_weather_risks set (security_invoker = true);

create or replace function public.weather_reviewers(c uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select array(select distinct u from (
    select p.id u from profiles p join departments d on d.id = p.department_id
     where p.active and d.code in ('SAFE','SAS')
    union all select trainer_id from courses where id = c
    union all select coordinator_id from courses where id = c
    union all select i.profile_id from course_instructors ci join instructors i on i.id = ci.instructor_id
     where ci.course_id = c and ci.assigned_role = 'lead' and ci.assignment_status = 'confirmed') s where u is not null)
$$;
revoke execute on function public.weather_reviewers(uuid) from anon, authenticated;

-- After each forecast refresh (service role): risky courses starting within 3 days (or running) get the critical
-- readiness item "مراجعة الطقس" (which holds GO), the safety team and the course leader are told, and a risk that
-- appears after the last decision opens the item again. During a course the leader gets a morning summary.
create or replace function public.apply_weather_risks() returns int
language plpgsql security definer set search_path = public as $$
declare c record; item course_readiness_checks; dec weather_decisions; keys text[]; n int := 0; cat uuid; dep uuid;
  today date := (now() at time zone 'Asia/Riyadh')::date; hr int := extract(hour from now() at time zone 'Asia/Riyadh'); summary text;
begin
  select id into cat from readiness_categories where code = 'SAFETY';
  select id into dep from departments where code = 'SAFE';
  for c in
    select x.id, x.name, x.start_date, x.days from courses x
     where x.deleted_at is null and x.lifecycle_status not in ('cancelled','closed','completed','no_go')
       and x.start_date <= today + 3 and x.start_date + x.days - 1 >= today
       and exists(select 1 from course_weather_risks r where r.course_id = x.id and r.day >= today)
  loop
    select array_agg(distinct r.day || ':' || r.code) into keys from course_weather_risks r where r.course_id = c.id and r.day >= today;
    select * into item from course_readiness_checks where course_id = c.id and item_title = 'مراجعة الطقس' limit 1;
    select * into dec from weather_decisions where course_id = c.id order by decided_at desc limit 1;
    if item.id is null then
      insert into course_readiness_checks(course_id, category_id, item_title, requirement_description, responsible_department_id, status, is_critical, due_date, sort_order)
      values (c.id, cat, 'مراجعة الطقس', 'التوقعات تتجاوز حدود السلامة لبعض الأنشطة. قرار قسم السلامة مطلوب: نكمل، أو نعدّل الأنشطة، أو نؤجل.',
              dep, 'not_ready', true, greatest(c.start_date - 1, today), 50);
      n := n + 1;
    elsif item.status = 'ready' and dec.id is not null
          and exists(select 1 from unnest(keys) k where not (dec.risks ? k)) then
      update course_readiness_checks set status = 'not_ready', comments = 'ظهر خطر طقس جديد بعد آخر قرار' where id = item.id;
      n := n + 1;
    end if;
    perform notify_users(weather_reviewers(c.id), 'ops_weather', 'تنبيه طقس: ' || c.name,
      (select string_agg(distinct r.label_ar, '، ') from course_weather_risks r where r.course_id = c.id and r.day >= today) || ' — القرار مطلوب قبل الانطلاق',
      '/ops/course?id=' || c.id || '&tab=weather', 'weather:' || c.id || ':' || md5(array_to_string(keys, ',')));
  end loop;

  -- morning summary to the leader of each running course
  if hr >= 6 then
    for c in select x.id, x.name, x.trainer_id from courses x
              where x.deleted_at is null and x.lifecycle_status not in ('cancelled','closed','no_go')
                and x.start_date <= today and x.start_date + x.days - 1 >= today loop
      select concat('العظمى ', round(w.temp_max), '° / الصغرى ', round(w.temp_min), '° · رياح ', round(w.wind_kmh), ' كم/س',
                    case when coalesce(w.precip_mm, 0) > 0 then ' · أمطار ' || w.precip_mm || ' مم' else '' end,
                    coalesce(' · ' || (select string_agg(distinct r.label_ar || ': ' || r.advice, ' · ') from course_weather_risks r where r.course_id = c.id and r.day = today), ''))
        into summary from course_weather w where w.course_id = c.id and w.day = today;
      if summary is not null then
        perform notify_users(array(select distinct u from unnest(weather_reviewers(c.id) || c.trainer_id) u), 'ops_weather_daily',
          'طقس اليوم: ' || c.name, summary, '/ops/course?id=' || c.id || '&tab=weather', 'wx-morning:' || c.id || ':' || today);
      end if;
    end loop;
  end if;
  return n;
end $$;
revoke execute on function public.apply_weather_risks() from anon, authenticated;

-- The safety team decides: proceed / modify the activities / postpone. Proceed or modify closes the item.
create or replace function public.record_weather_decision(p_course uuid, p_decision text, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; keys jsonb; c courses; today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  if not (has_perm('safety.manage') or has_perm('readiness.decide')) then raise exception 'قرار الطقس لقسم السلامة أو صاحب قرار GO'; end if;
  if p_decision not in ('proceed','modify','postpone') then raise exception 'قرار غير معروف'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'اكتب سبب القرار'; end if;
  select * into c from courses where courses.id = p_course;
  select coalesce(jsonb_agg(distinct r.day || ':' || r.code), '[]') into keys from course_weather_risks r where r.course_id = p_course and r.day >= today;
  insert into weather_decisions(course_id, decision, reason, risks) values (p_course, p_decision, trim(p_reason), keys) returning weather_decisions.id into v_id;
  update course_readiness_checks
     set status = case when p_decision = 'postpone' then 'not_ready' else 'ready' end,
         comments = case p_decision when 'proceed' then 'نكمل كما هو: ' when 'modify' then 'نعدّل الأنشطة: ' else 'تأجيل: ' end || trim(p_reason),
         checked_by = auth.uid(), checked_at = now()
   where course_id = p_course and item_title = 'مراجعة الطقس';
  if p_decision = 'postpone' then
    perform notify_users(array(select p.id from profiles p join roles r on r.id = p.ops_role_id where r.key = 'ops_director' and p.active)
                         || c.coordinator_id, 'ops_weather', 'قرار تأجيل بسبب الطقس: ' || c.name, trim(p_reason), '/ops/course?id=' || p_course, 'wx-postpone:' || v_id);
  end if;
  return v_id;
end $$;
grant execute on function public.record_weather_decision(uuid, text, text) to authenticated;

-- the weather of the day is kept with each incident
create or replace function public.incident_weather() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.weather is null and new.course_id is not null then
    select to_jsonb(w) - 'course_id' into new.weather from course_weather w
     where w.course_id = new.course_id and w.day = (new.incident_datetime at time zone 'Asia/Riyadh')::date;
  end if;
  return new;
end $$;
drop trigger if exists incident_weather on incidents;
create trigger incident_weather before insert on incidents for each row execute function incident_weather();

-- ------------------------------------------------------------------ helpers for the dashboards
create or replace function public.course_attended(c uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(nullif((select count(*) from participants where course_id = c and attendance_status in ('attending','partial','completed')), 0),
                  nullif((select count(*) from bus_attendance where course_id = c and status = 'present'), 0),
                  (select count(*) from participants where course_id = c and (rsvp = 'confirmed' or registration_status = 'confirmed')))::int
$$;
revoke execute on function public.course_attended(uuid) from anon;

create or replace function public.alert(p_title text, p_detail text, p_href text, p_level text default 'red') returns jsonb
language sql immutable as $$ select jsonb_build_object('title', p_title, 'detail', p_detail, 'href', p_href, 'level', p_level) $$;

-- ------------------------------------------------------------------ office of the operations director
create or replace function public.dash_office(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; full_pct numeric; total int; alerts jsonb := '[]'; dirs jsonb := '[]';
  nogo int; esc int; wx int; d record; m jsonb;
begin
  with ended as (
    select c.id, c.start_date, c.planned_participants, course_attended(c.id) att,
           (c.go_no_go_decision = 'go' or exists(select 1 from go_no_go_decisions g where g.course_id = c.id and g.decision = 'go' and g.decided_at::date <= c.start_date)) go_ok,
           not exists(select 1 from incidents i where i.course_id = c.id and i.severity in ('major','critical')) safe,
           (select avg(q1) from feedback_responses f where f.course_id = c.id) sat
      from courses c
     where c.deleted_at is null and c.lifecycle_status <> 'cancelled'
       and c.start_date + c.days - 1 between p_from and least(p_to, today - 1))
  select count(*), round(100.0 * count(*) filter (where go_ok and safe and (planned_participants is null or att >= 0.9 * planned_participants) and (sat is null or sat >= 4)) / nullif(count(*), 0), 1)
    into total, full_pct from ended;

  select count(*) into nogo from courses c where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed','in_progress')
     and c.go_no_go_decision <> 'go' and c.start_date between today and today + 14;
  select count(*) into esc from issues where status = 'escalated';
  select count(*) into wx from course_readiness_checks r join courses c on c.id = r.course_id
   where r.item_title = 'مراجعة الطقس' and r.status <> 'ready' and c.start_date + c.days - 1 >= today;

  alerts := alerts || coalesce((select jsonb_agg(alert('بدون قرار انطلاق: ' || c.name, 'يبدأ ' || to_char(c.start_date, 'YYYY-MM-DD') || ' · الجاهزية ' || round(c.readiness_percentage) || '%', '/ops/course?id=' || c.id) order by c.start_date)
      from courses c where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed','in_progress')
       and c.go_no_go_decision <> 'go' and c.start_date between today and today + 14), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('عائق مصعّد: ' || i.title, coalesce(i.description, ''), '/ops/internal?tab=issues')) from issues i where i.status = 'escalated'), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('قرار طقس مطلوب: ' || c.name, 'يبدأ ' || to_char(c.start_date, 'YYYY-MM-DD'), '/ops/course?id=' || c.id || '&tab=weather'))
      from course_readiness_checks r join courses c on c.id = r.course_id where r.item_title = 'مراجعة الطقس' and r.status <> 'ready' and c.start_date + c.days - 1 >= today), '[]');

  for d in select code, name_ar from departments where kind = 'directorate' and is_active order by sort_order loop
    m := directorate_dashboard_raw(d.code, p_from, p_to)->'main';
    dirs := dirs || jsonb_build_object('code', d.code, 'name', d.name_ar, 'main', m);
    if m->>'status' = 'red' then
      alerts := alerts || jsonb_build_array(alert(d.name_ar || ': ' || (m->>'label') || ' تحت الهدف', 'الحالي ' || coalesce(m->>'value', '—') || ' · الهدف ' || (m->>'target'), '/ops/dashboards?d=' || d.code, 'amber'));
    end if;
  end loop;

  return jsonb_build_object(
    'main', kpi('full_delivery', full_pct, 'كورس «كامل»: انطلق بقرار GO، وحضر 90% من العدد المطلوب، وبلا حادث جسيم، ورضا 4 من 5 أو أكثر · ' || total || ' كورس انتهى في الفترة'),
    'support', jsonb_build_array(
      jsonb_build_object('label', 'كورسات خلال 14 يومًا بلا قرار انطلاق', 'value', nogo, 'status', case when nogo > 0 then 'amber' else 'green' end, 'href', '/ops/courses?status=no_decision'),
      jsonb_build_object('label', 'عوائق مصعّدة', 'value', esc, 'status', case when esc > 0 then 'red' else 'green' end, 'href', '/ops/internal?tab=issues'),
      jsonb_build_object('label', 'قرارات طقس معلّقة', 'value', wx, 'status', case when wx > 0 then 'red' else 'green' end, 'href', '/ops/dashboards?d=SAS')),
    'alerts', alerts,
    'lists', jsonb_build_array(jsonb_build_object('title', 'المؤشر الأهم لكل إدارة', 'kind', 'directorates', 'rows', dirs)));
end $$;

-- ------------------------------------------------------------------ programs and projects
create or replace function public.dash_prg(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; act numeric; fast numeric; cover numeric; open_n int; alerts jsonb := '[]'; ranking jsonb; reqs jsonb;
begin
  select round(avg(s.overall), 2) into act from activity_course_scores s join courses c on c.id = s.course_id where c.start_date between p_from and p_to;
  select round(100.0 * count(*) filter (where exists(select 1 from courses c where c.project_id = p.id and c.deleted_at is null and c.created_at <= p.created_at + interval '7 days'))
               / nullif(count(*), 0), 1)
    into fast from projects p where p.deleted_at is null and p.status <> 'cancelled' and p.created_at::date between p_from and p_to and p.created_at <= now() - interval '7 days';
  select round(100.0 * sum(least(cc.n, p.planned_cohorts)) / nullif(sum(p.planned_cohorts), 0), 1), count(*)
    into cover, open_n
    from projects p cross join lateral (select count(*) n from courses c where c.project_id = p.id and c.deleted_at is null and c.lifecycle_status <> 'cancelled') cc
   where p.deleted_at is null and p.status not in ('completed','cancelled');

  alerts := alerts || coalesce((select jsonb_agg(alert('طلب لم يُخطَّط: ' || p.project_name, 'وصل قبل ' || (today - p.created_at::date) || ' يومًا ولا توجد له كورسات', '/ops/project?id=' || p.id) order by p.created_at)
      from projects p where p.deleted_at is null and p.status not in ('completed','cancelled') and p.created_at < now() - interval '7 days'
       and not exists(select 1 from courses c where c.project_id = p.id and c.deleted_at is null)), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('نشاط تقييمه منخفض: ' || a.name_ar, 'التقييم ' || x.s || ' من 5 في ' || x.k || ' كورس — يحتاج قرار: تعديل أو استبدال', '/ops/dashboards?d=PRG', 'amber'))
      from (select activity_id, round(avg(overall), 2) s, count(*) k, sum(n) n from activity_course_scores s join courses c on c.id = s.course_id
             where c.start_date >= today - 365 group by activity_id) x join activities a on a.id = x.activity_id where x.s < 3.5 and x.n >= 5), '[]');

  select jsonb_agg(row_to_json(r) order by r.overall desc nulls last) into ranking from (
    select a.name_ar as name, count(distinct s.course_id) courses, sum(s.n) responses, round(avg(s.benefit), 2) benefit, round(avg(s.enjoyment), 2) enjoyment,
           round(avg(s.success), 2) success, round(avg(s.overall), 2) overall
      from activity_course_scores s join courses c on c.id = s.course_id join activities a on a.id = s.activity_id
     where c.start_date between p_from and p_to group by a.name_ar) r;
  select jsonb_agg(row_to_json(r) order by r.created_at desc) into reqs from (
    select p.id, p.project_code code, p.project_name name, coalesce(p.requesting_entity, cl.name) entity, p.planned_cohorts requested,
           (select count(*) from courses c where c.project_id = p.id and c.deleted_at is null and c.lifecycle_status <> 'cancelled') planned,
           p.status, p.created_at
      from projects p left join clients cl on cl.id = p.client_id where p.deleted_at is null and p.status not in ('completed','cancelled')) r;

  return jsonb_build_object(
    'main', kpi('activity_score', act, 'متوسط تقييم الأنشطة: استفادة المشاركين ومتعتهم، ونجاح النشاط في تقرير المدرب'),
    'support', jsonb_build_array(kpi('plan_fast', fast, 'طلبات الفترة التي صار لها كورسات خلال 7 أيام من استلامها', '/ops/projects'),
                                 kpi('cohort_coverage', cover, 'في الطلبات المفتوحة', '/ops/projects?status=open'),
                                 jsonb_build_object('label', 'طلبات تشغيل مفتوحة', 'value', open_n, 'status', 'none', 'href', '/ops/projects?status=open')),
    'alerts', alerts,
    'lists', jsonb_build_array(
      jsonb_build_object('title', 'ترتيب الأنشطة', 'kind', 'activities', 'rows', coalesce(ranking, '[]')),
      jsonb_build_object('title', 'طلبات التشغيل المفتوحة', 'kind', 'requests', 'rows', coalesce(reqs, '[]'))));
end $$;

-- ------------------------------------------------------------------ instructors
create or replace function public.dash_ins(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; v_score numeric; staffed numeric; util numeric; fa int; tired int; alerts jsonb := '[]'; ranking jsonb;
  active_n int; work_days int;
begin
  select round(avg(i.score), 2) into v_score from instructor_course_items i where i.start_date between p_from and p_to;

  with c7 as (
    select c.id, c.teams_count,
           (select count(*) from course_instructors ci where ci.course_id = c.id and ci.assignment_status = 'confirmed') conf,
           exists(select 1 from course_instructors ci where ci.course_id = c.id and ci.assignment_status = 'confirmed' and ci.assigned_role = 'lead') lead
      from courses c where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed') and c.start_date between today and today + 7)
  select round(100.0 * count(*) filter (where lead and conf >= teams_count) / nullif(count(*), 0), 1) into staffed from c7;

  select count(*) into active_n from instructors where status = 'active' and deleted_at is null and availability_status <> 'unavailable';
  select count(*) into work_days from generate_series(today::timestamp, (today + 29)::timestamp, interval '1 day') g where extract(dow from g) not in (5, 6);
  select round(100.0 * coalesce(sum(least(c.start_date + c.days - 1, today + 29) - greatest(c.start_date, today) + 1), 0) / nullif(active_n * work_days, 0), 1) into util
    from course_instructors ci join courses c on c.id = ci.course_id
   where ci.assignment_status = 'confirmed' and c.deleted_at is null and c.lifecycle_status <> 'cancelled'
     and c.start_date <= today + 29 and c.start_date + c.days - 1 >= today;

  select count(*) into fa from instructors where status = 'active' and deleted_at is null and first_aid_expiry is not null and first_aid_expiry <= today + 60;

  -- consecutive field days per instructor (next 30 days and the 14 before)
  with days as (
    select distinct ci.instructor_id, g::date d from course_instructors ci join courses c on c.id = ci.course_id
      cross join generate_series(c.start_date::timestamp, (c.start_date + c.days - 1)::timestamp, interval '1 day') g
     where ci.assignment_status = 'confirmed' and c.deleted_at is null and c.lifecycle_status <> 'cancelled'
       and c.start_date + c.days - 1 >= today - 14 and c.start_date <= today + 30),
  runs as (select instructor_id, d - (row_number() over (partition by instructor_id order by d))::int grp from days),
  lens as (select instructor_id, count(*) len from runs group by instructor_id, grp)
  select count(distinct instructor_id) into tired from lens where len > 6;

  alerts := alerts || coalesce((select jsonb_agg(alert('يحتاج تدريبًا: ' || i.full_name, item_label(f.item) || ' — ' || f.recent_score || ' في آخر كورسين', '/ops/instructor?id=' || i.id))
      from instructor_flags f join instructors i on i.id = f.instructor_id where i.status = 'active'), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('ينقصه مدربون: ' || x.name, 'يبدأ ' || to_char(x.start_date, 'YYYY-MM-DD') || ' · مؤكد ' || x.conf || ' من ' || x.teams_count || case when x.lead then '' else ' · بلا قائد' end, '/ops/course?id=' || x.id) order by x.start_date)
      from (select c.id, c.name, c.start_date, c.teams_count,
                   (select count(*) from course_instructors ci where ci.course_id = c.id and ci.assignment_status = 'confirmed') conf,
                   exists(select 1 from course_instructors ci where ci.course_id = c.id and ci.assignment_status = 'confirmed' and ci.assigned_role = 'lead') lead
              from courses c where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed') and c.start_date between today and today + 14) x
     where not x.lead or x.conf < x.teams_count), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert(case when first_aid_expiry < today then 'انتهت شهادة الإسعافات: ' else 'تنتهي شهادة الإسعافات: ' end || full_name,
        to_char(first_aid_expiry, 'YYYY-MM-DD'), '/ops/instructor?id=' || id, case when first_aid_expiry < today then 'red' else 'amber' end) order by first_aid_expiry)
      from instructors where status = 'active' and deleted_at is null and first_aid_expiry is not null and first_aid_expiry <= today + 60), '[]');

  select jsonb_agg(row_to_json(r) order by r.score desc nulls last) into ranking from (
    select i.id, i.full_name name, count(distinct x.course_id) courses, round(avg(x.score), 2) score,
           (select item_label(y.item) from instructor_course_items y where y.instructor_id = i.id and y.start_date between p_from and p_to group by y.item order by avg(y.score) desc nulls last limit 1) strength,
           (select item_label(y.item) from instructor_course_items y where y.instructor_id = i.id and y.start_date between p_from and p_to group by y.item order by avg(y.score) asc nulls last limit 1) weakness
      from instructor_course_items x join instructors i on i.id = x.instructor_id where x.start_date between p_from and p_to group by i.id, i.full_name) r;

  return jsonb_build_object(
    'main', kpi('instructor_score', v_score, 'من استبيان المشاركين وتقييم قائد الكورس: وضوح الشرح، والسلامة، والتعامل، وإدارة المجموعة، والتحفيز'),
    'support', jsonb_build_array(
      kpi('staffed_7d', staffed, 'الكورسات التي تبدأ خلال 7 أيام: قائد مؤكد ومدرب لكل فريق', '/ops/courses?when=next30'),
      kpi('utilization', util, 'الأيام المسندة ÷ أيام العمل المتاحة للـ 30 يومًا القادمة (الأعلى من 80% إرهاق)', '/ops/instructors'),
      jsonb_build_object('label', 'شهادات إسعافات تنتهي خلال 60 يومًا', 'value', fa, 'status', case when fa > 0 then 'amber' else 'green' end, 'href', '/ops/instructors'),
      jsonb_build_object('label', 'مدربون بأكثر من 6 أيام ميدانية متتالية', 'value', tired, 'status', case when tired > 0 then 'red' else 'green' end, 'href', '/ops/instructors')),
    'alerts', alerts,
    'lists', jsonb_build_array(jsonb_build_object('title', 'ترتيب المدربين', 'kind', 'instructors', 'rows', coalesce(ranking, '[]'))));
end $$;

-- ------------------------------------------------------------------ participants
create or replace function public.dash_ptc(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; impr numeric; resp numeric; files numeric; v_att numeric; sat numeric; fol numeric;
  alerts jsonb := '[]'; per_course jsonb;
begin
  with pp as (
    select pre.participant_id,
           (post.teamwork + post.leadership + post.confidence + post.communication + post.responsibility) > (pre.teamwork + pre.leadership + pre.confidence + pre.communication + pre.responsibility) better
      from participant_assessments pre join participant_assessments post on post.participant_id = pre.participant_id and post.phase = 'post'
      join courses c on c.id = pre.course_id
     where pre.phase = 'pre' and c.start_date between p_from and p_to)
  select round(100.0 * count(*) filter (where better) / nullif(count(*), 0), 1) into impr from pp;

  with ended as (select c.id, course_attended(c.id) att, c.planned_participants from courses c
                  where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date + c.days - 1 between p_from and least(p_to, today - 3))
  select round(100.0 * (select count(*) from feedback_responses f where f.course_id in (select id from ended)) / nullif(sum(att), 0), 1),
         round(100.0 * sum(att) filter (where planned_participants > 0) / nullif(sum(planned_participants) filter (where planned_participants > 0), 0), 1)
    into resp, v_att from ended;

  select round(avg(q1), 2) into sat from feedback_responses f join courses c on c.id = f.course_id where c.start_date between p_from and p_to;

  with soon as (
    select p.id, p.consent_status = 'given' and (p.guardian_phone is not null
             or exists(select 1 from participant_sensitive s where s.participant_id = p.profile_id and s.emergency_contact_phone is not null)) ok
      from participants p join courses c on c.id = p.course_id
     where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed') and c.start_date between today and today + 3
       and p.registration_status not in ('withdrawn','cancelled') and p.rsvp <> 'declined')
  select round(100.0 * count(*) filter (where ok) / nullif(count(*), 0), 1) into files from soon;

  with due as (select c.id, course_attended(c.id) att from courses c
                where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date + c.days - 1 + 30 between p_from and least(p_to, today))
  select round(100.0 * (select count(*) from participant_assessments a where a.phase = 'followup' and a.course_id in (select id from due)) / nullif(sum(att), 0), 1) into fol from due;

  alerts := alerts || coalesce((select jsonb_agg(alert('ملفات ناقصة: ' || x.name, x.missing || ' مشارك بلا موافقة أو رقم طوارئ · يبدأ ' || to_char(x.start_date, 'YYYY-MM-DD'), '/ops/course?id=' || x.id || '&tab=participants') order by x.start_date)
      from (select c.id, c.name, c.start_date, count(*) filter (where not (p.consent_status = 'given' and (p.guardian_phone is not null
                     or exists(select 1 from participant_sensitive s where s.participant_id = p.profile_id and s.emergency_contact_phone is not null)))) missing
              from courses c join participants p on p.course_id = c.id
             where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed') and c.start_date between today and today + 3
               and p.registration_status not in ('withdrawn','cancelled') and p.rsvp <> 'declined' group by c.id) x where x.missing > 0), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('ردود الاستبيان قليلة: ' || x.name, x.r || ' من ' || x.att || ' مشارك ردّوا', '/ops/course?id=' || x.id, 'amber'))
      from (select c.id, c.name, course_attended(c.id) att, (select count(*) from feedback_responses f where f.course_id = c.id) r from courses c
             where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date + c.days - 1 between greatest(p_from, today - 30) and today - 3) x
     where x.att > 0 and x.r < 0.5 * x.att), '[]');

  select jsonb_agg(row_to_json(r) order by r.start_date desc) into per_course from (
    select c.id, c.name, c.start_date, course_attended(c.id) attended,
           (select count(*) from feedback_responses f where f.course_id = c.id) responses,
           (select round(avg(q1), 2) from feedback_responses f where f.course_id = c.id) satisfaction,
           (select round(100.0 * count(*) filter (where (po.teamwork + po.leadership + po.confidence + po.communication + po.responsibility) > (pr.teamwork + pr.leadership + pr.confidence + pr.communication + pr.responsibility)) / nullif(count(*), 0), 1)
              from participant_assessments pr join participant_assessments po on po.participant_id = pr.participant_id and po.phase = 'post'
             where pr.course_id = c.id and pr.phase = 'pre') improvement
      from courses c where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date between p_from and least(p_to, today)) r;

  return jsonb_build_object(
    'main', kpi('improvement', impr, 'المشاركون الذين ارتفع تقييمهم لأنفسهم بعد الكورس (العمل الجماعي، القيادة، الثقة، التواصل، المسؤولية) ÷ من أجاب قبل وبعد'),
    'support', jsonb_build_array(
      kpi('response_rate', resp, 'الردود على استبيان ما بعد الكورس ÷ الحاضرين'),
      kpi('files_72h', files, 'مشاركو الكورسات خلال 3 أيام: موافقة ورقم طوارئ'),
      kpi('attendance', v_att, 'الحاضرون ÷ العدد المطلوب'),
      kpi('satisfaction', sat, 'متوسط «التجربة العامة» في الاستبيان'),
      kpi('followup_rate', fol, 'الرد على متابعة بعد شهر من الكورس')),
    'alerts', alerts,
    'lists', jsonb_build_array(jsonb_build_object('title', 'الكورسات', 'kind', 'participant_courses', 'rows', coalesce(per_course, '[]'))));
end $$;

-- ------------------------------------------------------------------ sites and safety
create or replace function public.dash_sas(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; pdays numeric; inc int; rate numeric; near int; ontime numeric; insp numeric; permits numeric;
  alerts jsonb := '[]'; by_type jsonb; wx jsonb;
begin
  select sum(course_attended(c.id) * greatest(least(c.start_date + c.days - 1, p_to, today) - greatest(c.start_date, p_from) + 1, 0)) into pdays
    from courses c where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date <= least(p_to, today) and c.start_date + c.days - 1 >= p_from;
  select count(*) into inc from incidents where incident_type <> 'NEAR_MISS' and (incident_datetime at time zone 'Asia/Riyadh')::date between p_from and p_to;
  select count(*) into near from incidents where incident_type = 'NEAR_MISS' and (incident_datetime at time zone 'Asia/Riyadh')::date between p_from and p_to;
  rate := case when coalesce(pdays, 0) > 0 then round(1000.0 * inc / pdays, 2) end;
  select round(100.0 * count(*) filter (where due_date is null or closed_at::date <= due_date) / nullif(count(*), 0), 1) into ontime
    from corrective_actions where closed_at::date between p_from and p_to;
  select round(100.0 * count(*) filter (where exists(select 1 from quality_checks q where q.course_id = c.id and q.check_type = 'site' and q.check_date between c.start_date - 7 and c.start_date))
               / nullif(count(*), 0), 1)
    into insp from courses c where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date between p_from and least(p_to, today);
  select round(100.0 * count(*) filter (where s.permits_status in ('approved','not_required')) / nullif(count(*), 0), 1) into permits
    from sites s where s.deleted_at is null and s.status = 'active'
     and exists(select 1 from courses c where c.location_id = s.id and c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed') and c.start_date between today and today + 30);

  alerts := alerts || coalesce((select jsonb_agg(alert('حادث ' || case i.severity when 'critical' then 'حرج' else 'جسيم' end || ' مفتوح: ' || coalesce(i.incident_code, ''), left(i.description, 120), '/ops/incident?id=' || i.id))
      from incidents i where i.severity in ('major','critical') and i.investigation_status <> 'closed'), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('قرار طقس مطلوب: ' || c.name, (select string_agg(distinct w.label_ar, '، ') from course_weather_risks w where w.course_id = c.id and w.day >= today), '/ops/course?id=' || c.id || '&tab=weather'))
      from course_readiness_checks r join courses c on c.id = r.course_id where r.item_title = 'مراجعة الطقس' and r.status <> 'ready' and c.start_date + c.days - 1 >= today), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('إجراء تصحيحي متأخر', left(a.description, 120) || ' · الموعد ' || to_char(a.due_date, 'YYYY-MM-DD'), '/ops/safety?tab=actions'))
      from corrective_actions a where a.status in ('open','in_progress') and a.due_date < today), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('خطر مرتفع بلا ضبط: ' || r.activity_name, r.hazard || ' · الدرجة ' || r.risk_score, '/ops/safety', 'amber'))
      from risk_assessments r where r.status <> 'closed' and r.risk_score >= 15 and r.residual_score is null), '[]');
  alerts := alerts || coalesce((select jsonb_agg(distinct alert('تصريح الموقع غير ساري: ' || s.name, 'كورس قادم يستخدمه', '/ops/logistics?tab=sites'))
      from sites s join courses c on c.location_id = s.id
     where s.permits_status in ('pending','expired','rejected') and c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed') and c.start_date between today and today + 30), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('الموقع لم يُفحص: ' || c.name, 'يبدأ ' || to_char(c.start_date, 'YYYY-MM-DD'), '/ops/course?id=' || c.id, 'amber') order by c.start_date)
      from courses c where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed') and c.start_date between today and today + 7
       and not exists(select 1 from quality_checks q where q.course_id = c.id and q.check_type = 'site' and q.check_date >= c.start_date - 7)), '[]');

  select jsonb_agg(row_to_json(r) order by r.n desc) into by_type from (
    select coalesce(t.name_ar, i.incident_type) type, coalesce(s.name, '—') site, count(*) n,
           count(*) filter (where i.severity in ('major','critical')) serious
      from incidents i left join incident_types t on t.code = i.incident_type left join sites s on s.id = i.site_id
     where (i.incident_datetime at time zone 'Asia/Riyadh')::date between p_from and p_to group by 1, 2) r;
  select jsonb_agg(row_to_json(r) order by r.day, r.level desc) into wx from (
    select w.course_id, c.name course, w.day, w.label_ar rule, w.level, w.value, w.advice, w.activities,
           (select d.decision from weather_decisions d where d.course_id = w.course_id order by d.decided_at desc limit 1) decision
      from course_weather_risks w join courses c on c.id = w.course_id where w.day >= today and c.deleted_at is null) r;

  return jsonb_build_object(
    'main', kpi('incident_rate', rate, inc || ' حادث (عدا الوشيكة) في ' || coalesce(round(pdays), 0) || ' يوم-مشارك'),
    'support', jsonb_build_array(
      jsonb_build_object('label', 'بلاغات الحوادث الوشيكة', 'value', near, 'status', 'none', 'hint', 'ارتفاعها علامة جيدة: الفريق يبلّغ قبل أن يقع الحادث', 'href', '/ops/safety?tab=incidents'),
      kpi('actions_on_time', ontime, 'الإجراءات المغلقة في الفترة', '/ops/safety?tab=actions'),
      kpi('site_inspected', insp, 'فحص موقع مسجّل خلال 7 أيام قبل بداية الكورس'),
      kpi('permits_ok', permits, 'مواقع كورسات الـ 30 يومًا القادمة', '/ops/logistics?tab=sites')),
    'alerts', alerts,
    'lists', jsonb_build_array(
      jsonb_build_object('title', 'مخاطر الطقس القادمة', 'kind', 'weather', 'rows', coalesce(wx, '[]')),
      jsonb_build_object('title', 'الحوادث حسب النوع والموقع', 'kind', 'incidents', 'rows', coalesce(by_type, '[]'))));
end $$;

-- ------------------------------------------------------------------ logistics support
create or replace function public.dash_lgs(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; ok numeric; prep numeric; bus numeric; lost int; missing int;
  alerts jsonb := '[]'; suppliers jsonb; equipment jsonb;
begin
  select round(100.0 * count(*) filter (where not r.has_issue) / nullif(count(*), 0), 1) into ok
    from course_logistics_reviews r join courses c on c.id = r.course_id where c.start_date + c.days - 1 between p_from and p_to;
  select count(*) into missing from courses c where c.deleted_at is null and c.lifecycle_status <> 'cancelled'
     and c.start_date + c.days - 1 between p_from and least(p_to, today - 1) and not exists(select 1 from course_logistics_reviews r where r.course_id = c.id);

  with soon as (
    select c.id,
           not exists(select 1 from logistics_requirements l where l.course_id = c.id and l.status in ('pending','requested'))
           and not exists(select 1 from course_equipment_allocations a where a.course_id = c.id and a.status = 'planned') ready
      from courses c where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed') and c.start_date between today and today + 2)
  select round(100.0 * count(*) filter (where ready) / nullif(count(*), 0), 1) into prep from soon;

  select round(100.0 * count(*) filter (where b.departed_at <= b.planned_at + interval '15 minutes') / nullif(count(*), 0), 1) into bus
    from bus_trips b where b.departed_at is not null and (b.planned_at at time zone 'Asia/Riyadh')::date between p_from and p_to;
  select coalesce(sum(a.quantity_lost + a.quantity_damaged), 0) into lost
    from course_equipment_allocations a join courses c on c.id = a.course_id where c.start_date between p_from and p_to;

  alerts := alerts || coalesce((select jsonb_agg(alert('لم يكتمل التجهيز: ' || x.name, x.reqs || ' متطلب غير مؤكد · ' || x.alloc || ' معدة لم تُصرف · يبدأ ' || to_char(x.start_date, 'YYYY-MM-DD'), '/ops/course?id=' || x.id || '&tab=logistics') order by x.start_date)
      from (select c.id, c.name, c.start_date,
                   (select count(*) from logistics_requirements l where l.course_id = c.id and l.status in ('pending','requested')) reqs,
                   (select count(*) from course_equipment_allocations a where a.course_id = c.id and a.status = 'planned') alloc
              from courses c where c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed','completed') and c.start_date between today and today + 2) x
     where x.reqs + x.alloc > 0), '[]');
  alerts := alerts || coalesce((select jsonb_agg(alert('تقرير لوجستي ناقص: ' || c.name, 'انتهى ' || to_char(c.start_date + c.days - 1, 'YYYY-MM-DD') || ' — قائد الكورس لم يسجّل التقرير', '/ops/course?id=' || c.id || '&tab=report', 'amber'))
      from courses c where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date + c.days - 1 between greatest(p_from, today - 30) and today - 1
       and not exists(select 1 from course_logistics_reviews r where r.course_id = c.id)), '[]');

  select jsonb_agg(row_to_json(r) order by r.issues desc, r.name) into suppliers from (
    select s.id, s.name, s.category, count(distinct x.course_id) courses, sum(x.issue) issues from suppliers s join (
        select course_id, transport_supplier_id sid, ((transport_on_time = false))::int issue from course_logistics_reviews where transport_supplier_id is not null
        union all select course_id, catering_supplier_id, ((catering_on_time = false) or (catering_sufficient = false))::int from course_logistics_reviews where catering_supplier_id is not null
        union all select course_id, accommodation_supplier_id, ((accommodation_ready = false))::int from course_logistics_reviews where accommodation_supplier_id is not null
        union all select course_id, supplier_id, (departed_at > planned_at + interval '15 minutes')::int from bus_trips where supplier_id is not null and departed_at is not null
      ) x on x.sid = s.id
     join courses c on c.id = x.course_id where c.start_date between p_from and p_to group by s.id) r;
  select jsonb_agg(row_to_json(r) order by r.problems desc) into equipment from (
    select coalesce(ast.asset_name, it.name_ar, '—') as name, count(distinct a.course_id) courses, sum(a.quantity_damaged) damaged, sum(a.quantity_lost) lost,
           sum(a.quantity_damaged + a.quantity_lost) problems
      from course_equipment_allocations a join courses c on c.id = a.course_id
      left join assets ast on ast.id = a.asset_id left join items it on it.id = a.inventory_item_id
     where c.start_date >= today - 365 group by 1 having sum(a.quantity_damaged + a.quantity_lost) > 0 and count(distinct a.course_id) filter (where a.quantity_damaged + a.quantity_lost > 0) >= 2) r;

  return jsonb_build_object(
    'main', kpi('logistics_ok', ok, 'من تقرير قائد الكورس: النقل والأكل في وقتهما، والأكل كافٍ، والمعدات كاملة، والسكن جاهز'),
    'support', jsonb_build_array(
      kpi('prep_48h', prep, 'الكورسات خلال 48 ساعة: كل المتطلبات مؤكدة وكل المعدات مصروفة'),
      kpi('bus_on_time', bus, 'من أوقات الانطلاق التي سجّلها مشرف الباص (تأخر 15 دقيقة أو أقل)'),
      jsonb_build_object('label', 'معدات تالفة أو مفقودة', 'value', lost, 'status', case when lost > 0 then 'amber' else 'green' end, 'hint', 'من استلام المستودع بعد الكورس', 'href', '/ops/logistics'),
      jsonb_build_object('label', 'تقارير لوجستية لم تُسجَّل', 'value', missing, 'status', case when missing > 0 then 'amber' else 'green' end)),
    'alerts', alerts,
    'lists', jsonb_build_array(
      jsonb_build_object('title', 'الموردون', 'kind', 'suppliers', 'rows', coalesce(suppliers, '[]')),
      jsonb_build_object('title', 'معدات تتكرر مشاكلها', 'kind', 'equipment', 'rows', coalesce(equipment, '[]'))));
end $$;

-- ------------------------------------------------------------------ entry points
create or replace function public.directorate_dashboard_raw(p_code text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return case p_code when 'OPS' then dash_office(p_from, p_to) when 'PRG' then dash_prg(p_from, p_to) when 'INS' then dash_ins(p_from, p_to)
    when 'PTC' then dash_ptc(p_from, p_to) when 'SAS' then dash_sas(p_from, p_to) when 'LGS' then dash_lgs(p_from, p_to) end;
end $$;

-- who may open a dashboard: reports.view (director, upper management…), the directorate's members and its sections
create or replace function public.can_open_dashboard(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or has_perm('reports.view') or exists(
    select 1 from departments d where d.code = p_code and (in_my_scope(d.id)
      or exists(select 1 from departments m where m.id = my_department() and m.parent_id = d.id)))
$$;

create or replace function public.directorate_dashboard(p_code text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_code not in ('OPS','PRG','INS','PTC','SAS','LGS') then raise exception 'لوحة غير معروفة'; end if;
  if not can_open_dashboard(p_code) then raise exception 'لا تملك صلاحية هذه اللوحة'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 800 then raise exception 'فترة غير صحيحة'; end if;
  return directorate_dashboard_raw(p_code, p_from, p_to) || jsonb_build_object('code', p_code, 'from', p_from, 'to', p_to);
end $$;

-- Upper management: capacity for the next 90 days and the main numbers.
create or replace function public.org_kpis(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date; active_n int; work_days int; assigned numeric; per_course numeric; per_participants numeric;
  spare numeric; pdays numeric;
begin
  if not (is_admin() or has_perm('reports.view')) then raise exception 'لا تملك صلاحية التقارير'; end if;
  select count(*) into active_n from instructors where status = 'active' and deleted_at is null and availability_status <> 'unavailable';
  select count(*) into work_days from generate_series(today::timestamp, (today + 89)::timestamp, interval '1 day') g where extract(dow from g) not in (5, 6);
  select coalesce(sum(least(c.start_date + c.days - 1, today + 89) - greatest(c.start_date, today) + 1), 0) into assigned
    from course_instructors ci join courses c on c.id = ci.course_id
   where ci.assignment_status = 'confirmed' and c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date <= today + 89 and c.start_date + c.days - 1 >= today;
  -- instructor-days and participants of a typical course over the last year (defaults until there is history)
  select coalesce(avg(x.idays), 6), coalesce(avg(nullif(x.att, 0)), 20) into per_course, per_participants from (
    select c.id, c.days * (select count(*) from course_instructors ci where ci.course_id = c.id and ci.assignment_status = 'confirmed') idays, course_attended(c.id) att
      from courses c where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date between today - 365 and today) x where x.idays > 0;
  spare := greatest(active_n * work_days * 0.7 - assigned, 0);
  select sum(course_attended(c.id) * c.days) into pdays from courses c
   where c.deleted_at is null and c.lifecycle_status <> 'cancelled' and c.start_date + c.days - 1 between p_from and least(p_to, today);
  return jsonb_build_object(
    'capacity', jsonb_build_object('courses', floor(spare / nullif(per_course, 0)), 'participants', floor(spare / nullif(per_course, 0) * per_participants),
      'spare_days', round(spare), 'instructors', active_n, 'work_days', work_days, 'per_course', round(per_course, 1), 'per_participants', round(per_participants)),
    'participant_days', coalesce(pdays, 0),
    'full_delivery', dash_office(p_from, p_to)->'main',
    'improvement', dash_ptc(p_from, p_to)->'main',
    'incident_rate', dash_sas(p_from, p_to)->'main');
end $$;

revoke execute on function public.dash_office(date, date), public.dash_prg(date, date), public.dash_ins(date, date), public.dash_ptc(date, date),
  public.dash_sas(date, date), public.dash_lgs(date, date), public.directorate_dashboard_raw(text, date, date) from anon, authenticated, public;
grant execute on function public.directorate_dashboard(text, date, date), public.org_kpis(date, date), public.can_open_dashboard(text) to authenticated;
revoke execute on function public.directorate_dashboard(text, date, date), public.org_kpis(date, date) from anon;
