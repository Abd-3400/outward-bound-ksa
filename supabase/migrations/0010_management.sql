-- =====================================================================
-- 0010 — Management layer
--   * projects.contract_value (revenue), masked like the budget
--   * executive_summary(): the general manager's dashboard
--   * approval_delegations: a backup approver while someone is away
--   * my_permissions(): effective permissions (role + active delegations) for the UI
--   * client_errors: errors seen in users' browsers, for the admin
-- Safe to re-run.
-- =====================================================================

-- ------------------------------------------------------------------ contract value
alter table projects add column if not exists contract_value numeric(14,2);
alter table projects drop constraint if exists projects_contract_value_chk;
alter table projects add constraint projects_contract_value_chk check (contract_value is null or contract_value >= 0);
comment on column projects.contract_value is 'Contract value with the client (revenue, before VAT). Visible to finance.view only.';

-- Rebuild projects_v and the column grants so both money columns are masked.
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
  select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
   where table_schema = 'public' and table_name = 'projects' and column_name not in ('budget_amount','contract_value');
  execute 'revoke select on projects from anon, authenticated';
  execute format('grant select (%s) on projects to authenticated', cols);
end $v$;
revoke all on projects_v from anon;
grant select on projects_v to authenticated;

-- Only finance.manage may set the contract value (the budget has its own guard in 0004).
create or replace function public.guard_project_contract() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce(has_perm('finance.manage'), false)
     and new.contract_value is distinct from (case when tg_op = 'UPDATE' then old.contract_value end) then
    raise exception 'تحديد قيمة العقد يتطلب صلاحية إدارة المالية';
  end if;
  return new;
end $$;
drop trigger if exists guard_project_contract on projects;
create trigger guard_project_contract before insert or update of contract_value on projects for each row execute function guard_project_contract();

-- ------------------------------------------------------------------ approval delegation
create table if not exists approval_delegations (
  id uuid primary key default gen_random_uuid(),
  delegator_id uuid not null references profiles(id) default auth.uid(),
  delegate_id uuid not null references profiles(id),
  starts_on date not null,
  ends_on date not null,
  reason text not null check (length(trim(reason)) >= 3),
  revoked boolean not null default false,
  revoked_at timestamptz,
  revoked_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(),
  check (delegate_id <> delegator_id),
  check (ends_on >= starts_on),
  check (ends_on - starts_on <= 90)
);
create index if not exists approval_delegations_delegate on approval_delegations(delegate_id) where not revoked;

-- Effective permission check: own role, plus approval/decision permissions delegated to me today.
-- Delegation is one level only (the delegator's own role counts, not what was delegated to them).
create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active and role = 'admin')
      or exists(select 1 from profiles pr join role_permissions rp on rp.role_id = pr.ops_role_id
                 where pr.id = auth.uid() and pr.active and rp.permission_key = p)
      or ((p like '%.approve' or p like '%.decide')
          and exists(select 1 from profiles me where me.id = auth.uid() and me.active)
          and exists(select 1 from approval_delegations d join profiles dp on dp.id = d.delegator_id and dp.active
                      where d.delegate_id = auth.uid() and not d.revoked
                        and (now() at time zone 'Asia/Riyadh')::date between d.starts_on and d.ends_on
                        and (dp.role = 'admin' or exists(select 1 from role_permissions rp where rp.role_id = dp.ops_role_id and rp.permission_key = p))))
$$;

create or replace function public.my_permissions() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(key order by key), '{}') from permissions where has_perm(key)
$$;
revoke execute on function public.my_permissions() from anon;
grant execute on function public.my_permissions() to authenticated;

create or replace function public.delegation_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Riyadh')::date;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and new.delegator_id <> auth.uid() and not coalesce(has_perm('users.manage'), false) then
      raise exception 'لا يمكنك تفويض صلاحيات شخص آخر';
    end if;
    if new.ends_on < today then raise exception 'تاريخ نهاية التفويض مضى'; end if;
    if not exists(select 1 from profiles where id = new.delegate_id and active and (role = 'admin' or ops_role_id is not null)) then
      raise exception 'المفوَّض إليه يجب أن يكون مستخدمًا نشطًا له دور تشغيلي';
    end if;
    new.revoked := false; new.revoked_at := null; new.revoked_by := null;
    new.created_by := coalesce(auth.uid(), new.created_by);
    return new;
  end if;
  -- UPDATE: only revoking is allowed
  if old.revoked then raise exception 'التفويض ملغى مسبقًا'; end if;
  if (new.delegator_id, new.delegate_id, new.starts_on, new.ends_on, new.reason) is distinct from (old.delegator_id, old.delegate_id, old.starts_on, old.ends_on, old.reason) then
    raise exception 'لا يمكن تعديل التفويض؛ ألغه وأنشئ تفويضًا جديدًا';
  end if;
  if new.revoked then new.revoked_at := now(); new.revoked_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists delegation_before on approval_delegations;
create trigger delegation_before before insert or update on approval_delegations for each row execute function delegation_before();
drop trigger if exists delegation_no_delete on approval_delegations;

create or replace function public.delegation_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  select full_name into who from profiles where id = new.delegator_id;
  if tg_op = 'INSERT' then
    perform notify_users(array[new.delegate_id], 'ops_delegation', 'تفويض اعتماد',
      format('فوّضك %s بصلاحيات الاعتماد من %s إلى %s', coalesce(who, '—'), new.starts_on, new.ends_on), '/ops/delegation', 'deleg:' || new.id);
  elsif new.revoked and not old.revoked then
    perform notify_users(array[new.delegate_id], 'ops_delegation', 'إلغاء تفويض',
      format('أُلغي تفويض %s لك', coalesce(who, '—')), '/ops/delegation', 'deleg-off:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists delegation_after on approval_delegations;
create trigger delegation_after after insert or update on approval_delegations for each row execute function delegation_after();
drop trigger if exists audit_approval_delegations on approval_delegations;
create trigger audit_approval_delegations after insert or update on approval_delegations for each row execute function audit_row();

alter table approval_delegations enable row level security;
drop policy if exists deleg_read on approval_delegations;
create policy deleg_read on approval_delegations for select to authenticated
  using (delegator_id = auth.uid() or delegate_id = auth.uid() or has_perm('users.manage'));
drop policy if exists deleg_insert on approval_delegations;
create policy deleg_insert on approval_delegations for insert to authenticated
  with check (has_ops_access() and (delegator_id = auth.uid() or has_perm('users.manage')));
drop policy if exists deleg_update on approval_delegations;
create policy deleg_update on approval_delegations for update to authenticated
  using (delegator_id = auth.uid() or has_perm('users.manage'))
  with check (delegator_id = auth.uid() or has_perm('users.manage'));
revoke all on approval_delegations from anon;
grant select, insert, update on approval_delegations to authenticated;

create or replace view approval_delegations_v with (security_invoker = true) as
  select d.*, a.full_name as delegator_name, b.full_name as delegate_name,
    (not d.revoked and (now() at time zone 'Asia/Riyadh')::date between d.starts_on and d.ends_on) as is_active
  from approval_delegations d
  join profiles a on a.id = d.delegator_id
  join profiles b on b.id = d.delegate_id;
revoke all on approval_delegations_v from anon;
grant select on approval_delegations_v to authenticated;

-- ------------------------------------------------------------------ client errors
create table if not exists client_errors (
  id bigserial primary key,
  user_id uuid references profiles(id) on delete set null default auth.uid(),
  path text,
  message text not null,
  stack text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists client_errors_created on client_errors(created_at desc);

create or replace function public.client_error_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.created_at := now();
  new.message := left(coalesce(new.message, ''), 1000);
  new.stack := left(new.stack, 4000);
  new.path := left(new.path, 300);
  new.user_agent := left(new.user_agent, 300);
  -- at most 30 per user per 10 minutes; older than 90 days are pruned now and then
  if (select count(*) from client_errors where user_id = new.user_id and created_at > now() - interval '10 minutes') >= 30 then return null; end if;
  if random() < 0.02 then delete from client_errors where created_at < now() - interval '90 days'; end if;
  return new;
end $$;
drop trigger if exists client_error_before on client_errors;
create trigger client_error_before before insert on client_errors for each row execute function client_error_before();

alter table client_errors enable row level security;
drop policy if exists cerr_insert on client_errors;
create policy cerr_insert on client_errors for insert to authenticated with check (true);
drop policy if exists cerr_read on client_errors;
create policy cerr_read on client_errors for select to authenticated
  using (exists(select 1 from profiles where id = auth.uid() and active and role = 'admin'));
drop policy if exists cerr_delete on client_errors;
create policy cerr_delete on client_errors for delete to authenticated
  using (exists(select 1 from profiles where id = auth.uid() and active and role = 'admin'));
revoke all on client_errors from anon;
grant select, insert, delete on client_errors to authenticated;
grant usage on sequence client_errors_id_seq to authenticated;

-- ------------------------------------------------------------------ executive summary
-- Everything is computed over the whole organization (not the caller's row visibility),
-- so it needs reports.view; money needs finance.view and incidents need safety.view.
create or replace function public.executive_summary(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  fin boolean := coalesce(has_perm('finance.view'), false);
  saf boolean := coalesce(has_perm('safety.view'), false);
  wd int;
  res jsonb;
begin
  if not coalesce(has_perm('reports.view'), false) then raise exception 'لا تملك صلاحية التقارير'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'حدد فترة صحيحة'; end if;
  if p_to - p_from > 731 then raise exception 'أقصى فترة سنتان'; end if;
  -- working days in the period (Sunday–Thursday)
  select count(*) into wd from generate_series(p_from, p_to, interval '1 day') g where extract(isodow from g) not in (5, 6);

  with
  cs as (
    select c.id, c.name, c.course_code, c.start_date, c.days, c.lifecycle_status, c.project_id,
      greatest(0, least(c.start_date + greatest(c.days, 1) - 1, p_to) - greatest(c.start_date, p_from) + 1) as days_in
    from courses c
    where c.deleted_at is null and c.start_date is not null
      and c.start_date <= p_to and c.start_date + greatest(c.days, 1) - 1 >= p_from
  ),
  fb as (
    select f.course_id, (f.q1 + f.q2 + f.q3 + f.q4 + f.q5) / 5.0 as score
    from feedback_responses f join cs on cs.id = f.course_id
  ),
  inst as (
    select i.id, i.full_name,
      coalesce(sum(cs.days_in) filter (where ci.assignment_status = 'confirmed'), 0) as days
    from instructors i
    left join course_instructors ci on ci.instructor_id = i.id
    left join cs on cs.id = ci.course_id and cs.lifecycle_status <> 'cancelled'
    where i.deleted_at is null and i.status = 'active'
    group by i.id, i.full_name
  ),
  pr as (
    select p.id, p.project_name, p.project_code, p.status, p.client_id, p.contract_value,
      coalesce((select sum(e.amount_sar) from expenses e where e.project_id = p.id and e.approval_status = 'approved'), 0) as spent,
      coalesce((select sum(m.amount_sar) from financial_commitments m where m.project_id = p.id and m.status in ('open','partially_invoiced')), 0) as committed
    from projects p where p.deleted_at is null
  )
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to, 'working_days', wd),
    'can_finance', fin, 'can_safety', saf,
    'delivery', jsonb_build_object(
      'courses', (select count(*) from cs where lifecycle_status <> 'cancelled'),
      'completed', (select count(*) from cs where lifecycle_status in ('completed','closed')),
      'running', (select count(*) from cs where lifecycle_status in ('go','in_progress')),
      'cancelled', (select count(*) from cs where lifecycle_status = 'cancelled'),
      'no_go', (select count(*) from cs where lifecycle_status = 'no_go'),
      'course_days', (select coalesce(sum(days_in), 0) from cs where lifecycle_status <> 'cancelled'),
      'participants', (select count(*) from participants pa join cs on cs.id = pa.course_id
                        where cs.lifecycle_status <> 'cancelled' and coalesce(pa.registration_status, 'registered') not in ('withdrawn','cancelled'))
    ),
    'satisfaction', jsonb_build_object(
      'responses', (select count(*) from fb),
      'average', (select round(avg(score)::numeric, 2) from fb),
      'by_course', coalesce((select jsonb_agg(x order by x.avg desc) from (
          select cs.id, cs.name, cs.course_code, count(*) as n, round(avg(fb.score)::numeric, 2) as avg
          from fb join cs on cs.id = fb.course_id group by cs.id, cs.name, cs.course_code) x), '[]')
    ),
    'instructors', jsonb_build_object(
      'active', (select count(*) from inst),
      'assigned_days', (select coalesce(sum(days), 0) from inst),
      'utilization', case when wd > 0 and (select count(*) from inst) > 0
                     then round(100.0 * (select sum(days) from inst) / (wd * (select count(*) from inst)), 1) end,
      'list', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'days', days,
                 'pct', case when wd > 0 then round(100.0 * days / wd, 1) end) order by days desc) from inst), '[]')
    ),
    'pipeline', coalesce((select jsonb_agg(x order by x.ord) from (
        select p.status, count(*) as n,
          case when fin then sum(p.contract_value) end as value,
          array_position(array['lead','received','planning','active','on_hold','closing','completed','cancelled'], p.status) as ord
        from projects p where p.deleted_at is null group by p.status) x), '[]'),
    'finance', case when fin then jsonb_build_object(
      'contracts_won', (select coalesce(sum(contract_value), 0) from projects
                         where deleted_at is null and status not in ('lead','cancelled')
                           and coalesce(start_date, created_at::date) between p_from and p_to),
      'spent_period', (select coalesce(sum(amount_sar), 0) from expenses where approval_status = 'approved' and expense_date between p_from and p_to),
      'committed_open', (select coalesce(sum(committed), 0) from pr),
      'missing_contract_value', (select count(*) from projects where deleted_at is null and status not in ('lead','cancelled') and contract_value is null),
      'by_client', coalesce((select jsonb_agg(x order by x.revenue desc nulls last) from (
          select cl.id, cl.name, count(*) as projects, sum(pr.contract_value) as revenue, sum(pr.spent) as spent, sum(pr.committed) as committed,
            sum(pr.contract_value) - sum(pr.spent) - sum(pr.committed) as margin,
            case when sum(pr.contract_value) > 0 then round(100.0 * (sum(pr.contract_value) - sum(pr.spent) - sum(pr.committed)) / sum(pr.contract_value), 1) end as margin_pct
          from pr join clients cl on cl.id = pr.client_id
          where pr.status not in ('lead','cancelled')
          group by cl.id, cl.name limit 50) x), '[]'),
      'by_project', coalesce((select jsonb_agg(x order by x.revenue desc nulls last) from (
          select pr.id, pr.project_name as name, pr.project_code as code, pr.status, pr.contract_value as revenue, pr.spent, pr.committed,
            pr.contract_value - pr.spent - pr.committed as margin,
            case when pr.contract_value > 0 then round(100.0 * (pr.contract_value - pr.spent - pr.committed) / pr.contract_value, 1) end as margin_pct
          from pr where pr.status not in ('lead','cancelled') limit 50) x), '[]')
    ) end,
    'quality', jsonb_build_object(
      'tasks_completed', (select count(*) from tasks where deleted_at is null and completed_at::date between p_from and p_to),
      'tasks_on_time', (select count(*) from tasks where deleted_at is null and completed_at::date between p_from and p_to
                          and (due_date is null or (completed_at at time zone 'Asia/Riyadh')::date <= due_date)),
      'tasks_overdue_now', (select count(*) from tasks where deleted_at is null and status not in ('completed','cancelled')
                              and due_date < (now() at time zone 'Asia/Riyadh')::date)
    ),
    'safety', case when saf then jsonb_build_object(
      'incidents', (select count(*) from incidents where incident_datetime::date between p_from and p_to),
      'serious', (select count(*) from incidents where incident_datetime::date between p_from and p_to and severity in ('major','critical')),
      'open_actions', (select count(*) from corrective_actions where status not in ('completed','closed','cancelled','verified'))
    ) end
  ) into res;
  return res;
end $$;
revoke execute on function public.executive_summary(date, date) from anon, public;
grant execute on function public.executive_summary(date, date) to authenticated;
