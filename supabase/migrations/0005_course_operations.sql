-- =====================================================================================================
-- OBKSA Operations — Phase 3: course readiness, GO / NO-GO, instructors, participants, groups, attendance.
-- Safe to re-run. Depends on 0001 (courses, participants), 0003 (journey) and 0004 (ops foundation).
-- =====================================================================================================

-- ------------------------------------------------------------------ permissions (added once, so admins' later edits stay)
do $$
begin
  if not exists (select 1 from permissions where key = 'participants.view') then
    insert into permissions(key, module, action, description, sort_order) values
      ('participants.view','participants','view','عرض المشاركين وتسجيلهم',700),
      ('participants.manage','participants','manage','إضافة المشاركين وتسجيلهم وتوزيعهم والحضور',701),
      ('instructors.view','instructors','view','عرض المدربين وتكليفاتهم',710),
      ('instructors.manage','instructors','manage','إدارة المدربين وتكليفهم بالكورسات',711),
      ('readiness.override','readiness','override','استثناء موثق لعناصر السلامة الحرجة في قرار GO (إن سمحت السياسة)',720)
    on conflict (key) do nothing;
    insert into role_permissions(role_id, permission_key)
    select r.id, p from roles r, unnest(case r.key
        when 'ops_director'       then array['participants.view','participants.manage','participants.view_sensitive','instructors.view','instructors.manage']
        when 'project_manager'    then array['participants.view','participants.manage','instructors.view','instructors.manage']
        when 'department_manager' then array['participants.view','instructors.view']
        when 'safety_officer'     then array['participants.view','instructors.view']
        when 'quality_auditor'    then array['participants.view','instructors.view']
        else array[]::text[] end) p
    on conflict do nothing;
  end if;
  -- system admin always holds every permission
  insert into role_permissions(role_id, permission_key)
  select r.id, p.key from roles r cross join permissions p where r.key = 'system_admin' on conflict do nothing;
end $$;

-- GO rules live in the organization settings (editable in Settings → Organization).
update organizations set settings_json = settings_json
  || jsonb_build_object('go_rules', coalesce(settings_json->'go_rules', '{"min_readiness": 0, "allow_safety_override": false}'::jsonb));

-- ------------------------------------------------------------------ helpers
create or replace function public.can_see_course(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists(select 1 from courses x where x.id = c and (
      has_perm('projects.view_all')
      or (x.project_id is not null and can_see_project(x.project_id))
      or x.trainer_id = auth.uid() or x.bus_supervisor_id = auth.uid() or x.coordinator_id = auth.uid()))
$$;
create or replace function public.course_range(c uuid) returns daterange
language sql stable set search_path = public as $$
  select daterange(start_date, start_date + days, '[)') from courses where id = c
$$;

-- ------------------------------------------------------------------ readiness reference data
create table if not exists readiness_categories (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name_ar text not null,
  name_en text not null,
  default_department_id uuid references departments(id) on delete set null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create table if not exists readiness_item_templates (
  id uuid primary key default gen_random_uuid(),
  template_set text not null default 'standard',
  category_id uuid not null references readiness_categories(id) on delete cascade,
  title text not null,
  description text,
  department_id uuid references departments(id) on delete set null,
  job_title_id uuid references job_titles(id) on delete set null,
  is_critical boolean not null default false,
  relative_due_days int,
  sort_order int not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  unique (template_set, title)
);

-- ------------------------------------------------------------------ course readiness checks
create table if not exists course_readiness_checks (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  category_id uuid not null references readiness_categories(id),
  template_id uuid references readiness_item_templates(id) on delete set null,
  item_title text not null,
  requirement_description text,
  responsible_department_id uuid references departments(id) on delete set null,
  responsible_role_id uuid references job_titles(id) on delete set null,
  responsible_user_id uuid references profiles(id) on delete set null,
  status text not null default 'not_ready' check (status in ('not_ready','partial','ready','not_applicable')),
  is_critical boolean not null default false,
  evidence_attachment_id uuid,
  evidence_note text,
  due_date date,
  checked_by uuid references profiles(id),
  checked_at timestamptz,
  comments text,
  sort_order int not null default 100,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create index if not exists readiness_course_idx on course_readiness_checks(course_id);
create unique index if not exists readiness_course_template_uq on course_readiness_checks(course_id, template_id) where template_id is not null;

create table if not exists go_no_go_decisions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  decision text not null check (decision in ('pending','go','no_go')),
  decision_reason text not null,
  readiness_percentage numeric(5,1),
  open_critical_items jsonb not null default '[]',
  open_items_count int not null default 0,
  is_override boolean not null default false,
  override_justification text,
  is_automatic boolean not null default false,
  decision_maker_role_id uuid references job_titles(id),
  decision_maker_user_id uuid references profiles(id),
  decided_at timestamptz not null default now(),
  review_due_at timestamptz
);
create index if not exists gng_course_idx on go_no_go_decisions(course_id, decided_at desc);

-- readiness %: ready ÷ (all − not applicable). Partial counts as not ready. GO conditions are separate.
create or replace function public.course_readiness(c uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(round(100.0 * count(*) filter (where status = 'ready')
                        / nullif(count(*) filter (where status <> 'not_applicable'), 0), 1), 0)
    from course_readiness_checks where course_id = c
$$;
create or replace function public.open_critical_items(c uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.item_title, 'status', r.status,
            'department', d.name_ar, 'role', jt.name_ar, 'user', u.full_name, 'due_date', r.due_date) order by r.sort_order), '[]')
    from course_readiness_checks r
    left join departments d on d.id = r.responsible_department_id
    left join job_titles jt on jt.id = r.responsible_role_id
    left join profiles u on u.id = r.responsible_user_id
   where r.course_id = c and r.is_critical and r.status not in ('ready','not_applicable')
     and (auth.uid() is null or can_see_course(c))
$$;

create or replace function public.readiness_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.responsible_department_id is null and new.responsible_role_id is not null then
    select department_id into new.responsible_department_id from job_titles where id = new.responsible_role_id;
  end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.checked_by := auth.uid(); new.checked_at := now();
  end if;
  if auth.uid() is not null then
    -- item owners report status and evidence; structure belongs to readiness managers
    if tg_op = 'UPDATE' and not has_perm('readiness.manage') and (
         new.item_title is distinct from old.item_title or new.category_id is distinct from old.category_id
      or new.responsible_department_id is distinct from old.responsible_department_id or new.responsible_role_id is distinct from old.responsible_role_id
      or new.responsible_user_id is distinct from old.responsible_user_id or new.due_date is distinct from old.due_date
      or new.course_id is distinct from old.course_id) then
      raise exception 'يمكنك تحديث حالة البند وأدلته فقط';
    end if;
    -- a critical item is never silently downgraded or waved through
    if tg_op = 'UPDATE' and old.is_critical and not new.is_critical and not has_perm('readiness.decide') then
      raise exception 'إلغاء صفة الحرج يتطلب صلاحية قرار GO';
    end if;
    if new.is_critical and new.status = 'not_applicable' and (tg_op = 'INSERT' or old.status <> 'not_applicable') then
      if not has_perm('readiness.decide') then raise exception 'اعتبار بند حرج «غير منطبق» يتطلب صلاحية قرار GO'; end if;
      if coalesce(length(trim(new.comments)), 0) < 5 then raise exception 'اذكر سبب اعتبار البند الحرج غير منطبق في الملاحظات'; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists readiness_before on course_readiness_checks;
create trigger readiness_before before insert or update on course_readiness_checks for each row execute function readiness_before();

create or replace function public.guard_readiness_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.is_critical and auth.uid() is not null and not has_perm('readiness.decide') then
    raise exception 'حذف بند حرج يتطلب صلاحية قرار GO';
  end if;
  return old;
end $$;
drop trigger if exists guard_readiness_delete on course_readiness_checks;
create trigger guard_readiness_delete before delete on course_readiness_checks for each row execute function guard_readiness_delete();

-- keep courses.readiness_percentage current; a GO is withdrawn automatically if a critical item stops being ready before the course starts
create or replace function public.readiness_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare c uuid := coalesce(new.course_id, old.course_id); x courses;
begin
  perform set_config('obksa.ctx', 'decision', true);
  update courses set readiness_percentage = course_readiness(c) where id = c;
  select * into x from courses where id = c;
  if x.go_no_go_decision = 'go' and x.lifecycle_status = 'go' and tg_op <> 'DELETE'
     and new.is_critical and new.status not in ('ready','not_applicable') then
    insert into go_no_go_decisions(course_id, decision, decision_reason, readiness_percentage, open_critical_items, open_items_count, is_automatic, decision_maker_user_id)
    values (c, 'pending', 'سُحب قرار GO تلقائيًا: البند الحرج «' || new.item_title || '» لم يعد جاهزًا', x.readiness_percentage,
            open_critical_items(c), jsonb_array_length(open_critical_items(c)), true, auth.uid());
    update courses set go_no_go_decision = 'pending', lifecycle_status = 'readiness_review', decision_by = null, decision_at = null where id = c;
    insert into notifications(user_id, kind, title, body, link, dedupe_key)
    select distinct u, 'ops_go_withdrawn', 'سُحب قرار GO: ' || x.name, 'البند الحرج «' || new.item_title || '» لم يعد جاهزًا', '/ops/course?id=' || c,
           'go_withdrawn:' || c || ':' || new.id || ':' || extract(epoch from now())::bigint
      from unnest(array[x.decision_by, x.coordinator_id, (select project_manager_user_id from projects where id = x.project_id)]) u
     where u is not null;
  end if;
  perform set_config('obksa.ctx', '', true);
  return null;
end $$;
drop trigger if exists readiness_after on course_readiness_checks;
create trigger readiness_after after insert or update or delete on course_readiness_checks for each row execute function readiness_after();

-- The decision columns on courses change only through decide_go_no_go (or the automatic withdrawal above).
create or replace function public.guard_course_decision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(current_setting('obksa.ctx', true), '') <> 'decision' and (
       new.go_no_go_decision is distinct from old.go_no_go_decision or new.decision_by is distinct from old.decision_by
    or new.decision_at is distinct from old.decision_at or new.readiness_percentage is distinct from old.readiness_percentage) then
    raise exception 'قرار GO/NO-GO يُسجّل من شاشة القرار فقط';
  end if;
  -- "ready" means no critical item is open
  if new.lifecycle_status = 'ready' and old.lifecycle_status is distinct from 'ready'
     and jsonb_array_length(open_critical_items(new.id)) > 0 then
    raise exception 'لا يكون الكورس «جاهزًا» وبه عناصر سلامة حرجة غير مكتملة';
  end if;
  return new;
end $$;
drop trigger if exists guard_course_decision on courses;
create trigger guard_course_decision before update on courses for each row execute function guard_course_decision();

-- Generate the standard readiness checklist for a course (no duplicates).
create or replace function public.generate_readiness(p_course uuid, p_template_set text default 'standard') returns int
language plpgsql security definer set search_path = public as $$
declare n int; v_start date;
begin
  if not has_perm('readiness.manage') then raise exception 'لا تملك صلاحية إدارة الجاهزية'; end if;
  if not can_see_course(p_course) then raise exception 'غير مصرح'; end if;
  select start_date into v_start from courses where id = p_course;
  insert into course_readiness_checks(course_id, category_id, template_id, item_title, requirement_description,
         responsible_department_id, responsible_role_id, is_critical, due_date, sort_order)
  select p_course, t.category_id, t.id, t.title, t.description, coalesce(t.department_id, c.default_department_id), t.job_title_id,
         t.is_critical, case when t.relative_due_days is null then null else v_start + t.relative_due_days end, c.sort_order * 100 + t.sort_order
    from readiness_item_templates t join readiness_categories c on c.id = t.category_id
   where t.template_set = p_template_set and t.active and c.is_active
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Record a GO / NO-GO decision. GO is refused while a critical (safety) item is open, unless a documented
-- exception is allowed by policy and the decision maker holds readiness.override.
create or replace function public.decide_go_no_go(p_course uuid, p_decision text, p_reason text,
                                                  p_review_due timestamptz default null, p_override text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare x courses; crit jsonb; rules jsonb; pct numeric; ovr boolean := false; did uuid; me uuid := auth.uid();
begin
  if not has_perm('readiness.decide') then raise exception 'قرار GO/NO-GO يتطلب صلاحية اتخاذ القرار'; end if;
  if not can_see_course(p_course) then raise exception 'غير مصرح'; end if;
  if p_decision not in ('go','no_go') then raise exception 'القرار يجب أن يكون GO أو NO-GO'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'اكتب مبرر القرار'; end if;
  select * into x from courses where id = p_course for update;
  if x.lifecycle_status not in ('preparation','readiness_review','ready','go','no_go') then
    raise exception 'لا يُتخذ القرار في مرحلة «%»', x.lifecycle_status;
  end if;
  crit := open_critical_items(p_course);
  pct := course_readiness(p_course);
  select coalesce(settings_json->'go_rules', '{}') into rules from organizations limit 1;
  if p_decision = 'go' then
    if jsonb_array_length(crit) > 0 or pct < coalesce((rules->>'min_readiness')::numeric, 0) then
      if p_override is null then
        if jsonb_array_length(crit) > 0 then
          raise exception 'لا يمكن GO: % عنصر سلامة حرج غير مكتمل', jsonb_array_length(crit);
        end if;
        raise exception '%', format('لا يمكن GO: الجاهزية %s%% أقل من الحد الأدنى %s%%', pct, rules->>'min_readiness');
      end if;
      if coalesce((rules->>'allow_safety_override')::boolean, false) is not true then
        raise exception 'سياسة الجهة لا تسمح بتجاوز شروط GO';
      end if;
      if not has_perm('readiness.override') then raise exception 'تجاوز شروط GO يتطلب صلاحية استثنائية'; end if;
      if length(trim(p_override)) < 20 then raise exception 'اكتب مبررًا موثقًا للاستثناء (20 حرفًا على الأقل)'; end if;
      ovr := true;
    end if;
  end if;
  insert into go_no_go_decisions(course_id, decision, decision_reason, readiness_percentage, open_critical_items, open_items_count,
         is_override, override_justification, decision_maker_role_id, decision_maker_user_id, review_due_at)
  values (p_course, p_decision, trim(p_reason), pct, crit, jsonb_array_length(crit), ovr, case when ovr then trim(p_override) end,
          (select job_title_id from profiles where id = me), me, p_review_due)
  returning id into did;
  perform set_config('obksa.ctx', 'decision', true);
  update courses set go_no_go_decision = p_decision, decision_by = me, decision_at = now(), readiness_percentage = pct,
         lifecycle_status = p_decision where id = p_course;
  perform set_config('obksa.ctx', '', true);
  insert into audit_log(entity, entity_id, action, user_id, details)
  values ('go_no_go_decisions', did, 'decision:' || p_decision, me,
          jsonb_build_object('course_id', p_course, 'reason', p_reason, 'override', ovr, 'override_justification', p_override, 'open_critical', crit, 'readiness', pct));
  insert into notifications(user_id, kind, title, body, link, dedupe_key)
  select distinct u, 'ops_go_decision', (case p_decision when 'go' then 'قرار GO: ' else 'قرار NO-GO: ' end) || x.name, p_reason,
         '/ops/course?id=' || p_course, 'gng:' || did
    from unnest(array[x.coordinator_id, x.trainer_id, (select project_manager_user_id from projects where id = x.project_id)]) u
   where u is not null and u <> me;
  return did;
end $$;

-- ------------------------------------------------------------------ instructors
create table if not exists instructors (
  id uuid primary key default gen_random_uuid(),
  instructor_code text unique,
  full_name text not null,
  phone text,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  profile_id uuid unique references profiles(id) on delete set null,
  qualifications text,
  competencies text[] not null default '{}',
  first_aid_expiry date,
  availability_status text not null default 'available' check (availability_status in ('available','limited','unavailable')),
  notes text,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  deleted_at timestamptz
);
create table if not exists course_instructors (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  instructor_id uuid not null references instructors(id) on delete restrict,
  assigned_role text not null default 'assistant' check (assigned_role in ('lead','assistant','safety','specialist','trainee')),
  assignment_status text not null default 'proposed' check (assignment_status in ('proposed','confirmed','declined','cancelled')),
  briefing_status text not null default 'pending' check (briefing_status in ('pending','done')),
  evaluation_status text not null default 'pending' check (evaluation_status in ('pending','done')),
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  unique (course_id, instructor_id)
);
create index if not exists course_instructors_instr_idx on course_instructors(instructor_id);

-- Other active assignments of an instructor whose course dates overlap this course.
create or replace function public.instructor_conflicts(p_instructor uuid, p_course uuid)
returns table(course_id uuid, course_code text, course_name text, start_date date, days int, assignment_status text)
language sql stable security definer set search_path = public as $$
  select c.id, c.course_code, c.name, c.start_date, c.days, ci.assignment_status
    from course_instructors ci join courses c on c.id = ci.course_id
   where ci.instructor_id = p_instructor and ci.course_id <> p_course and ci.assignment_status in ('proposed','confirmed')
     and c.deleted_at is null and c.lifecycle_status not in ('cancelled','closed')
     and daterange(c.start_date, c.start_date + c.days, '[)') && course_range(p_course)
     and (auth.uid() is null or has_perm('instructors.view') or has_perm('instructors.manage'))
$$;

create or replace function public.guard_instructor_assignment() returns trigger
language plpgsql security definer set search_path = public as $$
declare i instructors; n int;
begin
  if new.assignment_status = 'confirmed' and (tg_op = 'INSERT' or old.assignment_status is distinct from 'confirmed') then
    select * into i from instructors where id = new.instructor_id;
    if i.status <> 'active' or i.deleted_at is not null then raise exception 'المدرب غير نشط'; end if;
    if i.availability_status = 'unavailable' then raise exception 'المدرب غير متاح حاليًا'; end if;
    select count(*) into n from instructor_conflicts(new.instructor_id, new.course_id) where assignment_status = 'confirmed';
    if n > 0 then raise exception 'تعارض: المدرب مكلّف ومؤكد في كورس آخر بنفس التواريخ'; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_instructor_assignment on course_instructors;
create trigger guard_instructor_assignment before insert or update on course_instructors for each row execute function guard_instructor_assignment();

-- ------------------------------------------------------------------ participants
create table if not exists participant_profiles (
  id uuid primary key default gen_random_uuid(),
  participant_code text unique,
  full_name text not null,
  phone text,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  organization text,
  client_id uuid references clients(id) on delete set null,
  consent_status text not null default 'pending' check (consent_status in ('pending','given','refused','withdrawn')),
  data_privacy_status text not null default 'pending' check (data_privacy_status in ('pending','accepted','declined')),
  notes text,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  deleted_at timestamptz
);
create unique index if not exists participant_profiles_phone_uq on participant_profiles(phone) where phone is not null and deleted_at is null;

-- Sensitive data kept apart: emergency contact and special requirements. Readable only with participants.view_sensitive.
create table if not exists participant_sensitive (
  participant_id uuid primary key references participant_profiles(id) on delete cascade,
  emergency_contact_name text,
  emergency_contact_phone text,
  emergency_contact_relation text,
  relevant_requirements text,
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id) default auth.uid()
);

create table if not exists participant_groups (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  group_name text not null,
  team_number int check (team_number between 1 and 20),
  group_lead_instructor_id uuid references instructors(id) on delete set null,
  capacity int check (capacity is null or capacity > 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  unique (course_id, group_name)
);

-- The field app's participants table is the course enrolment record (course_participants in the spec).
alter table participants add column if not exists profile_id uuid references participant_profiles(id) on delete set null;
alter table participants add column if not exists registration_status text not null default 'registered';
alter table participants add column if not exists attendance_status text not null default 'pending';
alter table participants add column if not exists group_id uuid references participant_groups(id) on delete set null;
alter table participants add column if not exists pre_assessment_status text not null default 'pending';
alter table participants add column if not exists post_assessment_status text not null default 'pending';
alter table participants add column if not exists consent_status text not null default 'pending';
alter table participants add column if not exists notes text;
alter table participants add column if not exists updated_at timestamptz not null default now();
do $$ begin
  alter table participants add constraint participants_registration_chk check (registration_status in ('invited','registered','confirmed','withdrawn','cancelled'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table participants add constraint participants_attendance_chk check (attendance_status in ('pending','attending','partial','absent','completed'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table participants add constraint participants_assess_chk check (pre_assessment_status in ('pending','done','not_required') and post_assessment_status in ('pending','done','not_required'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table participants add constraint participants_consent_chk check (consent_status in ('pending','given','refused','withdrawn'));
exception when duplicate_object then null; end $$;
create unique index if not exists participants_course_profile_uq on participants(course_id, profile_id) where profile_id is not null;
create index if not exists participants_group_idx on participants(group_id);

create table if not exists attendance_records (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  session_date date not null,
  attendance_status text not null check (attendance_status in ('present','absent','late','excused')),
  recorded_by uuid references profiles(id) default auth.uid(),
  notes text,
  created_at timestamptz not null default now(),
  unique (participant_id, session_date)
);
create index if not exists attendance_course_idx on attendance_records(course_id, session_date);

create or replace function public.participants_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare p participant_profiles; g participant_groups; n int;
begin
  if new.profile_id is not null and (tg_op = 'INSERT' or new.profile_id is distinct from old.profile_id) then
    select * into p from participant_profiles where id = new.profile_id;
    new.full_name := coalesce(nullif(new.full_name, ''), p.full_name);
    new.phone := coalesce(new.phone, p.phone);
    new.email := coalesce(new.email, p.email);
  end if;
  if new.group_id is not null and (tg_op = 'INSERT' or new.group_id is distinct from old.group_id) then
    select * into g from participant_groups where id = new.group_id;
    if g.course_id <> new.course_id then raise exception 'المجموعة تتبع كورسًا آخر'; end if;
    if g.capacity is not null then
      select count(*) into n from participants where group_id = g.id and id <> new.id and registration_status not in ('withdrawn','cancelled');
      if n >= g.capacity then raise exception 'المجموعة «%» ممتلئة (السعة %)', g.group_name, g.capacity; end if;
    end if;
    if g.team_number is not null then new.team := g.team_number; end if;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;
drop trigger if exists participants_before on participants;
create trigger participants_before before insert or update on participants for each row execute function participants_before();

-- keep enrolment copies of name/phone/email in step with the participant profile
create or replace function public.participant_profile_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.full_name, new.phone, new.email) is distinct from (old.full_name, old.phone, old.email) then
    update participants set full_name = new.full_name, phone = new.phone, email = new.email where profile_id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists participant_profile_sync on participant_profiles;
create trigger participant_profile_sync after update on participant_profiles for each row execute function participant_profile_sync();

create or replace function public.attendance_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select course_id into new.course_id from participants where id = new.participant_id;
  if not (course_range(new.course_id) @> new.session_date) then raise exception 'تاريخ الحضور خارج مدة الكورس'; end if;
  new.recorded_by := coalesce(auth.uid(), new.recorded_by);
  return new;
end $$;
drop trigger if exists attendance_before on attendance_records;
create trigger attendance_before before insert or update on attendance_records for each row execute function attendance_before();

-- Sensitive changes are audited without their values (who / when / which fields only).
create or replace function public.audit_sensitive() returns trigger
language plpgsql security definer set search_path = public as $$
declare changed text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k) into changed from jsonb_each(to_jsonb(new)) n(k, v)
     where k not in ('updated_at','updated_by') and v is distinct from to_jsonb(old)->k;
  end if;
  insert into audit_log(entity, entity_id, action, user_id, details)
  values ('participant_sensitive', coalesce(new.participant_id, old.participant_id), lower(tg_op), auth.uid(),
          jsonb_build_object('fields', coalesce(to_jsonb(changed), '[]')));
  return null;
end $$;
drop trigger if exists audit_participant_sensitive on participant_sensitive;
create trigger audit_participant_sensitive after insert or update or delete on participant_sensitive for each row execute function audit_sensitive();

create or replace function public.participant_has_emergency(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from participant_sensitive where participant_id = p and coalesce(emergency_contact_phone, '') <> '')
$$;

-- ------------------------------------------------------------------ codes, touch, audit
create or replace function public.ops_codes_phase3() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'instructors' then
    if new.instructor_code is null then new.instructor_code := next_code('I', 4); end if;
  elsif tg_table_name = 'participant_profiles' then
    if new.participant_code is null then new.participant_code := next_code('PT', 5); end if;
  end if;
  return new;
end $$;
drop trigger if exists codes_instructors on instructors;
create trigger codes_instructors before insert on instructors for each row execute function ops_codes_phase3();
drop trigger if exists codes_participant_profiles on participant_profiles;
create trigger codes_participant_profiles before insert on participant_profiles for each row execute function ops_codes_phase3();

do $$
declare t text;
begin
  foreach t in array array['readiness_categories','readiness_item_templates','course_readiness_checks','instructors','course_instructors',
                           'participant_profiles','participant_groups'] loop
    execute format('drop trigger if exists touch_%1$s on %1$s', t);
    execute format('create trigger touch_%1$s before update on %1$s for each row execute function touch_row()', t);
  end loop;
  foreach t in array array['readiness_categories','readiness_item_templates','course_readiness_checks','instructors','course_instructors',
                           'participant_profiles','participant_groups','attendance_records'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_row()', t);
  end loop;
  foreach t in array array['readiness_categories','readiness_item_templates','course_readiness_checks','go_no_go_decisions','instructors',
                           'course_instructors','participant_profiles','participant_sensitive','participant_groups','attendance_records'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ views
create or replace view course_readiness_v with (security_invoker = true) as
select c.id as course_id,
  count(r.id) as total_items,
  count(r.id) filter (where r.status = 'ready') as ready_items,
  count(r.id) filter (where r.status = 'partial') as partial_items,
  count(r.id) filter (where r.status = 'not_ready') as not_ready_items,
  count(r.id) filter (where r.status = 'not_applicable') as na_items,
  count(r.id) filter (where r.is_critical and r.status not in ('ready','not_applicable')) as open_critical,
  count(r.id) filter (where r.status not in ('ready','not_applicable') and r.due_date < (now() at time zone 'Asia/Riyadh')::date) as overdue_items
from courses c left join course_readiness_checks r on r.course_id = c.id
group by c.id;

create or replace view course_participants_v with (security_invoker = true) as
select p.id, p.course_id, p.profile_id, p.full_name, p.phone, p.email, p.team, p.registration_status, p.attendance_status, p.group_id,
  p.pre_assessment_status, p.post_assessment_status, p.consent_status, p.notes, p.created_at,
  pp.participant_code, pp.organization, g.group_name,
  case when p.profile_id is null then null else participant_has_emergency(p.profile_id) end as has_emergency_contact,
  (select count(*) from attendance_records a where a.participant_id = p.id and a.attendance_status in ('present','late')) as days_present,
  (select count(*) from attendance_records a where a.participant_id = p.id and a.attendance_status = 'absent') as days_absent
from participants p
left join participant_profiles pp on pp.id = p.profile_id
left join participant_groups g on g.id = p.group_id;

create or replace view course_instructors_v with (security_invoker = true) as
select ci.*, i.instructor_code, i.full_name, i.phone, i.availability_status, i.first_aid_expiry, i.status as instructor_status,
  c.course_code, c.name as course_name, c.start_date, c.days, c.lifecycle_status,
  (select count(*) from instructor_conflicts(ci.instructor_id, ci.course_id)) as conflicts,
  (i.first_aid_expiry is not null and i.first_aid_expiry < c.start_date + c.days) as first_aid_expires
from course_instructors ci join instructors i on i.id = ci.instructor_id join courses c on c.id = ci.course_id;

grant select on course_readiness_v, course_participants_v, course_instructors_v to authenticated;
revoke all on course_readiness_v, course_participants_v, course_instructors_v from anon;

-- ------------------------------------------------------------------ RLS
drop policy if exists rc_read on readiness_categories;
drop policy if exists rc_write on readiness_categories;
create policy rc_read on readiness_categories for select to authenticated using (has_ops_access());
create policy rc_write on readiness_categories for all to authenticated using (has_perm('templates.manage')) with check (has_perm('templates.manage'));
drop policy if exists rit_read on readiness_item_templates;
drop policy if exists rit_write on readiness_item_templates;
create policy rit_read on readiness_item_templates for select to authenticated using (has_ops_access());
create policy rit_write on readiness_item_templates for all to authenticated using (has_perm('templates.manage')) with check (has_perm('templates.manage'));

drop policy if exists crc_read on course_readiness_checks;
drop policy if exists crc_ins on course_readiness_checks;
drop policy if exists crc_upd on course_readiness_checks;
drop policy if exists crc_del on course_readiness_checks;
create policy crc_read on course_readiness_checks for select to authenticated
  using (can_see_course(course_id) or responsible_user_id = auth.uid()
         or (has_perm('readiness.manage') and responsible_department_id = my_department()));
create policy crc_ins on course_readiness_checks for insert to authenticated with check (has_perm('readiness.manage') and can_see_course(course_id));
create policy crc_upd on course_readiness_checks for update to authenticated
  using ((has_perm('readiness.manage') and (can_see_course(course_id) or responsible_department_id = my_department())) or responsible_user_id = auth.uid())
  with check ((has_perm('readiness.manage') and (can_see_course(course_id) or responsible_department_id = my_department())) or responsible_user_id = auth.uid());
create policy crc_del on course_readiness_checks for delete to authenticated using (has_perm('readiness.manage') and can_see_course(course_id));

drop policy if exists gng_read on go_no_go_decisions;
create policy gng_read on go_no_go_decisions for select to authenticated using (can_see_course(course_id));
-- no insert/update/delete policy: decisions are written only by decide_go_no_go / the automatic withdrawal

drop policy if exists ins_read on instructors;
drop policy if exists ins_write on instructors;
create policy ins_read on instructors for select to authenticated
  using (deleted_at is null and (has_perm('instructors.view') or has_perm('instructors.manage') or profile_id = auth.uid()));
create policy ins_write on instructors for all to authenticated using (has_perm('instructors.manage')) with check (has_perm('instructors.manage'));

drop policy if exists ci_read on course_instructors;
drop policy if exists ci_write on course_instructors;
create policy ci_read on course_instructors for select to authenticated
  using (can_see_course(course_id) or exists(select 1 from instructors i where i.id = instructor_id and i.profile_id = auth.uid()));
create policy ci_write on course_instructors for all to authenticated
  using (has_perm('instructors.manage') and can_see_course(course_id)) with check (has_perm('instructors.manage') and can_see_course(course_id));

drop policy if exists pp_read on participant_profiles;
drop policy if exists pp_write on participant_profiles;
create policy pp_read on participant_profiles for select to authenticated using (deleted_at is null and (has_perm('participants.view') or has_perm('participants.manage')));
create policy pp_write on participant_profiles for all to authenticated using (has_perm('participants.manage')) with check (has_perm('participants.manage'));

drop policy if exists ps_all on participant_sensitive;
create policy ps_all on participant_sensitive for all to authenticated
  using (has_perm('participants.view_sensitive')) with check (has_perm('participants.view_sensitive'));

drop policy if exists pg_read on participant_groups;
drop policy if exists pg_write on participant_groups;
create policy pg_read on participant_groups for select to authenticated using (can_see_course(course_id));
create policy pg_write on participant_groups for all to authenticated
  using (has_perm('participants.manage') and can_see_course(course_id)) with check (has_perm('participants.manage') and can_see_course(course_id));

drop policy if exists att_read on attendance_records;
drop policy if exists att_write on attendance_records;
create policy att_read on attendance_records for select to authenticated using (can_see_course(course_id));
create policy att_write on attendance_records for all to authenticated
  using ((has_perm('participants.manage') and can_see_course(course_id)) or is_course_staff(course_id))
  with check ((has_perm('participants.manage') and can_see_course(course_id)) or is_course_staff(course_id));

-- Enrolments: field staff keep their access; ops users need participants.view and must be able to see the course.
drop policy if exists participants_read on participants;
create policy participants_read on participants for select to authenticated using (
  is_admin() or is_journey_staff() or is_course_staff(course_id)
  or coalesce((select role = 'warehouse' from profiles where id = auth.uid()), false)
  or ((has_perm('participants.view') or has_perm('participants.manage')) and can_see_course(course_id)));
drop policy if exists participants_ops_write on participants;
create policy participants_ops_write on participants for all to authenticated
  using (has_perm('participants.manage') and can_see_course(course_id)) with check (has_perm('participants.manage') and can_see_course(course_id));

grant execute on function public.can_see_course(uuid), public.course_readiness(uuid), public.open_critical_items(uuid),
  public.generate_readiness(uuid, text), public.decide_go_no_go(uuid, text, text, timestamptz, text),
  public.instructor_conflicts(uuid, uuid), public.participant_has_emergency(uuid) to authenticated;
revoke execute on function public.generate_readiness(uuid, text), public.decide_go_no_go(uuid, text, text, timestamptz, text),
  public.open_critical_items(uuid), public.instructor_conflicts(uuid, uuid), public.participant_has_emergency(uuid) from anon;

-- ------------------------------------------------------------------ seeds: readiness categories and standard checklist (reference data only)
insert into readiness_categories(code, name_ar, name_en, default_department_id, sort_order)
select v.code, v.ar, v.en, (select id from departments where code = v.dept), v.s from (values
  ('PARTICIPANTS','المشاركون','Participants','PART',1),
  ('INSTRUCTORS','المدربون','Instructors','INSTR',2),
  ('LOGISTICS','اللوجستيات','Logistics','LOG',3),
  ('EQUIPMENT','المعدات','Equipment','EQUIP',4),
  ('SITE','الموقع','Site','SITE',5),
  ('SAFETY','السلامة','Safety','SAFE',6),
  ('FINANCE','المالية','Finance','FIN',7),
  ('MATERIALS','مواد البرنامج','Program Materials','PD',8),
  ('CLIENT','متطلبات العميل','Client Requirements','PM',9)
) v(code, ar, en, dept, s)
on conflict (code) do nothing;

insert into readiness_item_templates(category_id, title, description, is_critical, relative_due_days, sort_order)
select (select id from readiness_categories where code = v.cat), v.title, v.descr, v.crit, v.days, v.s from (values
  ('PARTICIPANTS','قائمة المشاركين النهائية مؤكدة','العدد والأسماء مطابقة للمخطط',false,-7,1),
  ('PARTICIPANTS','بيانات الطوارئ لكل المشاركين مكتملة','جهة اتصال طوارئ لكل مشارك',true,-5,2),
  ('PARTICIPANTS','الموافقات مستلمة (المشارك/ولي الأمر)','نماذج الموافقة والإقرار',true,-5,3),
  ('PARTICIPANTS','المتطلبات الخاصة مراجعة','مراجعة المتطلبات الخاصة مع السلامة',true,-5,4),
  ('PARTICIPANTS','توزيع المجموعات منجز',null,false,-3,5),
  ('INSTRUCTORS','المدربون مؤكدون بالعدد والأدوار المطلوبة','نسبة المدربين إلى المشاركين محققة',true,-10,1),
  ('INSTRUCTORS','شهادات الإسعافات الأولية للمدربين سارية',null,true,-10,2),
  ('INSTRUCTORS','إحاطة المدربين منفذة','الإحاطة التشغيلية والسلامة',false,-2,3),
  ('LOGISTICS','النقل مؤكد','الحافلات والسائقين وخط السير',false,-5,1),
  ('LOGISTICS','السكن والإعاشة والمياه مؤكدة',null,false,-5,2),
  ('LOGISTICS','الجدول وخطة الحركة موزعة',null,false,-2,3),
  ('EQUIPMENT','المعدات مجهزة ومفحوصة',null,true,-3,1),
  ('EQUIPMENT','معدات السلامة والإسعاف جاهزة',null,true,-2,2),
  ('SITE','حجز الموقع مؤكد',null,false,-14,1),
  ('SITE','التصاريح والموافقات مستلمة',null,true,-7,2),
  ('SITE','تقييم الموقع منفذ',null,false,-14,3),
  ('SAFETY','تقييم المخاطر معتمد',null,true,-7,1),
  ('SAFETY','خطة الطوارئ معتمدة ومعممة',null,true,-5,2),
  ('SAFETY','التنسيق مع أقرب مرفق طبي',null,true,-3,3),
  ('SAFETY','وسائل الاتصال في الموقع مختبرة',null,true,-2,4),
  ('FINANCE','ميزانية الكورس معتمدة',null,false,-14,1),
  ('FINANCE','العهدة/السلفة التشغيلية مصروفة',null,false,-3,2),
  ('MATERIALS','البرنامج اليومي معتمد',null,false,-7,1),
  ('MATERIALS','المواد والأدلة جاهزة',null,false,-3,2),
  ('CLIENT','متطلبات العميل مؤكدة',null,false,-10,1),
  ('CLIENT','التأكيد النهائي مع العميل',null,false,-3,2)
) v(cat, title, descr, crit, days, s)
on conflict (template_set, title) do nothing;
