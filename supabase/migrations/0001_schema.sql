-- =====================================================================
-- Outward Bound KSA — equipment & evaluation platform
-- Run this whole file once in Supabase → SQL Editor.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Enums ----------
do $$ begin
  create type user_role as enum ('admin','warehouse','trainer','bus_supervisor');
exception when duplicate_object then null; end $$;
do $$ begin
  create type item_category as enum ('individual','group','consumable');
exception when duplicate_object then null; end $$;
do $$ begin
  create type qty_rule as enum ('per_participant','per_team','per_x_participants','fixed');
exception when duplicate_object then null; end $$;
do $$ begin
  create type order_status as enum ('issued','received','returned','verified');
exception when duplicate_object then null; end $$;

-- ---------- Profiles ----------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text,
  phone text,
  role user_role not null default 'trainer',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Role helpers (security definer so they can be used inside RLS policies)
create or replace function public.my_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from profiles where id = auth.uid() and active), false)
$$;

create or replace function public.has_role(r user_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = any(r) from profiles where id = auth.uid() and active), false)
$$;

-- ---------- Catalogue ----------
create table if not exists items (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_en text,
  category item_category not null,
  rule_type qty_rule not null default 'per_team',
  rule_value numeric not null default 1,
  total_stock integer not null default 0,
  low_stock_threshold integer not null default 5,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists activities (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  description text,
  icon text default 'mountain',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- Courses ----------
create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  group_number text,
  start_date date not null,
  days integer not null check (days in (3,4,7)),
  trainer_id uuid references profiles(id),
  bus_supervisor_id uuid references profiles(id),
  teams_count integer not null default 1 check (teams_count between 1 and 20),
  status text not null default 'active' check (status in ('active','completed','archived')),
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists participants (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  team integer not null default 1,
  report_token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
create index if not exists participants_course_idx on participants(course_id);

-- Planned activities per day (pre-checked in the daily evaluation)
create table if not exists course_day_activities (
  course_id uuid not null references courses(id) on delete cascade,
  day integer not null,
  activity_id uuid not null references activities(id) on delete cascade,
  primary key (course_id, day, activity_id)
);

create or replace function public.is_course_staff(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from courses where id = c and (trainer_id = auth.uid() or bus_supervisor_id = auth.uid()))
$$;
create or replace function public.is_course_trainer(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from courses where id = c and trainer_id = auth.uid())
$$;

-- ---------- Equipment orders ----------
create table if not exists equipment_orders (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null unique references courses(id) on delete cascade,
  status order_status not null default 'issued',
  issued_by uuid references profiles(id),
  issued_at timestamptz,
  issue_signature text,
  received_by uuid references profiles(id),
  received_at timestamptz,
  receive_signature text,
  returned_by uuid references profiles(id),
  returned_at timestamptz,
  return_signature text,
  verified_by uuid references profiles(id),
  verified_at timestamptz,
  notes text,
  stock_applied boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references equipment_orders(id) on delete cascade,
  item_id uuid not null references items(id),
  qty_issued integer not null default 0,
  qty_received integer,
  receive_note text,
  qty_returned integer,
  qty_lost integer not null default 0,
  qty_damaged integer not null default 0,
  return_note text,
  photo_url text,
  qty_verified integer,
  verify_note text,
  unique (order_id, item_id)
);
create index if not exists order_lines_order_idx on order_lines(order_id);

-- ---------- Evaluations ----------
create table if not exists first_impressions (
  participant_id uuid primary key references participants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  note text,
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

create table if not exists daily_evaluations (
  participant_id uuid not null references participants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  day integer not null,
  teamwork integer not null default 3 check (teamwork between 1 and 5),
  leadership integer not null default 3 check (leadership between 1 and 5),
  communication integer not null default 3 check (communication between 1 and 5),
  responsibility integer not null default 3 check (responsibility between 1 and 5),
  resilience integer not null default 3 check (resilience between 1 and 5),
  note text,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (participant_id, day)
);
create index if not exists daily_eval_course_idx on daily_evaluations(course_id);

create table if not exists team_days (
  course_id uuid not null references courses(id) on delete cascade,
  team integer not null,
  day integer not null,
  activity_ids uuid[] not null default '{}',
  completed boolean not null default false,
  completed_at timestamptz,
  completed_by uuid,
  primary key (course_id, team, day)
);

create table if not exists reports (
  participant_id uuid primary key references participants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  strengths text,
  improvements text,
  advice text,
  trainer_message text,
  status text not null default 'draft' check (status in ('draft','approved')),
  ai_generated_at timestamptz,
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  sent_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------- Audit log ----------
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  entity text not null,
  entity_id text,
  action text not null,
  user_id uuid default auth.uid(),
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_entity_idx on audit_log(entity, entity_id);

-- Generic audit trigger: every insert/update/delete on tracked tables is logged
-- with the acting user and timestamp (works for offline-synced writes too).
create or replace function public.audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb;
  eid text;
begin
  if tg_op = 'DELETE' then rec := to_jsonb(old); else rec := to_jsonb(new); end if;
  eid := coalesce(rec->>'id', rec->>'participant_id', rec->>'order_id');
  insert into audit_log(entity, entity_id, action, user_id, details)
  values (tg_table_name, eid, lower(tg_op) ||
          case when tg_op = 'UPDATE' and (to_jsonb(old)->>'status') is distinct from (rec->>'status')
               then ':' || (rec->>'status') else '' end,
          auth.uid(),
          case when tg_op = 'UPDATE' then jsonb_build_object('new', rec - array['issue_signature','receive_signature','return_signature']::text[])
               else rec - array['issue_signature','receive_signature','return_signature']::text[] end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['equipment_orders','order_lines','courses','participants','items','reports','team_days'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_trigger()', t);
  end loop;
end $$;

-- When an order is verified: lost + damaged items and used consumables leave the stock.
create or replace function public.apply_verified_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'verified' and not new.stock_applied then
    update items i set total_stock = greatest(0, i.total_stock - s.qty)
    from (
      select l.item_id,
        case when it.category = 'consumable' then coalesce(l.qty_received, l.qty_issued)
             else coalesce(l.qty_lost,0) + coalesce(l.qty_damaged,0) end as qty
      from order_lines l join items it on it.id = l.item_id
      where l.order_id = new.id
    ) s
    where i.id = s.item_id;
    new.stock_applied := true;
  end if;
  return new;
end $$;
drop trigger if exists verify_stock on equipment_orders;
create trigger verify_stock before update on equipment_orders
for each row execute function apply_verified_stock();

-- Guard the order workflow: only forward steps, and only the warehouse/admin may verify
-- or change issued/verified quantities. (auth.uid() is null for the service role/seed.)
create or replace function public.guard_order_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_admin() then return new; end if;
  if new.status is distinct from old.status and not (
       (old.status = 'issued'   and new.status = 'received')
    or (old.status = 'received' and new.status = 'returned')
    or (old.status = 'returned' and new.status = 'verified' and has_role(array['warehouse']::user_role[]))
  ) then
    raise exception 'انتقال غير مسموح: % → %', old.status, new.status using errcode = '42501';
  end if;
  if old.status = 'verified' and not has_role(array['warehouse']::user_role[]) then
    raise exception 'الطلب مغلق' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_order on equipment_orders;
create trigger guard_order before update on equipment_orders
for each row execute function guard_order_update();

create or replace function public.guard_line_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or has_role(array['admin','warehouse']::user_role[]) then return new; end if;
  if new.qty_issued is distinct from old.qty_issued or new.qty_verified is distinct from old.qty_verified
     or new.item_id is distinct from old.item_id or new.order_id is distinct from old.order_id then
    raise exception 'لا يمكن تعديل كميات الصرف أو المطابقة' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_line on order_lines;
create trigger guard_line before update on order_lines
for each row execute function guard_line_update();

-- Stock view: total, out in camps, available
create or replace view stock_overview with (security_invoker = true) as
select i.*,
  coalesce((
    select sum(coalesce(l.qty_received, l.qty_issued))
    from order_lines l join equipment_orders o on o.id = l.order_id
    where l.item_id = i.id and o.status <> 'verified'
  ), 0)::int as out_qty
from items i;

-- ---------- Public report (participants have no login) ----------
create or replace function public.get_public_report(token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p participants;
  r reports;
  c courses;
  result jsonb;
begin
  select * into p from participants where report_token = token;
  if not found then return null; end if;
  select * into r from reports where participant_id = p.id and status = 'approved';
  if not found then return null; end if;
  select * into c from courses where id = p.course_id;
  select jsonb_build_object(
    'participant', jsonb_build_object('name', p.full_name, 'team', p.team),
    'course', jsonb_build_object('name', c.name, 'group_number', c.group_number, 'start_date', c.start_date, 'days', c.days),
    'trainer', (select full_name from profiles where id = c.trainer_id),
    'report', jsonb_build_object('strengths', r.strengths, 'improvements', r.improvements, 'advice', r.advice,
                                 'trainer_message', r.trainer_message, 'approved_at', r.approved_at),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'avg', round((d.teamwork + d.leadership + d.communication + d.responsibility + d.resilience)::numeric / 5, 2),
        'teamwork', d.teamwork, 'leadership', d.leadership, 'communication', d.communication,
        'responsibility', d.responsibility, 'resilience', d.resilience,
        'activities', coalesce((
          select jsonb_agg(a.name_ar order by a.sort_order)
          from team_days td join activities a on a.id = any(td.activity_ids)
          where td.course_id = c.id and td.team = p.team and td.day = d.day), '[]'::jsonb)
      ) order by d.day)
      from daily_evaluations d where d.participant_id = p.id), '[]'::jsonb)
  ) into result;
  return result;
end $$;
grant execute on function public.get_public_report(uuid) to anon, authenticated;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table profiles enable row level security;
alter table items enable row level security;
alter table activities enable row level security;
alter table courses enable row level security;
alter table participants enable row level security;
alter table course_day_activities enable row level security;
alter table equipment_orders enable row level security;
alter table order_lines enable row level security;
alter table first_impressions enable row level security;
alter table daily_evaluations enable row level security;
alter table team_days enable row level security;
alter table reports enable row level security;
alter table audit_log enable row level security;

-- Drop & recreate this file's policies so it can be re-run safely (other migrations keep theirs)
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
    and tablename in ('profiles','items','activities','courses','participants','course_day_activities','equipment_orders',
                      'order_lines','first_impressions','daily_evaluations','team_days','reports','audit_log') loop
    execute format('drop policy if exists %I on %I', r.policyname, r.tablename);
  end loop;
end $$;

-- profiles
create policy profiles_read on profiles for select to authenticated using (true);
create policy profiles_admin on profiles for all to authenticated using (is_admin()) with check (is_admin());

-- items: everyone reads, admin + warehouse manage
create policy items_read on items for select to authenticated using (true);
create policy items_write on items for all to authenticated
  using (has_role(array['admin','warehouse']::user_role[])) with check (has_role(array['admin','warehouse']::user_role[]));

-- activities
create policy activities_read on activities for select to authenticated using (true);
create policy activities_write on activities for all to authenticated using (is_admin()) with check (is_admin());

-- courses, participants, plan: staff read, admin writes
create policy courses_read on courses for select to authenticated using (true);
create policy courses_write on courses for all to authenticated using (is_admin()) with check (is_admin());
create policy participants_read on participants for select to authenticated using (true);
create policy participants_write on participants for all to authenticated using (is_admin()) with check (is_admin());
create policy cda_read on course_day_activities for select to authenticated using (true);
create policy cda_write on course_day_activities for all to authenticated using (is_admin()) with check (is_admin());

-- equipment orders: warehouse/admin full, trainer of the course can update (receive/return)
create policy orders_read on equipment_orders for select to authenticated using (true);
create policy orders_insert on equipment_orders for insert to authenticated
  with check (has_role(array['admin','warehouse']::user_role[]));
create policy orders_update on equipment_orders for update to authenticated
  using (has_role(array['admin','warehouse']::user_role[]) or is_course_trainer(course_id))
  with check (has_role(array['admin','warehouse']::user_role[]) or is_course_trainer(course_id));
create policy orders_delete on equipment_orders for delete to authenticated using (is_admin());

create policy lines_read on order_lines for select to authenticated using (true);
create policy lines_write on order_lines for all to authenticated
  using (has_role(array['admin','warehouse']::user_role[])
         or exists(select 1 from equipment_orders o where o.id = order_id and is_course_trainer(o.course_id)))
  with check (has_role(array['admin','warehouse']::user_role[])
         or exists(select 1 from equipment_orders o where o.id = order_id and is_course_trainer(o.course_id)));

-- first impressions: bus supervisor / trainer of the course, admin
create policy fi_read on first_impressions for select to authenticated using (is_admin() or is_course_staff(course_id));
create policy fi_write on first_impressions for all to authenticated
  using (is_admin() or is_course_staff(course_id)) with check (is_admin() or is_course_staff(course_id));

-- daily evaluations, team days, reports: trainer of the course, admin
create policy de_read on daily_evaluations for select to authenticated using (is_admin() or is_course_staff(course_id));
create policy de_write on daily_evaluations for all to authenticated
  using (is_admin() or is_course_trainer(course_id)) with check (is_admin() or is_course_trainer(course_id));
create policy td_read on team_days for select to authenticated using (true);
create policy td_write on team_days for all to authenticated
  using (is_admin() or is_course_trainer(course_id)) with check (is_admin() or is_course_trainer(course_id));
create policy rep_read on reports for select to authenticated using (is_admin() or is_course_staff(course_id));
create policy rep_write on reports for all to authenticated
  using (is_admin() or is_course_trainer(course_id)) with check (is_admin() or is_course_trainer(course_id));

-- audit log: readable by admin + warehouse; written only by triggers
create policy audit_read on audit_log for select to authenticated using (has_role(array['admin','warehouse']::user_role[]));

-- ---------- Storage bucket for damage/loss photos ----------
insert into storage.buckets (id, name, public) values ('equipment-photos','equipment-photos', true)
on conflict (id) do nothing;
drop policy if exists "photos upload" on storage.objects;
create policy "photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'equipment-photos');
drop policy if exists "photos read" on storage.objects;
create policy "photos read" on storage.objects for select using (bucket_id = 'equipment-photos');
