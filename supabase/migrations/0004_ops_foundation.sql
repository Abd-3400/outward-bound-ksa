-- =====================================================================
-- OBKSA Operations Management — Phase 1 (foundation) + Phase 2 (core delivery)
-- Run AFTER 0001–0003, as one script. Safe to re-run.
--
-- Naming: every "*_role_id" that means "who is responsible" points to a
-- job title (المسمى الوظيفي), so work can be assigned to a department and a
-- position before a person exists. Permission roles live in `roles`.
-- =====================================================================

-- ------------------------------------------------------------------ helpers
create or replace function public.touch_row() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  return new;
end $$;

-- Generic audit with old/new values (used by all ops tables).
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  changed jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, n->k) into changed from jsonb_object_keys(n) k
     where k not in ('updated_at','last_update') and (o->k) is distinct from (n->k);
    if changed is null then return new; end if;
    select jsonb_object_agg(k, o->k) into o from jsonb_object_keys(changed) k;
    n := changed;
  end if;
  insert into audit_log(entity, entity_id, action, user_id, details)
  values (tg_table_name, coalesce(n->>'id', o->>'id', n->>'task_id', o->>'task_id', n->>'role_id', o->>'role_id'),
          lower(tg_op) || case when tg_op = 'UPDATE' and n ? 'status' then ':' || (n->>'status') else '' end,
          auth.uid(), jsonb_build_object('old', o, 'new', n));
  return coalesce(new, old);
end $$;

-- Unique, gap-tolerant codes: P-0001, PG-0001, C-0001, T-000001 …
create table if not exists code_counters (prefix text primary key, last_value bigint not null default 0);
create or replace function public.next_code(p_prefix text, p_width int default 4) returns text
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  insert into code_counters(prefix, last_value) values (p_prefix, 1)
  on conflict (prefix) do update set last_value = code_counters.last_value + 1
  returning last_value into v;
  return p_prefix || '-' || lpad(v::text, p_width, '0');
end $$;
revoke execute on function public.next_code(text, int) from anon;

-- ------------------------------------------------------------------ organization
create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  legal_name text,
  logo_url text,
  timezone text not null default 'Asia/Riyadh',
  default_currency char(3) not null default 'SAR',
  default_locale text not null default 'ar',
  settings_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id)
);

-- ------------------------------------------------------------------ roles & permissions
create table if not exists roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]*$'),
  name_ar text not null,
  name_en text not null,
  description text,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id)
);
create table if not exists permissions (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  module text not null,
  action text not null,
  description text not null,
  sort_order int not null default 0
);
create table if not exists role_permissions (
  role_id uuid not null references roles(id) on delete cascade,
  permission_key text not null references permissions(key) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (role_id, permission_key)
);

-- ------------------------------------------------------------------ departments & job titles
create table if not exists departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z][A-Z0-9_]*$'),
  name_ar text not null,
  name_en text not null,
  manager_role_id uuid,               -- job title that manages the department (FK below)
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id)
);
create table if not exists job_titles (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references departments(id) on delete restrict,
  name_ar text not null,
  name_en text not null,
  description text,
  is_manager boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id),
  unique (department_id, name_ar)
);
do $$ begin
  alter table departments add constraint departments_manager_role_fk foreign key (manager_role_id) references job_titles(id) on delete set null;
exception when duplicate_object then null; end $$;

-- people: department, title, permission role, manager
alter table profiles add column if not exists department_id uuid references departments(id) on delete set null;
alter table profiles add column if not exists job_title_id uuid references job_titles(id) on delete set null;
alter table profiles add column if not exists ops_role_id uuid references roles(id) on delete set null;
alter table profiles add column if not exists manager_id uuid references profiles(id) on delete set null;
alter table profiles add column if not exists last_login_at timestamptz;
alter table profiles add column if not exists updated_at timestamptz not null default now();
create index if not exists profiles_department_idx on profiles(department_id);

create table if not exists membership_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  field text not null,
  old_value text,
  new_value text,
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default now()
);
create index if not exists membership_history_user_idx on membership_history(user_id, changed_at desc);

-- ------------------------------------------------------------------ permission checks
create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active and role = 'admin')
      or exists(select 1 from profiles pr join role_permissions rp on rp.role_id = pr.ops_role_id
                 where pr.id = auth.uid() and pr.active and rp.permission_key = p)
$$;
create or replace function public.my_department() returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from profiles where id = auth.uid()
$$;
create or replace function public.has_ops_access() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active and (role = 'admin' or ops_role_id is not null))
$$;

-- Guard profile changes: no privilege escalation, and history of every membership change.
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare f text; o text; n text;
begin
  if auth.uid() is not null and not is_admin() then
    if new.role is distinct from old.role then raise exception 'تغيير الدور التشغيلي الأساسي للمدير فقط'; end if;
    if new.ops_role_id is distinct from old.ops_role_id and new.ops_role_id is not null and exists (
         select 1 from role_permissions rp where rp.role_id = new.ops_role_id
            and not has_perm(rp.permission_key)) then
      raise exception 'لا يمكنك منح دور يملك صلاحيات لا تملكها';
    end if;
    if new.id = auth.uid() and new.ops_role_id is distinct from old.ops_role_id then
      raise exception 'لا يمكنك تغيير دورك بنفسك';
    end if;
  end if;
  foreach f in array array['role','department_id','job_title_id','ops_role_id','manager_id','active'] loop
    execute format('select ($1).%1$I::text, ($2).%1$I::text', f) into o, n using old, new;
    if o is distinct from n then
      insert into membership_history(user_id, field, old_value, new_value) values (new.id, f, o, n);
    end if;
  end loop;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_profile_update on profiles;
create trigger guard_profile_update before update on profiles for each row execute function guard_profile_update();

-- ------------------------------------------------------------------ master data
create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  client_code text unique,
  name text not null check (length(trim(name)) > 1),
  contact_person text,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text,
  address text,
  notes text,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id),
  deleted_at timestamptz
);
create unique index if not exists clients_name_uq on clients(lower(name)) where deleted_at is null;

create table if not exists sites (
  id uuid primary key default gen_random_uuid(),
  site_code text unique,
  name text not null,
  type text not null default 'outdoor' check (type in ('outdoor','camp','indoor','urban','desert','mountain','coastal','other')),
  address text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  capacity int check (capacity is null or capacity >= 0),
  access_notes text,
  permits_status text not null default 'not_required' check (permits_status in ('not_required','pending','approved','expired','rejected')),
  safety_notes text,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id),
  deleted_at timestamptz
);

-- ------------------------------------------------------------------ projects / programs / courses
create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  project_code text unique,
  client_id uuid references clients(id) on delete restrict,
  project_name text not null check (length(trim(project_name)) > 1),
  description text,
  scope text,
  contract_reference text,
  start_date date,
  end_date date,
  project_manager_role_id uuid references job_titles(id) on delete set null,
  project_manager_user_id uuid references profiles(id) on delete set null,
  budget_amount numeric(14,2) check (budget_amount is null or budget_amount >= 0),
  currency char(3) not null default 'SAR',
  status text not null default 'received' check (status in ('lead','received','planning','active','on_hold','closing','completed','cancelled')),
  priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
  progress_method text not null default 'weighted_tasks' check (progress_method in ('weighted_tasks','manual')),
  overall_progress numeric(5,2) not null default 0 check (overall_progress between 0 and 100),
  risk_level text not null default 'low' check (risk_level in ('low','medium','high','critical')),
  notes text,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id),
  deleted_at timestamptz,
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index if not exists projects_status_idx on projects(status) where deleted_at is null;
create index if not exists projects_client_idx on projects(client_id);

create table if not exists programs (
  id uuid primary key default gen_random_uuid(),
  program_code text unique,
  project_id uuid not null references projects(id) on delete restrict,
  name text not null check (length(trim(name)) > 1),
  description text,
  objectives text,
  learning_outcomes text,
  target_group text,
  planned_participants int check (planned_participants is null or planned_participants >= 0),
  start_date date,
  end_date date,
  status text not null default 'planning' check (status in ('planning','active','on_hold','completed','cancelled')),
  program_owner_role_id uuid references job_titles(id) on delete set null,
  program_owner_user_id uuid references profiles(id) on delete set null,
  weight numeric(6,2) not null default 1 check (weight > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id),
  deleted_at timestamptz,
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index if not exists programs_project_idx on programs(project_id);

-- Existing courses become the delivery unit (كورس/دفعة) under a program.
alter table courses drop constraint if exists courses_days_check;
alter table courses add constraint courses_days_check check (days between 1 and 60);
alter table courses add column if not exists course_code text unique;
alter table courses add column if not exists project_id uuid references projects(id) on delete restrict;
alter table courses add column if not exists program_id uuid references programs(id) on delete restrict;
alter table courses add column if not exists cohort_name text;
alter table courses add column if not exists course_type text;
alter table courses add column if not exists location_id uuid references sites(id) on delete set null;
alter table courses add column if not exists planned_participants int check (planned_participants is null or planned_participants >= 0);
alter table courses add column if not exists course_coordinator_role_id uuid references job_titles(id) on delete set null;
alter table courses add column if not exists lifecycle_status text not null default 'draft';
alter table courses drop constraint if exists courses_lifecycle_check;
alter table courses add constraint courses_lifecycle_check check (lifecycle_status in
  ('draft','planning','preparation','readiness_review','ready','go','no_go','in_progress','completed','closed','cancelled'));
alter table courses add column if not exists readiness_percentage numeric(5,2) not null default 0;
alter table courses add column if not exists go_no_go_decision text not null default 'pending' check (go_no_go_decision in ('pending','go','no_go'));
alter table courses add column if not exists decision_by uuid references profiles(id);
alter table courses add column if not exists decision_at timestamptz;
alter table courses add column if not exists notes text;
alter table courses add column if not exists weight numeric(6,2) not null default 1 check (weight > 0);
alter table courses add column if not exists updated_at timestamptz not null default now();
alter table courses add column if not exists updated_by uuid references profiles(id);
alter table courses add column if not exists deleted_at timestamptz;
create index if not exists courses_program_idx on courses(program_id);
create index if not exists courses_project_idx on courses(project_id);

create table if not exists project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  program_id uuid references programs(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  title text not null,
  description text,
  due_date date,
  completed_at timestamptz,
  status text not null default 'pending' check (status in ('pending','in_progress','completed','missed','cancelled')),
  owner_role_id uuid references job_titles(id) on delete set null,
  owner_user_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id)
);
create table if not exists project_deliverables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  program_id uuid references programs(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  title text not null,
  description text,
  acceptance_criteria text,
  due_date date,
  status text not null default 'pending' check (status in ('pending','in_progress','submitted','approved','rejected','cancelled')),
  weight numeric(6,2) not null default 1 check (weight > 0),
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id)
);
create table if not exists client_requirements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  requirement text not null,
  category text not null default 'general',
  priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
  owner_role_id uuid references job_titles(id) on delete set null,
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','met','not_met','cancelled')),
  evidence_attachment_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id)
);
create index if not exists milestones_project_idx on project_milestones(project_id);
create index if not exists deliverables_project_idx on project_deliverables(project_id);
create index if not exists requirements_project_idx on client_requirements(project_id);

-- Keep the hierarchy consistent (program ⊂ project, course ⊂ program) and assign codes.
create or replace function public.ops_codes_and_hierarchy() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- plpgsql resolves every field in an expression, so each table gets its own branch
  if tg_table_name = 'clients' then
    if new.client_code is null then new.client_code := next_code('CL'); end if;
  elsif tg_table_name = 'sites' then
    if new.site_code is null then new.site_code := next_code('S'); end if;
  elsif tg_table_name = 'projects' then
    if new.project_code is null then new.project_code := next_code('P'); end if;
  elsif tg_table_name = 'programs' then
    if new.program_code is null then new.program_code := next_code('PG'); end if;
  elsif tg_table_name = 'courses' then
    if new.course_code is null then new.course_code := next_code('C'); end if;
    if new.program_id is not null then
      select project_id into new.project_id from programs where id = new.program_id;
    end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['clients','sites','projects','programs','courses'] loop
    execute format('drop trigger if exists codes_%1$s on %1$s', t);
    execute format('create trigger codes_%1$s before insert or update on %1$s for each row execute function ops_codes_and_hierarchy()', t);
  end loop;
end $$;
-- Backfill codes for courses created before this migration.
update courses set course_code = next_code('C') where course_code is null;

-- ------------------------------------------------------------------ task templates
create table if not exists task_templates (
  id uuid primary key default gen_random_uuid(),
  template_set text not null default 'standard' check (template_set ~ '^[a-z0-9_]+$'),
  template_name text not null,
  applies_to text not null check (applies_to in ('project','program','course','development')),
  phase text not null,
  department_id uuid not null references departments(id) on delete restrict,
  job_title_id uuid references job_titles(id) on delete set null,
  default_title text not null,
  description text,
  default_priority text not null default 'medium' check (default_priority in ('critical','high','medium','low')),
  relative_due_days int,
  relative_to text not null default 'start' check (relative_to in ('start','end')),
  default_weight numeric(6,2) not null default 1 check (default_weight > 0),
  is_mandatory boolean not null default true,
  is_safety_critical boolean not null default false,
  sort_order int not null default 0,
  checklist_json jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist_json) = 'array'),
  version int not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id),
  unique (template_set, applies_to, default_title)
);
create or replace function public.bump_template_version() returns trigger
language plpgsql as $$
begin
  if (new.default_title, new.description, new.department_id, new.job_title_id, new.default_priority, new.relative_due_days, new.relative_to, new.checklist_json, new.default_weight)
     is distinct from (old.default_title, old.description, old.department_id, old.job_title_id, old.default_priority, old.relative_due_days, old.relative_to, old.checklist_json, old.default_weight) then
    new.version := old.version + 1;
  end if;
  return new;
end $$;
drop trigger if exists bump_template_version on task_templates;
create trigger bump_template_version before update on task_templates for each row execute function bump_template_version();

-- ------------------------------------------------------------------ tasks
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  task_code text unique,
  title text not null check (length(trim(title)) > 1),
  description text,
  workstream text not null default 'delivery' check (workstream in ('delivery','internal_development','internal_task')),
  project_id uuid references projects(id) on delete cascade,
  program_id uuid references programs(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  development_initiative_id uuid,           -- FK added with the Development Center (phase 5)
  parent_task_id uuid references tasks(id) on delete cascade,
  template_id uuid references task_templates(id) on delete set null,
  template_version int,
  phase text,
  department_id uuid references departments(id) on delete set null,
  responsible_role_id uuid references job_titles(id) on delete set null,
  assignee_user_id uuid references profiles(id) on delete set null,
  reviewer_role_id uuid references job_titles(id) on delete set null,
  status text not null default 'not_started' check (status in ('not_started','planned','in_progress','waiting','blocked','completed','cancelled')),
  priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
  progress_percent int not null default 0 check (progress_percent between 0 and 100),
  weight numeric(6,2) not null default 1 check (weight > 0),
  is_safety_critical boolean not null default false,
  start_date date,
  due_date date,
  completed_at timestamptz,
  last_update timestamptz not null default now(),
  next_action text,
  blocker_description text,
  status_reason text,                        -- reason for the latest change, copied into task_history
  requires_approval boolean not null default false,
  approval_status text not null default 'not_required' check (approval_status in ('not_required','pending','approved','rejected')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  updated_by uuid references profiles(id),
  deleted_at timestamptz,
  -- one main owner: a client project chain OR an internal initiative, never both
  constraint tasks_single_owner check (not (project_id is not null and development_initiative_id is not null)),
  constraint tasks_workstream_owner check (
    (workstream = 'delivery' and project_id is not null) or
    (workstream = 'internal_development' and development_initiative_id is not null and project_id is null) or
    (workstream = 'internal_task' and project_id is null)),
  constraint tasks_blocked_reason check (status <> 'blocked' or coalesce(trim(blocker_description), '') <> ''),
  check (due_date is null or start_date is null or due_date >= start_date),
  check (parent_task_id is null or parent_task_id <> id)
);
create index if not exists tasks_project_idx on tasks(project_id) where deleted_at is null;
create index if not exists tasks_course_idx on tasks(course_id) where deleted_at is null;
create index if not exists tasks_department_idx on tasks(department_id, status) where deleted_at is null;
create index if not exists tasks_assignee_idx on tasks(assignee_user_id, status) where deleted_at is null;
create index if not exists tasks_due_idx on tasks(due_date) where deleted_at is null and status not in ('completed','cancelled');
-- a template generates at most one task per course / project
create unique index if not exists tasks_tpl_course_uq on tasks(course_id, template_id) where template_id is not null and course_id is not null;
create unique index if not exists tasks_tpl_project_uq on tasks(project_id, template_id) where template_id is not null and course_id is null and program_id is null;
create unique index if not exists tasks_tpl_program_uq on tasks(program_id, template_id) where template_id is not null and course_id is null and program_id is not null;

create table if not exists task_checklist_items (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  title text not null,
  is_completed boolean not null default false,
  completed_by uuid references profiles(id),
  completed_at timestamptz,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists checklist_task_idx on task_checklist_items(task_id);
create table if not exists task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  user_id uuid not null references profiles(id) default auth.uid(),
  comment text not null check (length(trim(comment)) > 0 and length(comment) <= 4000),
  created_at timestamptz not null default now()
);
create index if not exists comments_task_idx on task_comments(task_id, created_at);
-- every change of status, due date, owner, department, priority, progress
create table if not exists task_history (
  id bigint generated always as identity primary key,
  task_id uuid not null references tasks(id) on delete cascade,
  field text not null,
  old_value text,
  new_value text,
  reason text,
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default now()
);
create index if not exists task_history_idx on task_history(task_id, changed_at desc);
create table if not exists task_dependencies (
  id uuid primary key default gen_random_uuid(),
  predecessor_task_id uuid not null references tasks(id) on delete cascade,
  successor_task_id uuid not null references tasks(id) on delete cascade,
  dependency_type text not null default 'finish_to_start' check (dependency_type in ('finish_to_start','start_to_start','finish_to_finish')),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  unique (predecessor_task_id, successor_task_id),
  check (predecessor_task_id <> successor_task_id)
);
create table if not exists task_assignments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  department_id uuid references departments(id) on delete set null,
  responsible_role_id uuid references job_titles(id) on delete set null,
  assigned_user_id uuid references profiles(id) on delete set null,
  assignment_type text not null check (assignment_type in ('accountable','responsible','consulted','informed')),
  due_date date,
  status text not null default 'active' check (status in ('active','done','removed')),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  check (department_id is not null or responsible_role_id is not null or assigned_user_id is not null)
);
create unique index if not exists task_one_accountable on task_assignments(task_id) where assignment_type = 'accountable' and status = 'active';
create index if not exists task_assignments_task_idx on task_assignments(task_id);

-- Task rules: hierarchy, codes, completion, history, accountable owner, notifications.
create or replace function public.tasks_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.task_code is null then new.task_code := next_code('T', 6); end if;
  if new.course_id is not null then
    select program_id, project_id into new.program_id, new.project_id from courses where id = new.course_id;
    if new.project_id is null and new.workstream = 'delivery' then raise exception 'الكورس غير مرتبط بمشروع'; end if;
  elsif new.program_id is not null then
    select project_id into new.project_id from programs where id = new.program_id;
  end if;
  if new.department_id is null and new.responsible_role_id is not null then
    select department_id into new.department_id from job_titles where id = new.responsible_role_id;
  end if;
  if new.status = 'completed' then
    new.progress_percent := 100;
    if tg_op = 'INSERT' or old.status <> 'completed' then new.completed_at := now(); end if;
  elsif tg_op = 'UPDATE' and old.status = 'completed' then
    new.completed_at := null;
  end if;
  if new.status <> 'blocked' and tg_op = 'UPDATE' and old.status = 'blocked' and new.blocker_description = old.blocker_description then
    new.blocker_description := null;
  end if;
  if tg_op = 'UPDATE' then
    -- task owners may report progress, not restructure the task
    if auth.uid() is not null and not has_perm('tasks.edit_all') and (
         new.title is distinct from old.title or new.due_date is distinct from old.due_date or new.start_date is distinct from old.start_date
      or new.department_id is distinct from old.department_id or new.responsible_role_id is distinct from old.responsible_role_id
      or new.project_id is distinct from old.project_id or new.course_id is distinct from old.course_id or new.weight is distinct from old.weight
      or new.priority is distinct from old.priority or new.workstream is distinct from old.workstream)
      and not (has_perm('tasks.assign') and (new.title, new.due_date, new.start_date, new.project_id, new.course_id, new.weight, new.priority, new.workstream)
                is not distinct from (old.title, old.due_date, old.start_date, old.project_id, old.course_id, old.weight, old.priority, old.workstream)) then
      raise exception 'يمكنك تحديث الحالة والتقدم فقط في هذه المهمة';
    end if;
    if new.assignee_user_id is distinct from old.assignee_user_id and auth.uid() is not null
       and not (has_perm('tasks.assign') or has_perm('tasks.edit_all')) then
      raise exception 'تعيين المسؤول يتطلب صلاحية الإسناد';
    end if;
    if new.status = 'completed' and old.status <> 'completed' and new.requires_approval and new.approval_status <> 'approved' then
      new.approval_status := 'pending';
    end if;
    -- approval: only tasks.approve holders, never the person who did the task
    if new.approval_status is distinct from old.approval_status and new.approval_status in ('approved','rejected') and auth.uid() is not null then
      if not has_perm('tasks.approve') then raise exception 'اعتماد المهام يتطلب صلاحية الاعتماد'; end if;
      if old.assignee_user_id = auth.uid() then raise exception 'لا يمكن اعتماد مهمة مسندة إليك'; end if;
      if new.approval_status = 'rejected' and new.status = 'completed' then new.status := 'in_progress'; new.completed_at := null; end if;
    end if;
    if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null and not has_perm('tasks.delete') then
      raise exception 'حذف المهام يتطلب صلاحية الحذف';
    end if;
    if new.requires_approval is distinct from old.requires_approval and auth.uid() is not null and not has_perm('tasks.edit_all') then
      raise exception 'تغيير متطلب الاعتماد يتطلب صلاحية تعديل المهام';
    end if;
  end if;
  new.last_update := now();
  new.updated_at := now();
  if auth.uid() is not null then new.updated_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists tasks_before on tasks;
create trigger tasks_before before insert or update on tasks for each row execute function tasks_before();

create or replace function public.tasks_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare f text; o text; n text;
begin
  if tg_op = 'INSERT' then
    insert into task_history(task_id, field, new_value, reason) values (new.id, 'created', new.status, new.status_reason);
    insert into task_assignments(task_id, department_id, responsible_role_id, assigned_user_id, assignment_type, due_date)
    select new.id, new.department_id, new.responsible_role_id, new.assignee_user_id, 'accountable', new.due_date
     where new.department_id is not null or new.responsible_role_id is not null or new.assignee_user_id is not null;
  else
    foreach f in array array['status','due_date','assignee_user_id','responsible_role_id','department_id','priority','progress_percent','approval_status'] loop
      execute format('select ($1).%1$I::text, ($2).%1$I::text', f) into o, n using old, new;
      if o is distinct from n then
        insert into task_history(task_id, field, old_value, new_value, reason)
        values (new.id, f, o, n, case when f = 'status' or f = 'due_date' then new.status_reason end);
      end if;
    end loop;
    if (old.department_id, old.responsible_role_id, old.assignee_user_id) is distinct from (new.department_id, new.responsible_role_id, new.assignee_user_id) then
      update task_assignments set department_id = new.department_id, responsible_role_id = new.responsible_role_id, assigned_user_id = new.assignee_user_id
       where task_id = new.id and assignment_type = 'accountable' and status = 'active';
      if not found then
        insert into task_assignments(task_id, department_id, responsible_role_id, assigned_user_id, assignment_type, due_date)
        select new.id, new.department_id, new.responsible_role_id, new.assignee_user_id, 'accountable', new.due_date
         where new.department_id is not null or new.responsible_role_id is not null or new.assignee_user_id is not null;
      end if;
    end if;
  end if;
  -- in-app notifications
  if new.assignee_user_id is not null and (tg_op = 'INSERT' or new.assignee_user_id is distinct from old.assignee_user_id)
     and new.assignee_user_id is distinct from auth.uid() then
    insert into notifications(user_id, kind, title, body, link, dedupe_key)
    values (new.assignee_user_id, 'ops_task_assigned', 'مهمة مسندة إليك: ' || new.title, new.task_code || coalesce(' · الاستحقاق ' || new.due_date::text, ''),
            '/ops/task?id=' || new.id, 'ops_assign:' || new.id || ':' || new.assignee_user_id)
    on conflict do nothing;
  end if;
  if tg_op = 'UPDATE' and new.status = 'blocked' and old.status <> 'blocked' then
    insert into notifications(user_id, kind, title, body, link, dedupe_key)
    select distinct u, 'ops_task_blocked', 'مهمة متوقفة: ' || new.title, coalesce(new.blocker_description, ''), '/ops/task?id=' || new.id,
           'ops_blocked:' || new.id || ':' || extract(epoch from now())::bigint
      from (select new.assignee_user_id u union select p.project_manager_user_id from projects p where p.id = new.project_id) x
     where u is not null and u is distinct from auth.uid()
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists tasks_after on tasks;
create trigger tasks_after after insert or update on tasks for each row execute function tasks_after();

create or replace function public.checklist_before() returns trigger
language plpgsql as $$
begin
  if new.is_completed and (tg_op = 'INSERT' or not old.is_completed) then new.completed_at := now(); new.completed_by := auth.uid();
  elsif not new.is_completed then new.completed_at := null; new.completed_by := null; end if;
  return new;
end $$;
drop trigger if exists checklist_before on task_checklist_items;
create trigger checklist_before before insert or update on task_checklist_items for each row execute function checklist_before();

-- Reject dependency cycles.
create or replace function public.guard_dependency_cycle() returns trigger
language plpgsql as $$
begin
  if exists (with recursive chain(id) as (
      select successor_task_id from task_dependencies where predecessor_task_id = new.successor_task_id
      union select d.successor_task_id from task_dependencies d join chain c on d.predecessor_task_id = c.id)
    select 1 from chain where id = new.predecessor_task_id) then
    raise exception 'هذه الاعتمادية تُنشئ حلقة';
  end if;
  return new;
end $$;
drop trigger if exists guard_dependency_cycle on task_dependencies;
create trigger guard_dependency_cycle before insert or update on task_dependencies for each row execute function guard_dependency_cycle();

-- ------------------------------------------------------------------ visibility
create or replace function public.can_see_project(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_perm('projects.view_all')
      or exists(select 1 from projects where id = p and project_manager_user_id = auth.uid())
      or exists(select 1 from tasks t where t.project_id = p and t.deleted_at is null
                 and (t.assignee_user_id = auth.uid() or (t.department_id = my_department() and has_perm('tasks.view_department'))))
$$;
create or replace function public.can_see_task(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from tasks x where x.id = t and (
      has_perm('tasks.view_all') or x.assignee_user_id = auth.uid()
      or (has_perm('tasks.view_department') and x.department_id = my_department())
      or (x.project_id is not null and exists(select 1 from projects p where p.id = x.project_id and p.project_manager_user_id = auth.uid()))
      or exists(select 1 from task_assignments a where a.task_id = x.id and a.assigned_user_id = auth.uid() and a.status = 'active')))
$$;
create or replace function public.can_update_task(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from tasks x where x.id = t and (
      has_perm('tasks.edit_all') or x.assignee_user_id = auth.uid()
      or (has_perm('tasks.assign') and (has_perm('tasks.view_all') or x.department_id = my_department()))
      or (has_perm('tasks.edit_department') and x.department_id = my_department())))
$$;

-- Weighted progress, and how it was computed (shown in the UI).
create or replace function public.project_progress(p uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case when pr.progress_method = 'manual' then pr.overall_progress
    else coalesce((select round(sum(t.weight * t.progress_percent) / nullif(sum(t.weight), 0), 1)
                     from tasks t where t.project_id = p and t.status <> 'cancelled' and t.deleted_at is null and t.parent_task_id is null), 0) end
  from projects pr where pr.id = p
$$;
create or replace function public.course_progress(c uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(round(sum(t.weight * t.progress_percent) / nullif(sum(t.weight), 0), 1), 0)
    from tasks t where t.course_id = c and t.status <> 'cancelled' and t.deleted_at is null and t.parent_task_id is null
$$;

-- ------------------------------------------------------------------ views (RLS of the base tables applies)
drop view if exists tasks_v;
create view tasks_v with (security_invoker = true) as
select t.*,
  (t.due_date is not null and t.due_date < (now() at time zone 'Asia/Riyadh')::date and t.status not in ('completed','cancelled')) as is_overdue,
  p.project_code, p.project_name, pg.program_code, pg.name as program_name, c.course_code, c.name as course_name,
  d.name_ar as department_name, jt.name_ar as responsible_role_name, u.full_name as assignee_name
from tasks t
left join projects p on p.id = t.project_id
left join programs pg on pg.id = t.program_id
left join courses c on c.id = t.course_id
left join departments d on d.id = t.department_id
left join job_titles jt on jt.id = t.responsible_role_id
left join profiles u on u.id = t.assignee_user_id
where t.deleted_at is null;

-- projects_v: the budget is shown only to finance.view holders. Row visibility is enforced inside the view
-- (can_see_project), because the base table's budget column is not readable by app users at all.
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
    select %s, cl.name as client_name, jt.name_ar as project_manager_role_name, u.full_name as project_manager_name,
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
  -- app users may read every project column except the budget
  select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
   where table_schema = 'public' and table_name = 'projects' and column_name not in ('budget_amount','contract_value');
  execute 'revoke select on projects from anon, authenticated';
  execute format('grant select (%s) on projects to authenticated', cols);
end $v$;
revoke all on projects_v from anon;
grant select on projects_v to authenticated;

-- ------------------------------------------------------------------ RPCs
-- Generate the standard task list for a course / program / project from templates. No duplicates.
create or replace function public.generate_tasks(p_course uuid default null, p_program uuid default null, p_project uuid default null, p_template_set text default 'standard')
returns int language plpgsql security definer set search_path = public as $$
declare
  scope text; v_project uuid; v_program uuid; v_start date; v_end date; n int := 0; r record; new_id uuid;
begin
  if not has_perm('tasks.create') then raise exception 'لا تملك صلاحية إنشاء المهام'; end if;
  if p_course is not null then
    scope := 'course';
    select project_id, program_id, start_date, start_date + (days - 1) into v_project, v_program, v_start, v_end from courses where id = p_course;
    if v_project is null then raise exception 'اربط الكورس بمشروع وبرنامج أولًا'; end if;
  elsif p_program is not null then
    scope := 'program';
    select project_id, start_date, end_date into v_project, v_start, v_end from programs where id = p_program;
    v_program := p_program;
  elsif p_project is not null then
    scope := 'project';
    select id, start_date, end_date into v_project, v_start, v_end from projects where id = p_project;
  else raise exception 'حدد الكورس أو البرنامج أو المشروع';
  end if;
  if not can_see_project(v_project) then raise exception 'غير مصرح'; end if;

  for r in select * from task_templates where template_set = p_template_set and applies_to = scope and active order by sort_order, default_title loop
    insert into tasks(title, description, workstream, project_id, program_id, course_id, template_id, template_version, phase,
                      department_id, responsible_role_id, priority, weight, is_safety_critical, due_date, status, status_reason)
    values (r.default_title, r.description, 'delivery', v_project, v_program, p_course, r.id, r.version, r.phase,
            r.department_id, r.job_title_id, r.default_priority, r.default_weight, r.is_safety_critical,
            case when r.relative_due_days is null then null
                 when r.relative_to = 'end' then coalesce(v_end, v_start) + r.relative_due_days
                 else v_start + r.relative_due_days end,
            'not_started', 'مولّدة من القالب')
    on conflict do nothing
    returning id into new_id;
    if new_id is not null then
      n := n + 1;
      insert into task_checklist_items(task_id, title, sort_order)
      select new_id, value #>> '{}', ordinality from jsonb_array_elements(r.checklist_json) with ordinality;
      new_id := null;
    end if;
  end loop;
  return n;
end $$;

-- Explicitly push a template's current wording to tasks generated from it that have not started.
create or replace function public.sync_template_tasks(p_template uuid) returns int
language plpgsql security definer set search_path = public as $$
declare r task_templates; n int;
begin
  if not has_perm('templates.manage') then raise exception 'غير مصرح'; end if;
  select * into r from task_templates where id = p_template;
  update tasks set title = r.default_title, description = r.description, department_id = r.department_id,
         responsible_role_id = r.job_title_id, priority = r.default_priority, weight = r.default_weight, template_version = r.version,
         status_reason = 'تحديث من القالب'
   where template_id = p_template and status in ('not_started','planned') and coalesce(template_version, 0) < r.version and deleted_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Copy a whole template set (to version or adapt it).
create or replace function public.copy_template_set(p_src text, p_dst text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not has_perm('templates.manage') then raise exception 'غير مصرح'; end if;
  insert into task_templates(template_set, template_name, applies_to, phase, department_id, job_title_id, default_title, description,
         default_priority, relative_due_days, relative_to, default_weight, is_mandatory, is_safety_critical, sort_order, checklist_json, active)
  select p_dst, template_name, applies_to, phase, department_id, job_title_id, default_title, description,
         default_priority, relative_due_days, relative_to, default_weight, is_mandatory, is_safety_critical, sort_order, checklist_json, active
    from task_templates where template_set = p_src
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.touch_last_login() returns void
language sql security definer set search_path = public as $$
  update profiles set last_login_at = now() where id = auth.uid()
$$;

-- ------------------------------------------------------------------ triggers: updated_at + audit
do $$
declare t text;
begin
  foreach t in array array['organizations','roles','departments','job_titles','clients','sites','projects','programs',
                           'project_milestones','project_deliverables','client_requirements','task_templates'] loop
    execute format('drop trigger if exists touch_%1$s on %1$s', t);
    execute format('create trigger touch_%1$s before update on %1$s for each row execute function touch_row()', t);
  end loop;
  foreach t in array array['organizations','roles','role_permissions','departments','job_titles','clients','sites','projects','programs',
                           'project_milestones','project_deliverables','client_requirements','task_templates','tasks','task_assignments',
                           'task_dependencies'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_row()', t);
  end loop;
end $$;
-- courses keep their 0001 audit trigger; add updated_at
drop trigger if exists touch_courses on courses;
create trigger touch_courses before update on courses for each row execute function touch_row();

-- ------------------------------------------------------------------ RLS
do $$
declare t text;
begin
  foreach t in array array['organizations','roles','permissions','role_permissions','departments','job_titles','membership_history','code_counters',
                           'clients','sites','projects','programs','project_milestones','project_deliverables','client_requirements',
                           'task_templates','tasks','task_checklist_items','task_comments','task_history','task_dependencies','task_assignments'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' and tablename in
    ('organizations','roles','permissions','role_permissions','departments','job_titles','membership_history','code_counters',
     'clients','sites','projects','programs','project_milestones','project_deliverables','client_requirements',
     'task_templates','tasks','task_checklist_items','task_comments','task_history','task_dependencies','task_assignments')
  loop execute format('drop policy %I on %I', r.policyname, r.tablename); end loop;
end $$;

-- reference data: every signed-in user reads; managers write
create policy org_read on organizations for select to authenticated using (true);
create policy org_write on organizations for update to authenticated using (has_perm('settings.manage')) with check (has_perm('settings.manage'));
create policy roles_read on roles for select to authenticated using (true);
create policy roles_write on roles for all to authenticated using (has_perm('roles.manage')) with check (has_perm('roles.manage'));
create policy perms_read on permissions for select to authenticated using (true);
create policy rp_read on role_permissions for select to authenticated using (true);
create policy rp_write on role_permissions for all to authenticated using (has_perm('roles.manage')) with check (has_perm('roles.manage'));
create policy dept_read on departments for select to authenticated using (true);
create policy dept_write on departments for all to authenticated using (has_perm('departments.manage')) with check (has_perm('departments.manage'));
create policy jt_read on job_titles for select to authenticated using (true);
create policy jt_write on job_titles for all to authenticated using (has_perm('departments.manage')) with check (has_perm('departments.manage'));
create policy mh_read on membership_history for select to authenticated using (has_perm('users.manage') or has_perm('audit.view') or user_id = auth.uid());
drop policy if exists profiles_ops_update on profiles;
create policy profiles_ops_update on profiles for update to authenticated using (has_perm('users.manage')) with check (has_perm('users.manage'));

create policy clients_read on clients for select to authenticated using (has_perm('clients.view'));
create policy clients_ins on clients for insert to authenticated with check (has_perm('clients.create'));
create policy clients_upd on clients for update to authenticated using (has_perm('clients.edit')) with check (has_perm('clients.edit'));
create policy clients_del on clients for delete to authenticated using (has_perm('clients.delete'));
create policy sites_read on sites for select to authenticated using (has_ops_access());
create policy sites_write on sites for all to authenticated using (has_perm('sites.manage')) with check (has_perm('sites.manage'));

create policy projects_read on projects for select to authenticated using (can_see_project(id));
create policy projects_ins on projects for insert to authenticated with check (has_perm('projects.create'));
create policy projects_upd on projects for update to authenticated
  using (has_perm('projects.edit') and (has_perm('projects.view_all') or project_manager_user_id = auth.uid()))
  with check (has_perm('projects.edit'));
create policy projects_del on projects for delete to authenticated using (has_perm('projects.delete'));

create policy programs_read on programs for select to authenticated using (can_see_project(project_id));
create policy programs_write on programs for all to authenticated
  using (has_perm('programs.manage') and can_see_project(project_id)) with check (has_perm('programs.manage') and can_see_project(project_id));

-- courses: keep the field policies from 0001; ops users manage project courses
drop policy if exists courses_ops_ins on courses;
drop policy if exists courses_ops_upd on courses;
create policy courses_ops_ins on courses for insert to authenticated with check (has_perm('courses.manage') and program_id is not null);
create policy courses_ops_upd on courses for update to authenticated
  using (has_perm('courses.manage') and (project_id is null or can_see_project(project_id))) with check (has_perm('courses.manage'));

create policy ms_read on project_milestones for select to authenticated using (can_see_project(project_id));
create policy ms_write on project_milestones for all to authenticated using (has_perm('projects.edit') and can_see_project(project_id)) with check (has_perm('projects.edit') and can_see_project(project_id));
create policy dl_read on project_deliverables for select to authenticated using (can_see_project(project_id));
create policy dl_write on project_deliverables for all to authenticated using (has_perm('projects.edit') and can_see_project(project_id)) with check (has_perm('projects.edit') and can_see_project(project_id));
create policy cr_read on client_requirements for select to authenticated using (can_see_project(project_id));
create policy cr_write on client_requirements for all to authenticated using (has_perm('projects.edit') and can_see_project(project_id)) with check (has_perm('projects.edit') and can_see_project(project_id));

create policy tpl_read on task_templates for select to authenticated using (has_perm('templates.view') or has_perm('templates.manage'));
create policy tpl_write on task_templates for all to authenticated using (has_perm('templates.manage')) with check (has_perm('templates.manage'));

create policy tasks_read on tasks for select to authenticated using (deleted_at is null and can_see_task(id));
create policy tasks_ins on tasks for insert to authenticated with check (
  has_perm('tasks.create') and (project_id is null or can_see_project(project_id) or has_perm('projects.view_all')));
create policy tasks_upd on tasks for update to authenticated using (can_update_task(id)) with check (true);
create policy tasks_del on tasks for delete to authenticated using (has_perm('tasks.delete'));

create policy chk_read on task_checklist_items for select to authenticated using (can_see_task(task_id));
create policy chk_write on task_checklist_items for all to authenticated using (can_update_task(task_id)) with check (can_update_task(task_id));
create policy cm_read on task_comments for select to authenticated using (can_see_task(task_id));
create policy cm_ins on task_comments for insert to authenticated with check (can_see_task(task_id) and user_id = auth.uid());
create policy cm_del on task_comments for delete to authenticated using (user_id = auth.uid() or has_perm('tasks.delete'));
create policy th_read on task_history for select to authenticated using (can_see_task(task_id));
create policy dep_read on task_dependencies for select to authenticated using (can_see_task(successor_task_id));
create policy dep_write on task_dependencies for all to authenticated using (has_perm('tasks.edit_all') or can_update_task(successor_task_id))
  with check ((has_perm('tasks.edit_all') or can_update_task(successor_task_id)) and can_see_task(predecessor_task_id));
create policy ta_read on task_assignments for select to authenticated using (can_see_task(task_id));
create policy ta_write on task_assignments for all to authenticated using (has_perm('tasks.assign') or has_perm('tasks.edit_all'))
  with check (has_perm('tasks.assign') or has_perm('tasks.edit_all'));

-- audit log: also for auditors
drop policy if exists audit_read on audit_log;
create policy audit_read on audit_log for select to authenticated using (has_role(array['admin','warehouse']::user_role[]) or has_perm('audit.view'));

revoke all on code_counters from anon, authenticated;
grant execute on function public.has_perm(text), public.has_ops_access(), public.my_department(), public.project_progress(uuid), public.course_progress(uuid),
  public.generate_tasks(uuid, uuid, uuid, text), public.sync_template_tasks(uuid), public.copy_template_set(text, text), public.touch_last_login() to authenticated;
revoke execute on function public.generate_tasks(uuid, uuid, uuid, text), public.sync_template_tasks(uuid), public.copy_template_set(text, text) from anon;

-- =====================================================================
-- Seed reference data (idempotent). No people, clients or projects.
-- =====================================================================
insert into organizations(name, legal_name)
select 'أوتوورد باوند السعودية', 'Outward Bound Kingdom of Saudi Arabia'
where not exists (select 1 from organizations);

insert into permissions(key, module, action, description, sort_order) values
  ('settings.manage','settings','manage','إعدادات المؤسسة',10),
  ('users.manage','users','manage','إدارة المستخدمين وربطهم بالأقسام والمسميات',20),
  ('roles.manage','roles','manage','إدارة الأدوار والصلاحيات',30),
  ('departments.manage','departments','manage','إدارة الأقسام والمسميات',40),
  ('audit.view','audit','view','عرض سجل التدقيق',50),
  ('clients.view','clients','view','عرض العملاء',100),
  ('clients.create','clients','create','إضافة عميل',101),
  ('clients.edit','clients','edit','تعديل عميل',102),
  ('clients.delete','clients','delete','حذف عميل',103),
  ('sites.manage','sites','manage','إدارة المواقع',110),
  ('projects.view_all','projects','view_all','عرض كل المشاريع',200),
  ('projects.create','projects','create','إنشاء مشروع',201),
  ('projects.edit','projects','edit','تعديل مشروع ومخرجاته ومتطلباته',202),
  ('projects.delete','projects','delete','حذف مشروع',203),
  ('projects.approve','projects','approve','اعتماد إغلاق المشروع والمخرجات',204),
  ('programs.manage','programs','manage','إنشاء وتعديل البرامج',210),
  ('courses.manage','courses','manage','إنشاء وتعديل الكورسات',220),
  ('tasks.view_all','tasks','view_all','عرض كل المهام',300),
  ('tasks.view_department','tasks','view_department','عرض مهام القسم',301),
  ('tasks.create','tasks','create','إنشاء مهام وتوليدها من القوالب',302),
  ('tasks.edit_all','tasks','edit_all','تعديل أي مهمة',303),
  ('tasks.edit_department','tasks','edit_department','تحديث مهام القسم',304),
  ('tasks.assign','tasks','assign','إسناد المهام',305),
  ('tasks.delete','tasks','delete','حذف المهام',306),
  ('tasks.approve','tasks','approve','اعتماد المهام',307),
  ('templates.view','templates','view','عرض قوالب المهام',310),
  ('templates.manage','templates','manage','إدارة قوالب المهام',311),
  ('reports.view','reports','view','عرض التقارير',400),
  ('reports.export','reports','export','تصدير البيانات',401),
  ('finance.view','finance','view','عرض البيانات المالية',500),
  ('finance.manage','finance','manage','إدخال الميزانيات والمصروفات',501),
  ('finance.approve','finance','approve','اعتماد الميزانيات والمصروفات',502),
  ('safety.view','safety','view','عرض المخاطر والسلامة',600),
  ('safety.manage','safety','manage','إدارة المخاطر وخطط الطوارئ',601),
  ('incidents.view_restricted','incidents','view_restricted','عرض الحوادث المقيدة',602),
  ('readiness.manage','readiness','manage','تحديث عناصر الجاهزية',650),
  ('readiness.decide','readiness','decide','قرار GO / NO-GO',651),
  ('participants.view_sensitive','participants','view_sensitive','عرض بيانات المشاركين الحساسة',700),
  ('development.view','development','view','عرض مبادرات التطوير',800),
  ('development.manage','development','manage','إدارة مبادرات التطوير',801),
  ('internal.manage','internal','manage','إدارة الطلبات والاجتماعات الداخلية',810)
on conflict (key) do update set description = excluded.description, module = excluded.module, action = excluded.action, sort_order = excluded.sort_order;

insert into roles(key, name_ar, name_en, description, is_system) values
  ('system_admin','مدير النظام','System Administrator','كل الصلاحيات',true),
  ('ops_director','مدير العمليات / الإدارة العليا','Operations Director','رؤية شاملة واعتمادات',true),
  ('project_manager','مدير مشروع','Project Manager','إدارة المشاريع والبرامج والكورسات والمهام',true),
  ('department_manager','مدير قسم','Department Manager','متابعة وإسناد مهام القسم',true),
  ('task_owner','مسؤول مهمة','Task Owner','تحديث المهام المسندة',true),
  ('finance','المالية','Finance','الميزانيات والمصروفات',true),
  ('safety_officer','مسؤول السلامة','Safety Officer','المخاطر والحوادث والجاهزية',true),
  ('quality_auditor','الجودة / المدقق','Quality / Auditor','قراءة شاملة وسجل التدقيق',true),
  ('viewer','قراءة فقط','Read Only / Viewer','عرض دون تعديل',true)
on conflict (key) do nothing;

-- default permission sets (only for roles that have none yet, so admins' edits are kept)
with sets(role_key, perms) as (values
  ('system_admin', (select array_agg(key) from permissions)),
  ('ops_director', array['audit.view','clients.view','clients.create','clients.edit','sites.manage','projects.view_all','projects.create','projects.edit','projects.approve',
     'programs.manage','courses.manage','tasks.view_all','tasks.create','tasks.edit_all','tasks.assign','tasks.approve','templates.view','templates.manage',
     'reports.view','reports.export','finance.view','finance.approve','safety.view','incidents.view_restricted','readiness.decide','development.view','development.manage','internal.manage']),
  ('project_manager', array['clients.view','clients.create','clients.edit','sites.manage','projects.view_all','projects.create','projects.edit','programs.manage','courses.manage',
     'tasks.view_all','tasks.create','tasks.edit_all','tasks.assign','templates.view','reports.view','reports.export','finance.view','safety.view','readiness.manage','internal.manage']),
  ('department_manager', array['clients.view','tasks.view_department','tasks.create','tasks.edit_department','tasks.assign','templates.view','reports.view','readiness.manage','development.view','internal.manage']),
  ('task_owner', array['templates.view']),
  ('finance', array['clients.view','projects.view_all','tasks.view_department','tasks.edit_department','reports.view','reports.export','finance.view','finance.manage','finance.approve']),
  ('safety_officer', array['clients.view','projects.view_all','tasks.view_all','tasks.edit_department','reports.view','safety.view','safety.manage','incidents.view_restricted','readiness.manage','participants.view_sensitive']),
  ('quality_auditor', array['audit.view','clients.view','projects.view_all','tasks.view_all','templates.view','reports.view','reports.export','finance.view','safety.view','development.view']),
  ('viewer', array['clients.view','projects.view_all','tasks.view_all','templates.view','reports.view'])
)
insert into role_permissions(role_id, permission_key)
select r.id, unnest(s.perms) from sets s join roles r on r.key = s.role_key
where not exists (select 1 from role_permissions rp where rp.role_id = r.id) or s.role_key = 'system_admin'
on conflict do nothing;

insert into departments(code, name_ar, name_en, sort_order) values
  ('PM','إدارة المشاريع','Project Management',1),
  ('PD','تصميم البرامج','Program Design',2),
  ('PART','إدارة المشاركين','Participant Management',3),
  ('INSTR','إدارة المدربين','Instructor Management',4),
  ('LOG','اللوجستيات والنقل','Logistics & Transportation',5),
  ('EQUIP','المعدات والمستودع','Equipment & Warehouse',6),
  ('SITE','إدارة المواقع','Site Operations',7),
  ('SAFE','السلامة وإدارة المخاطر','Safety & Risk Management',8),
  ('FIN','العمليات المالية','Financial Operations',9),
  ('QUAL','الجودة والإغلاق','Quality & Close-Out',10),
  ('OPS','إدارة التشغيل والرقابة','Operations Management & Control',11),
  ('OPEX','التميز وتطوير التشغيل','Operational Excellence & Development',12),
  ('PROC','المشتريات','Procurement',13),
  ('ADMIN','الإدارة والدعم الإداري','Administration',14)
on conflict (code) do nothing;

insert into job_titles(department_id, name_ar, name_en, is_manager)
select d.id, t.name_ar, t.name_en, t.mgr from departments d join (values
  ('PM','مدير المشاريع','Projects Manager',true), ('PM','مدير مشروع','Project Manager',false), ('PM','منسق مشروع','Project Coordinator',false),
  ('PD','مدير تصميم البرامج','Program Design Lead',true), ('PD','مصمم برامج','Program Designer',false),
  ('PART','مدير شؤون المشاركين','Participant Manager',true), ('PART','منسق مشاركين','Participant Coordinator',false),
  ('INSTR','مدير المدربين','Instructor Manager',true), ('INSTR','مدرب رئيسي','Lead Instructor',false), ('INSTR','مدرب','Instructor',false),
  ('LOG','مدير اللوجستيات','Logistics Manager',true), ('LOG','منسق لوجستي','Logistics Coordinator',false),
  ('EQUIP','مدير المستودع','Warehouse Manager',true), ('EQUIP','أمين مستودع','Storekeeper',false),
  ('SITE','مدير المواقع','Site Manager',true), ('SITE','منسق موقع','Site Coordinator',false),
  ('SAFE','مدير السلامة','Safety Manager',true), ('SAFE','مسؤول سلامة','Safety Officer',false),
  ('FIN','مدير مالي','Finance Manager',true), ('FIN','محاسب','Accountant',false),
  ('QUAL','مدير الجودة','Quality Manager',true), ('QUAL','مسؤول جودة','Quality Officer',false),
  ('OPS','مدير العمليات','Operations Director',true), ('OPS','مراقب تشغيل','Operations Controller',false),
  ('OPEX','مدير التميز التشغيلي','Operational Excellence Lead',true), ('OPEX','أخصائي تطوير','Development Specialist',false),
  ('PROC','مدير المشتريات','Procurement Manager',true), ('PROC','أخصائي مشتريات','Procurement Specialist',false),
  ('ADMIN','مدير إداري','Administration Manager',true), ('ADMIN','أخصائي إداري','Administrative Specialist',false)
) as t(code, name_ar, name_en, mgr) on t.code = d.code
on conflict (department_id, name_ar) do nothing;

update departments d set manager_role_id = jt.id from job_titles jt
 where jt.department_id = d.id and jt.is_manager and d.manager_role_id is null;

-- existing system administrators get the System Administrator permission role
update profiles set ops_role_id = (select id from roles where key = 'system_admin')
 where role = 'admin' and ops_role_id is null;

-- Standard templates (section 5.3). Due days are relative to the course start (negative = before) or end.
insert into task_templates(template_set, template_name, applies_to, phase, department_id, job_title_id, default_title, default_priority,
                           relative_due_days, relative_to, is_safety_critical, sort_order, checklist_json)
select 'standard', 'القالب القياسي', t.applies_to, t.phase, d.id,
       (select id from job_titles j where j.department_id = d.id and not j.is_manager order by name_ar limit 1),
       t.title, t.prio, t.due, t.rel, t.safety, t.ord, t.chk::jsonb
from (values
  -- Project Management (project level)
  ('PM','project','initiation','استلام نطاق العمل ومتطلبات العميل','high',-60,'start',false,10,'["محضر الاستلام","نطاق العمل الموقّع"]'),
  ('PM','project','initiation','توثيق المخرجات ومعايير القبول','high',-55,'start',false,20,'[]'),
  ('PM','project','planning','إعداد الجدول الزمني','high',-50,'start',false,30,'[]'),
  ('PM','project','planning','تحديد الكورسات والدفعات','high',-50,'start',false,40,'[]'),
  ('PM','project','planning','تحديد أصحاب المصلحة','medium',-50,'start',false,50,'[]'),
  ('PM','project','execution','إدارة التغييرات','medium',null,'start',false,60,'[]'),
  ('PM','project','execution','متابعة المخاطر والعوائق','high',null,'start',false,70,'[]'),
  ('PM','project','closeout','إغلاق المشروع','high',30,'end',false,80,'["تسليم التقرير النهائي","الإغلاق المالي","الدروس المستفادة"]'),
  -- Program Design
  ('PD','course','design','تحديد الأهداف ومخرجات التعلم','high',-40,'start',false,100,'[]'),
  ('PD','course','design','تصميم رحلة البرنامج','high',-35,'start',false,110,'[]'),
  ('PD','course','design','تحديد الأنشطة وتسلسلها','high',-30,'start',false,120,'[]'),
  ('PD','course','design','إعداد المواد والأدلة','medium',-21,'start',false,130,'[]'),
  ('PD','course','design','مراجعة ملاءمة الأنشطة للفئة المستهدفة','high',-21,'start',false,140,'[]'),
  ('PD','course','design','اعتماد النسخة النهائية','high',-14,'start',false,150,'[]'),
  -- Participants
  ('PART','course','preparation','تحديد العدد المستهدف','medium',-30,'start',false,200,'[]'),
  ('PART','course','preparation','إعداد التسجيل','medium',-28,'start',false,210,'[]'),
  ('PART','course','preparation','مراجعة البيانات الأساسية','medium',-14,'start',false,220,'[]'),
  ('PART','course','preparation','تأكيد المشاركين','high',-7,'start',false,230,'[]'),
  ('PART','course','preparation','إرسال تعليمات الانضمام','high',-5,'start',false,240,'[]'),
  ('PART','course','preparation','توزيع المجموعات','medium',-3,'start',false,250,'[]'),
  ('PART','course','delivery','تسجيل الحضور','high',0,'start',false,260,'[]'),
  ('PART','course','delivery','التقييم القبلي والبعدي','medium',0,'end',false,270,'["التقييم القبلي","التقييم البعدي"]'),
  ('PART','course','closeout','جمع التغذية الراجعة','medium',3,'end',false,280,'[]'),
  -- Instructors
  ('INSTR','course','preparation','تحديد الاحتياج من المدربين','high',-30,'start',false,300,'[]'),
  ('INSTR','course','preparation','مراجعة المؤهلات والكفاءات','high',-21,'start',true,310,'[]'),
  ('INSTR','course','preparation','التحقق من توفر المدربين','high',-21,'start',false,320,'[]'),
  ('INSTR','course','preparation','توزيع المدربين والأدوار','high',-14,'start',false,330,'[]'),
  ('INSTR','course','preparation','الإحاطة قبل الكورس','high',-2,'start',true,340,'[]'),
  ('INSTR','course','delivery','متابعة أداء المدربين','medium',0,'end',false,350,'[]'),
  ('INSTR','course','closeout','تقييم المدربين بعد التنفيذ','medium',5,'end',false,360,'[]'),
  -- Logistics
  ('LOG','course','preparation','تحديد النقل والمركبات','high',-21,'start',false,400,'[]'),
  ('LOG','course','preparation','السكن والإعاشة والمياه','high',-21,'start',false,410,'["السكن","الإعاشة","المياه"]'),
  ('LOG','course','preparation','حجز الخدمات والموردين','high',-14,'start',false,420,'[]'),
  ('LOG','course','preparation','خطة الحركة والوصول','high',-10,'start',false,430,'[]'),
  ('LOG','course','preparation','تأكيد الحجوزات','high',-5,'start',false,440,'[]'),
  ('LOG','course','preparation','التحقق من جاهزية الخدمات','high',-1,'start',false,450,'[]'),
  ('LOG','course','closeout','إغلاق المتطلبات اللوجستية بعد التنفيذ','medium',3,'end',false,460,'[]'),
  -- Equipment
  ('EQUIP','course','preparation','قائمة المعدات','high',-14,'start',false,500,'[]'),
  ('EQUIP','course','preparation','التحقق من الكميات','high',-10,'start',false,510,'[]'),
  ('EQUIP','course','preparation','الفحص والصيانة','high',-7,'start',true,520,'[]'),
  ('EQUIP','course','preparation','تخصيص المعدات للكورس','high',-5,'start',false,530,'[]'),
  ('EQUIP','course','preparation','صرف المعدات (Check-out)','high',-1,'start',false,540,'[]'),
  ('EQUIP','course','preparation','التحميل والتسليم','high',0,'start',false,550,'[]'),
  ('EQUIP','course','delivery','متابعة المعدات ميدانيًا','medium',0,'end',false,560,'[]'),
  ('EQUIP','course','closeout','استلام المعدات (Check-in)','high',1,'end',false,570,'[]'),
  ('EQUIP','course','closeout','تسجيل الفقد أو التلف','high',2,'end',false,580,'[]'),
  -- Site
  ('SITE','course','preparation','اختيار الموقع','high',-45,'start',false,600,'[]'),
  ('SITE','course','preparation','التحقق من السعة والملاءمة','high',-30,'start',false,610,'[]'),
  ('SITE','course','preparation','التصاريح والموافقات','critical',-21,'start',true,620,'[]'),
  ('SITE','course','preparation','فحص الوصول والخدمات','high',-14,'start',false,630,'[]'),
  ('SITE','course','preparation','تجهيز الموقع','high',-2,'start',false,640,'[]'),
  ('SITE','course','preparation','التحقق من الموقع قبل التنفيذ','high',-1,'start',true,650,'[]'),
  ('SITE','course','closeout','إغلاق الموقع وإعادته لحالته','medium',1,'end',false,660,'[]'),
  -- Safety
  ('SAFE','course','preparation','تقييم مخاطر الموقع','critical',-21,'start',true,700,'[]'),
  ('SAFE','course','preparation','تقييم مخاطر الأنشطة','critical',-21,'start',true,710,'[]'),
  ('SAFE','course','preparation','مراجعة الطقس والظروف','critical',-1,'start',true,720,'[]'),
  ('SAFE','course','preparation','خطة الطوارئ والإخلاء','critical',-10,'start',true,730,'[]'),
  ('SAFE','course','preparation','الجاهزية الطبية','critical',-5,'start',true,740,'["حقيبة الإسعافات","المسعف المعتمد","أقرب مستشفى"]'),
  ('SAFE','course','preparation','نقاط الاتصال','critical',-5,'start',true,750,'[]'),
  ('SAFE','course','delivery','الإحاطة بالسلامة','critical',0,'start',true,760,'[]'),
  ('SAFE','course','delivery','متابعة الحوادث والحالات القريبة من الحوادث','high',0,'end',false,770,'[]'),
  ('SAFE','course','closeout','إغلاق إجراءات التصحيح','high',14,'end',false,780,'[]'),
  -- Finance
  ('FIN','course','preparation','إعداد الميزانية','high',-30,'start',false,800,'[]'),
  ('FIN','course','preparation','مراجعة واعتماد الميزانية','high',-25,'start',false,810,'[]'),
  ('FIN','course','preparation','تقدير التكاليف','medium',-25,'start',false,820,'[]'),
  ('FIN','course','preparation','طلبات الشراء','medium',-14,'start',false,830,'[]'),
  ('FIN','course','preparation','تسجيل الالتزامات','medium',-7,'start',false,840,'[]'),
  ('FIN','course','closeout','تسجيل المصروفات','medium',7,'end',false,850,'[]'),
  ('FIN','course','closeout','مطابقة الفعلي بالميزانية','medium',14,'end',false,860,'[]'),
  ('FIN','course','closeout','الإغلاق المالي للكورس','high',21,'end',false,870,'[]'),
  -- Quality & Close-out
  ('QUAL','course','closeout','تقييم المشاركين','medium',3,'end',false,900,'[]'),
  ('QUAL','course','closeout','تقييم المدربين','medium',5,'end',false,910,'[]'),
  ('QUAL','course','closeout','قياس تحقق مخرجات التعلم','medium',7,'end',false,920,'[]'),
  ('QUAL','course','closeout','جمع ملاحظات العميل','medium',7,'end',false,930,'[]'),
  ('QUAL','course','closeout','تقرير الكورس','high',10,'end',false,940,'[]'),
  ('QUAL','course','closeout','تقرير الحوادث والإجراءات','high',10,'end',false,950,'[]'),
  ('QUAL','course','closeout','إغلاق المعدات','medium',7,'end',false,960,'[]'),
  ('QUAL','course','closeout','إغلاق المصروفات','medium',21,'end',false,970,'[]'),
  ('QUAL','course','closeout','الدروس المستفادة','medium',14,'end',false,980,'[]'),
  ('QUAL','course','closeout','اعتماد الإغلاق','high',21,'end',false,990,'[]')
) as t(dept, applies_to, phase, title, prio, due, rel, safety, ord, chk)
join departments d on d.code = t.dept
on conflict (template_set, applies_to, default_title) do nothing;

-- =====================================================================
-- Lifecycle gates (enforced in the database, not only in the UI)
-- =====================================================================
create or replace function public.guard_course_lifecycle() returns trigger
language plpgsql security definer set search_path = public as $$
declare open_n int;
begin
  if new.lifecycle_status is not distinct from old.lifecycle_status then return new; end if;
  if new.lifecycle_status = 'go' and new.go_no_go_decision <> 'go' then
    raise exception 'لا ينتقل الكورس إلى GO إلا بقرار GO مسجل';
  end if;
  if new.lifecycle_status = 'no_go' and new.go_no_go_decision <> 'no_go' then
    raise exception 'حالة NO-GO تتطلب قرارًا مسجلًا';
  end if;
  if new.lifecycle_status = 'in_progress' and old.lifecycle_status <> 'go' then
    raise exception 'لا يبدأ التنفيذ إلا بعد قرار GO';
  end if;
  if new.lifecycle_status = 'completed' and old.lifecycle_status <> 'in_progress' then
    raise exception 'لا يكتمل الكورس قبل تنفيذه';
  end if;
  if new.lifecycle_status = 'closed' then
    if old.lifecycle_status not in ('completed','cancelled') then raise exception 'أغلق الكورس بعد اكتماله'; end if;
    select count(*) into open_n from tasks where course_id = new.id and deleted_at is null and status not in ('completed','cancelled');
    if open_n > 0 then raise exception 'لا يمكن إغلاق الكورس: % مهمة مفتوحة', open_n; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_course_lifecycle on courses;
create trigger guard_course_lifecycle before update of lifecycle_status on courses for each row execute function guard_course_lifecycle();

create or replace function public.guard_project_close() returns trigger
language plpgsql security definer set search_path = public as $$
declare n_courses int; n_tasks int; n_deliv int;
begin
  if new.status = 'completed' and old.status <> 'completed' then
    if not has_perm('projects.approve') and auth.uid() is not null then raise exception 'إغلاق المشروع يتطلب صلاحية الاعتماد'; end if;
    select count(*) into n_courses from courses where project_id = new.id and deleted_at is null and lifecycle_status not in ('closed','cancelled');
    select count(*) into n_tasks from tasks where project_id = new.id and deleted_at is null and status not in ('completed','cancelled');
    select count(*) into n_deliv from project_deliverables where project_id = new.id and status not in ('approved','cancelled');
    if n_courses + n_tasks + n_deliv > 0 then
      raise exception 'متطلبات الإغلاق غير مكتملة: % كورس غير مغلق، % مهمة مفتوحة، % مخرج غير معتمد', n_courses, n_tasks, n_deliv;
    end if;
    new.closed_at := now();
  elsif new.status <> 'completed' then
    new.closed_at := null;
  end if;
  return new;
end $$;
drop trigger if exists guard_project_close on projects;
create trigger guard_project_close before update of status on projects for each row execute function guard_project_close();

-- Deliverable approval needs projects.approve, and nobody approves a deliverable they submitted themselves.
alter table project_deliverables add column if not exists submitted_by uuid references profiles(id);
create or replace function public.guard_deliverable() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status is distinct from 'submitted') then
    new.submitted_at := now(); new.submitted_by := auth.uid();
  end if;
  if new.status in ('approved','rejected') and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    if auth.uid() is not null and not has_perm('projects.approve') then raise exception 'اعتماد المخرجات يتطلب صلاحية الاعتماد'; end if;
    if auth.uid() is not null and new.submitted_by = auth.uid() then raise exception 'لا يمكن اعتماد مخرج قدّمته بنفسك'; end if;
    if new.status = 'approved' then new.approved_at := now(); new.approved_by := auth.uid(); end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_deliverable on project_deliverables;
create trigger guard_deliverable before insert or update on project_deliverables for each row execute function guard_deliverable();

-- Dashboard aggregate: task counts per department (RLS of tasks applies through security_invoker).
create or replace view task_dept_stats with (security_invoker = true) as
select department_id,
  count(*) filter (where status not in ('completed','cancelled')) as open_count,
  count(*) filter (where status not in ('completed','cancelled') and due_date < (now() at time zone 'Asia/Riyadh')::date) as overdue_count,
  count(*) filter (where status = 'blocked') as blocked_count,
  count(*) filter (where status = 'completed') as completed_count
from tasks where deleted_at is null
group by department_id;
grant select on task_dept_stats to authenticated;

-- Only finance.manage holders set or change a project's budget.
create or replace function public.guard_project_budget() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not has_perm('finance.manage')
     and new.budget_amount is distinct from (case when tg_op = 'UPDATE' then old.budget_amount end) then
    raise exception 'تحديد الميزانية يتطلب صلاحية إدارة المالية';
  end if;
  return new;
end $$;
drop trigger if exists guard_project_budget on projects;
create trigger guard_project_budget before insert or update of budget_amount on projects for each row execute function guard_project_budget();
