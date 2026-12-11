-- =====================================================================
-- Participant Journey (رحلة المشارك)
-- Run after 0001 and 0002. Safe to re-run.
-- Messages, calls, tasks and notifications are written by the server (service role);
-- staff read them through RLS.
-- =====================================================================

-- ---------- Course logistics for the journey ----------
alter table courses add column if not exists bus_time time;
alter table courses add column if not exists meeting_point text;
alter table courses add column if not exists meeting_map_url text;
alter table courses add column if not exists emergency_contact text;
alter table courses add column if not exists packing_list text;
alter table courses add column if not exists camp_rules text;
alter table courses add column if not exists family_updates boolean not null default false;
alter table courses add column if not exists journey_enabled boolean not null default true;
alter table courses add column if not exists coordinator_id uuid references profiles(id);

-- ---------- Participant journey state + consent ----------
alter table participants add column if not exists guardian_name text;
alter table participants add column if not exists guardian_phone text;
alter table participants add column if not exists consent_whatsapp boolean not null default false;
alter table participants add column if not exists consent_calls boolean not null default false;
alter table participants add column if not exists consent_family boolean not null default false;
alter table participants add column if not exists opted_out boolean not null default false;
alter table participants add column if not exists opted_out_at timestamptz;
alter table participants add column if not exists rsvp text not null default 'pending';
alter table participants add column if not exists rsvp_at timestamptz;
alter table participants add column if not exists decline_reason text;
alter table participants add column if not exists final_confirmed_at timestamptz;
alter table participants add column if not exists needs_human boolean not null default false;
alter table participants add column if not exists contacted_manually_at timestamptz;
alter table participants add column if not exists feedback_token uuid not null default gen_random_uuid();
do $$ begin
  alter table participants add constraint participants_rsvp_chk check (rsvp in ('pending','confirmed','declined','no_response'));
exception when duplicate_object then null; end $$;
create unique index if not exists participants_feedback_token_idx on participants(feedback_token);

-- ---------- Bus attendance (marked by the bus supervisor, works offline) ----------
create table if not exists bus_attendance (
  participant_id uuid primary key references participants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  status text not null check (status in ('present','absent')),
  marked_by uuid default auth.uid(),
  marked_at timestamptz not null default now()
);
create index if not exists bus_attendance_course_idx on bus_attendance(course_id);

-- ---------- Communication log: WhatsApp, calls, email, staff notes ----------
create table if not exists journey_messages (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  participant_id uuid references participants(id) on delete cascade,
  direction text not null check (direction in ('out','in','internal')),
  channel text not null check (channel in ('whatsapp','call','email','note','system')),
  kind text not null,
  recipient text,
  body text,
  buttons jsonb,
  payload jsonb,
  status text not null default 'queued',
  provider_id text,
  error text,
  dedupe_key text unique,
  ai jsonb,
  sent_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists jm_participant_idx on journey_messages(participant_id, created_at);
create index if not exists jm_course_idx on journey_messages(course_id, created_at);
create index if not exists jm_provider_idx on journey_messages(provider_id);

create table if not exists journey_calls (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  participant_id uuid not null references participants(id) on delete cascade,
  reason text not null default 'no_response',
  ask_key text,
  attempt integer not null default 1,
  status text not null default 'scheduled'
    check (status in ('scheduled','in_progress','completed','no_answer','failed','cancelled')),
  outcome text,
  summary text,
  transcript text,
  simulated boolean not null default true,
  provider text,
  provider_call_id text,
  scheduled_for timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists jc_participant_idx on journey_calls(participant_id);
create unique index if not exists jc_one_active_idx on journey_calls(participant_id) where status in ('scheduled','in_progress');

create table if not exists staff_tasks (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete cascade,
  participant_id uuid references participants(id) on delete cascade,
  kind text not null default 'manual',
  title text not null,
  details text,
  assignee_id uuid references profiles(id),
  due_at timestamptz,
  status text not null default 'open' check (status in ('open','in_progress','done')),
  dedupe_key text unique,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references profiles(id)
);
create index if not exists tasks_status_idx on staff_tasks(status, due_at);

-- ---------- Staff notifications ----------
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  dedupe_key text,
  read_at timestamptz,
  push_status text,
  email_status text,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists notif_user_idx on notifications(user_id, created_at desc);

create table if not exists notification_prefs (
  user_id uuid primary key references profiles(id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  email text,
  updated_at timestamptz not null default now()
);

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- ---------- Settings (one row) ----------
create table if not exists journey_settings (
  id integer primary key default 1 check (id = 1),
  simulation_mode boolean not null default true,
  voice_calls_enabled boolean not null default false,
  email_enabled boolean not null default false,
  whatsapp_number text,
  reminder1_days integer not null default 3,
  reminder2_days integer not null default 1,
  send_hour integer not null default 10,
  fallback_hours integer not null default 48,
  max_call_attempts integer not null default 2,
  call_retry_hours integer not null default 3,
  quiet_start integer not null default 22,
  quiet_end integer not null default 8,
  family_update_hour integer not null default 18,
  feedback_days_after integer not null default 2,
  daily_summary_hour integer not null default 8,
  templates jsonb not null default '{}'::jsonb,
  wa_templates jsonb not null default '{}'::jsonb,
  sim_clock_offset_minutes integer not null default 0,
  last_daily_summary date,
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id)
);
insert into journey_settings (id) values (1) on conflict (id) do nothing;

-- ---------- Per-course FAQ for the WhatsApp assistant (course_id null = all courses) ----------
create table if not exists course_faqs (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete cascade,
  category text not null default 'other',
  question text not null,
  answer text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- Post-camp feedback ----------
create table if not exists feedback_responses (
  participant_id uuid primary key references participants(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  q1 integer not null check (q1 between 1 and 5),
  q2 integer not null check (q2 between 1 and 5),
  q3 integer not null check (q3 between 1 and 5),
  q4 integer not null check (q4 between 1 and 5),
  q5 integer not null check (q5 between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

-- ---------- Role helper ----------
create or replace function public.is_journey_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin','coordinator') from profiles where id = auth.uid() and active), false)
$$;

-- ---------- Audit: every message, call, task and attendance mark ----------
do $$
declare t text;
begin
  foreach t in array array['journey_messages','journey_calls','staff_tasks','bus_attendance','feedback_responses','journey_settings','course_faqs'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_trigger()', t);
  end loop;
end $$;

-- ---------- Public feedback form (participants have no login) ----------
create or replace function public.get_feedback_form(token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p participants; c courses;
begin
  select * into p from participants where feedback_token = token;
  if not found then return null; end if;
  select * into c from courses where id = p.course_id;
  return jsonb_build_object(
    'name', p.full_name, 'course', c.name, 'start_date', c.start_date, 'days', c.days,
    'submitted', exists(select 1 from feedback_responses where participant_id = p.id));
end $$;

create or replace function public.submit_feedback(token uuid, a1 int, a2 int, a3 int, a4 int, a5 int, note text)
returns boolean
language plpgsql security definer set search_path = public as $$
declare p participants;
begin
  select * into p from participants where feedback_token = token;
  if not found then return false; end if;
  if least(a1,a2,a3,a4,a5) < 1 or greatest(a1,a2,a3,a4,a5) > 5 then return false; end if;
  insert into feedback_responses(participant_id, course_id, q1, q2, q3, q4, q5, comment)
  values (p.id, p.course_id, a1, a2, a3, a4, a5, nullif(left(coalesce(note,''), 2000), ''))
  on conflict (participant_id) do nothing;
  return found;
end $$;
grant execute on function public.get_feedback_form(uuid) to anon, authenticated;
grant execute on function public.submit_feedback(uuid, int, int, int, int, int, text) to anon, authenticated;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table bus_attendance enable row level security;
alter table journey_messages enable row level security;
alter table journey_calls enable row level security;
alter table staff_tasks enable row level security;
alter table notifications enable row level security;
alter table notification_prefs enable row level security;
alter table push_subscriptions enable row level security;
alter table journey_settings enable row level security;
alter table course_faqs enable row level security;
alter table feedback_responses enable row level security;

do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
    and (tablename in ('bus_attendance','journey_messages','journey_calls','staff_tasks','notifications','notification_prefs',
                       'push_subscriptions','journey_settings','course_faqs','feedback_responses')
         or policyname like 'journey_%') loop
    execute format('drop policy if exists %I on %I', r.policyname, r.tablename);
  end loop;
end $$;

-- Coordinators manage the journey side of courses and participants (consent, RSVP, logistics).
create policy journey_courses_update on courses for update to authenticated
  using (is_journey_staff()) with check (is_journey_staff());
create policy journey_participants_update on participants for update to authenticated
  using (is_journey_staff()) with check (is_journey_staff());

-- Bus attendance: bus supervisor / trainer of the course, admin, coordinator
create policy ba_read on bus_attendance for select to authenticated using (is_journey_staff() or is_course_staff(course_id));
create policy ba_write on bus_attendance for all to authenticated
  using (is_journey_staff() or is_course_staff(course_id)) with check (is_journey_staff() or is_course_staff(course_id));

create policy jm_read on journey_messages for select to authenticated using (is_journey_staff());
create policy jc_read on journey_calls for select to authenticated using (is_journey_staff());

create policy tasks_read on staff_tasks for select to authenticated using (is_journey_staff() or assignee_id = auth.uid());
create policy tasks_write on staff_tasks for all to authenticated
  using (is_journey_staff() or assignee_id = auth.uid()) with check (is_journey_staff() or assignee_id = auth.uid());

create policy notif_own on notifications for select to authenticated using (user_id = auth.uid());
create policy notif_mark on notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy prefs_own on notification_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_own on push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy js_read on journey_settings for select to authenticated using (is_journey_staff());
create policy js_write on journey_settings for update to authenticated using (is_admin()) with check (is_admin());

create policy faq_read on course_faqs for select to authenticated using (is_journey_staff());
create policy faq_write on course_faqs for all to authenticated using (is_admin()) with check (is_admin());

create policy fb_read on feedback_responses for select to authenticated using (is_journey_staff());
