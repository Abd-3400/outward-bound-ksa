-- =====================================================================================================
-- OBKSA Operations — Phase 5: financial operations.
-- Budgets (versioned) and budget lines, purchase requests, commitments, expenses, approvals with
-- separation of duties, budget alerts, financial closure. Amounts are numeric (never float); SAR is the
-- base currency and other currencies carry an exchange rate to SAR.
-- This is operational budget control, not a double-entry ledger / ERP.
-- Safe to re-run. Depends on 0004–0006.
-- =====================================================================================================

update organizations set settings_json = settings_json
  || jsonb_build_object('finance_rules', coalesce(settings_json->'finance_rules',
       '{"base_currency": "SAR", "alert_pct": 90, "separation_of_duties": true}'::jsonb));

create or replace function public.finance_rule(k text) returns jsonb
language sql stable security definer set search_path = public as $$
  select settings_json->'finance_rules'->k from organizations order by created_at limit 1
$$;

-- ------------------------------------------------------------------ cost categories
create table if not exists cost_categories (
  code text primary key,
  name_ar text not null, name_en text not null,
  sort_order int not null default 0, is_active boolean not null default true
);
insert into cost_categories(code, name_ar, name_en, sort_order) values
  ('INSTRUCTORS','أتعاب المدربين','Instructor fees',1), ('TRANSPORT','النقل','Transport',2), ('ACCOMMODATION','السكن','Accommodation',3),
  ('CATERING','الإعاشة','Catering',4), ('EQUIPMENT','المعدات','Equipment',5), ('VENUE','المواقع والمرافق','Venue & sites',6),
  ('PERMITS','التصاريح والرسوم','Permits & fees',7), ('MATERIALS','المواد التدريبية','Training materials',8), ('MEDICAL','الطبي والإسعاف','Medical',9),
  ('INSURANCE','التأمين','Insurance',10), ('MARKETING','التسويق','Marketing',11), ('ADMIN','إدارية','Administration',12),
  ('DEVELOPMENT','التطوير الداخلي','Internal development',13), ('OTHER','أخرى','Other',99)
on conflict (code) do nothing;

-- ------------------------------------------------------------------ budgets
create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  budget_code text unique,
  title text,
  project_id uuid references projects(id) on delete restrict,
  program_id uuid references programs(id) on delete restrict,
  course_id uuid references courses(id) on delete restrict,
  development_initiative_id uuid,            -- FK added in 0008
  budget_version int not null default 1,
  currency char(3) not null default 'SAR' check (currency ~ '^[A-Z]{3}$'),
  total_budget numeric(14,2) not null default 0,   -- sum of the lines (maintained)
  approved_amount numeric(14,2),                   -- frozen at approval
  status text not null default 'draft' check (status in ('draft','submitted','approved','rejected','superseded','closed')),
  submitted_by uuid references profiles(id), submitted_at timestamptz,
  approved_by uuid references profiles(id), approved_at timestamptz,
  rejection_reason text,
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (project_id is not null or development_initiative_id is not null)
);
create index if not exists budgets_project_idx on budgets(project_id);
create index if not exists budgets_course_idx on budgets(course_id);
-- one live (non-superseded/rejected) budget per scope and version
create unique index if not exists budgets_scope_ver_uq on budgets(coalesce(course_id, program_id, project_id, development_initiative_id),
  (course_id is not null), (program_id is not null), budget_version);

create table if not exists budget_lines (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references budgets(id) on delete cascade,
  cost_category text not null references cost_categories(code),
  description text not null check (length(trim(description)) > 1),
  planned_amount numeric(14,2) not null check (planned_amount >= 0),
  supplier_id uuid references suppliers(id) on delete set null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create index if not exists blines_budget_idx on budget_lines(budget_id);

-- scope of a budget/expense/commitment: course → program → project
create or replace function public.fin_scope() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.course_id is not null then
    select program_id, project_id into new.program_id, new.project_id from courses where id = new.course_id;
  elsif new.program_id is not null then
    select project_id into new.project_id from programs where id = new.program_id;
  end if;
  return new;
end $$;

create or replace function public.budget_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select coalesce(max(budget_version), 0) + 1 into new.budget_version from budgets
     where coalesce(course_id, program_id, project_id, development_initiative_id) = coalesce(new.course_id, new.program_id, new.project_id, new.development_initiative_id)
       and (course_id is not null) = (new.course_id is not null) and (program_id is not null) = (new.program_id is not null);
    new.status := 'draft'; new.approved_amount := null; new.approved_by := null; new.approved_at := null;
  end if;
  if tg_op = 'UPDATE' and old.status in ('approved','superseded','closed') and new.status = old.status
     and (to_jsonb(new) - array['updated_at','updated_by','total_budget']) is distinct from (to_jsonb(old) - array['updated_at','updated_by','total_budget']) then
    raise exception 'الميزانية المعتمدة لا تُعدَّل؛ أنشئ إصدارًا جديدًا';
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'submitted' then
      if old.status not in ('draft','rejected') then raise exception 'لا يمكن تقديم ميزانية بحالة %', old.status; end if;
      if not exists(select 1 from budget_lines where budget_id = new.id) then raise exception 'أضف بنود الميزانية قبل تقديمها'; end if;
      new.submitted_by := auth.uid(); new.submitted_at := now();
    elsif new.status in ('approved','rejected') then
      if old.status <> 'submitted' then raise exception 'الاعتماد يكون للميزانية المقدمة فقط'; end if;
      if auth.uid() is not null and not has_perm('finance.approve') then raise exception 'اعتماد الميزانية يتطلب صلاحية الاعتماد المالي'; end if;
      if auth.uid() is not null and coalesce((finance_rule('separation_of_duties'))::boolean, true)
         and auth.uid() in (new.submitted_by, new.created_by) then
        raise exception 'لا يمكن اعتماد ميزانية أعددتها أو قدمتها بنفسك';
      end if;
      if new.status = 'approved' then
        new.approved_by := auth.uid(); new.approved_at := now(); new.approved_amount := new.total_budget;
      elsif coalesce(trim(new.rejection_reason), '') = '' then
        raise exception 'اذكر سبب الرفض';
      end if;
    elsif new.status = 'draft' and old.status not in ('rejected','submitted') then
      raise exception 'لا يمكن إرجاع الميزانية إلى مسودة';
    elsif new.status = 'superseded' and old.status <> 'approved' then
      raise exception 'فقط الميزانية المعتمدة تُستبدل';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists budget_scope on budgets;
create trigger budget_scope before insert or update of course_id, program_id on budgets for each row execute function fin_scope();
drop trigger if exists budget_before on budgets;
create trigger budget_before before insert or update on budgets for each row execute function budget_before();

-- approving a new version supersedes the previous approved one
create or replace function public.budget_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status <> 'approved' then
    update budgets set status = 'superseded'
     where id <> new.id and status = 'approved'
       and coalesce(course_id, program_id, project_id, development_initiative_id) = coalesce(new.course_id, new.program_id, new.project_id, new.development_initiative_id)
       and (course_id is not null) = (new.course_id is not null) and (program_id is not null) = (new.program_id is not null);
  end if;
  return null;
end $$;
drop trigger if exists budget_after on budgets;
create trigger budget_after after update of status on budgets for each row execute function budget_after();

-- lines are editable only while the budget is a draft (or rejected); totals are maintained
create or replace function public.budget_line_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text; b uuid := coalesce(new.budget_id, old.budget_id);
begin
  select status into st from budgets where id = b;
  if st not in ('draft','rejected') and auth.uid() is not null then
    raise exception 'بنود الميزانية مقفلة بعد التقديم/الاعتماد؛ أنشئ إصدارًا جديدًا';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists budget_line_guard on budget_lines;
create trigger budget_line_guard before insert or update or delete on budget_lines for each row execute function budget_line_guard();

create or replace function public.budget_line_total() returns trigger
language plpgsql security definer set search_path = public as $$
declare b uuid := coalesce(new.budget_id, old.budget_id);
begin
  update budgets set total_budget = coalesce((select sum(planned_amount) from budget_lines where budget_id = b), 0) where id = b;
  return null;
end $$;
drop trigger if exists budget_line_total on budget_lines;
create trigger budget_line_total after insert or update or delete on budget_lines for each row execute function budget_line_total();

-- New version: copy the lines of an approved/rejected budget into a fresh draft.
create or replace function public.new_budget_version(p_budget uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare src budgets%rowtype; nid uuid;
begin
  if not has_perm('finance.manage') then raise exception 'إدارة الميزانيات تتطلب صلاحية إدارة المالية'; end if;
  select * into src from budgets where id = p_budget;
  if not found then raise exception 'الميزانية غير موجودة'; end if;
  if exists(select 1 from budgets b where b.status in ('draft','submitted') and b.id <> src.id
             and coalesce(b.course_id, b.program_id, b.project_id, b.development_initiative_id) = coalesce(src.course_id, src.program_id, src.project_id, src.development_initiative_id)
             and (b.course_id is not null) = (src.course_id is not null) and (b.program_id is not null) = (src.program_id is not null)) then
    raise exception 'يوجد إصدار مسودة أو مقدَّم لهذه الميزانية';
  end if;
  insert into budgets(title, project_id, program_id, course_id, development_initiative_id, currency, notes)
  values (src.title, src.project_id, src.program_id, src.course_id, src.development_initiative_id, src.currency, src.notes) returning id into nid;
  insert into budget_lines(budget_id, cost_category, description, planned_amount, supplier_id, sort_order)
  select nid, cost_category, description, planned_amount, supplier_id, sort_order from budget_lines where budget_id = p_budget;
  return nid;
end $$;
revoke execute on function public.new_budget_version(uuid) from anon;

-- ------------------------------------------------------------------ purchase requests
create table if not exists purchase_requests (
  id uuid primary key default gen_random_uuid(),
  request_code text unique,
  project_id uuid references projects(id) on delete restrict,
  program_id uuid references programs(id) on delete restrict,
  course_id uuid references courses(id) on delete restrict,
  development_initiative_id uuid,
  budget_line_id uuid references budget_lines(id) on delete set null,
  requested_by uuid references profiles(id) default auth.uid(),
  department_id uuid references departments(id) on delete set null,
  description text not null check (length(trim(description)) > 2),
  justification text,
  estimated_amount numeric(14,2) not null check (estimated_amount > 0),
  currency char(3) not null default 'SAR' check (currency ~ '^[A-Z]{3}$'),
  priority text not null default 'medium' check (priority in ('critical','high','medium','low')),
  required_date date,
  supplier_id uuid references suppliers(id) on delete set null,
  approval_status text not null default 'draft' check (approval_status in ('draft','submitted','approved','rejected','cancelled')),
  approved_by uuid references profiles(id), approved_at timestamptz, rejection_reason text,
  status text not null default 'open' check (status in ('open','ordered','received','closed','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create index if not exists pr_status_idx on purchase_requests(approval_status);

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
drop trigger if exists pr_scope on purchase_requests;
create trigger pr_scope before insert or update of course_id, program_id on purchase_requests for each row execute function fin_scope();
drop trigger if exists pr_before on purchase_requests;
create trigger pr_before before insert or update on purchase_requests for each row execute function pr_before();

create or replace function public.pr_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.approval_status = 'submitted' and (tg_op = 'INSERT' or old.approval_status <> 'submitted') then
    perform notify_users((select array_agg(u) from users_with_perm('finance.approve') u where u <> new.requested_by),
      'ops_approval', 'طلب شراء بانتظار الاعتماد: ' || new.request_code, left(new.description, 160), '/ops/finance?tab=purchases', 'pr-sub:' || new.id);
  elsif new.approval_status in ('approved','rejected') and old.approval_status <> new.approval_status then
    perform notify_users(array[new.requested_by], 'ops_approval',
      case when new.approval_status = 'approved' then 'اعتُمد طلب الشراء ' else 'رُفض طلب الشراء ' end || new.request_code,
      coalesce(new.rejection_reason, new.description), '/ops/finance?tab=purchases', 'pr-dec:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists pr_after on purchase_requests;
create trigger pr_after after insert or update of approval_status on purchase_requests for each row execute function pr_after();

-- ------------------------------------------------------------------ commitments
create table if not exists financial_commitments (
  id uuid primary key default gen_random_uuid(),
  commitment_code text unique,
  project_id uuid references projects(id) on delete restrict,
  program_id uuid references programs(id) on delete restrict,
  course_id uuid references courses(id) on delete restrict,
  development_initiative_id uuid,
  budget_line_id uuid references budget_lines(id) on delete set null,
  purchase_request_id uuid references purchase_requests(id) on delete set null,
  supplier_id uuid not null references suppliers(id) on delete restrict,
  description text not null check (length(trim(description)) > 2),
  committed_amount numeric(14,2) not null check (committed_amount > 0),
  currency char(3) not null default 'SAR' check (currency ~ '^[A-Z]{3}$'),
  exchange_rate numeric(12,6) not null default 1 check (exchange_rate > 0),
  amount_sar numeric(14,2) generated always as (round(committed_amount * exchange_rate, 2)) stored,
  check (currency <> 'SAR' or exchange_rate = 1),
  due_date date,
  status text not null default 'open' check (status in ('open','partially_invoiced','fulfilled','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);

create or replace function public.commitment_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare pr purchase_requests%rowtype;
begin
  if new.purchase_request_id is not null and (tg_op = 'INSERT' or new.purchase_request_id is distinct from old.purchase_request_id) then
    select * into pr from purchase_requests where id = new.purchase_request_id;
    if pr.approval_status <> 'approved' then raise exception 'لا يُنشأ التزام من طلب شراء غير معتمد'; end if;
    new.course_id := coalesce(new.course_id, pr.course_id); new.project_id := coalesce(new.project_id, pr.project_id);
    new.development_initiative_id := coalesce(new.development_initiative_id, pr.development_initiative_id);
    new.budget_line_id := coalesce(new.budget_line_id, pr.budget_line_id);
  end if;
  if new.project_id is null and new.course_id is null and new.development_initiative_id is null then
    raise exception 'اربط الالتزام بمشروع أو كورس أو مبادرة';
  end if;
  return new;
end $$;
drop trigger if exists commitment_before on financial_commitments;
create trigger commitment_before before insert or update on financial_commitments for each row execute function commitment_before();
drop trigger if exists commitment_scope on financial_commitments;
create trigger commitment_scope before insert or update of course_id, program_id on financial_commitments for each row execute function fin_scope();

-- ------------------------------------------------------------------ expenses
create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  expense_code text unique,
  project_id uuid references projects(id) on delete restrict,
  program_id uuid references programs(id) on delete restrict,
  course_id uuid references courses(id) on delete restrict,
  development_initiative_id uuid,
  budget_line_id uuid references budget_lines(id) on delete set null,
  commitment_id uuid references financial_commitments(id) on delete set null,
  expense_date date not null default current_date,
  category text not null references cost_categories(code),
  description text not null check (length(trim(description)) > 2),
  supplier_id uuid references suppliers(id) on delete set null,
  amount numeric(14,2) not null check (amount > 0),
  tax_amount numeric(14,2) not null default 0 check (tax_amount >= 0),
  currency char(3) not null default 'SAR' check (currency ~ '^[A-Z]{3}$'),
  exchange_rate numeric(12,6) not null default 1 check (exchange_rate > 0),
  amount_sar numeric(14,2) generated always as (round((amount + tax_amount) * exchange_rate, 2)) stored,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','partially_paid','paid')),
  payment_reference text,
  attachment_id uuid,
  submitted_by uuid references profiles(id), submitted_at timestamptz,
  approval_status text not null default 'draft' check (approval_status in ('draft','submitted','approved','rejected')),
  approved_by uuid references profiles(id), approved_at timestamptz, rejection_reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (currency <> 'SAR' or exchange_rate = 1)
);
create index if not exists exp_project_idx on expenses(project_id);
create index if not exists exp_course_idx on expenses(course_id);
create index if not exists exp_status_idx on expenses(approval_status);

create or replace function public.expense_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare c financial_commitments%rowtype; other numeric;
begin
  if new.commitment_id is not null then
    select * into c from financial_commitments where id = new.commitment_id;
    if c.status = 'cancelled' then raise exception 'الالتزام ملغى'; end if;
    new.course_id := coalesce(new.course_id, c.course_id); new.project_id := coalesce(new.project_id, c.project_id);
    new.development_initiative_id := coalesce(new.development_initiative_id, c.development_initiative_id);
    new.budget_line_id := coalesce(new.budget_line_id, c.budget_line_id); new.supplier_id := coalesce(new.supplier_id, c.supplier_id);
  end if;
  if new.project_id is null and new.course_id is null and new.development_initiative_id is null then
    raise exception 'اربط المصروف بمشروع أو كورس أو مبادرة';
  end if;
  if tg_op = 'UPDATE' and old.approval_status = 'approved' and auth.uid() is not null
     and (to_jsonb(new) - array['payment_status','payment_reference','updated_at','updated_by','attachment_id','amount_sar'])
         is distinct from (to_jsonb(old) - array['payment_status','payment_reference','updated_at','updated_by','attachment_id','amount_sar']) then
    raise exception 'المصروف المعتمد لا يُعدَّل (عدا حالة الدفع)';
  end if;
  if tg_op = 'UPDATE' and old.approval_status = 'approved' and new.payment_status <> old.payment_status and auth.uid() is not null and not has_perm('finance.manage') then
    raise exception 'تحديث حالة الدفع يتطلب صلاحية إدارة المالية';
  end if;
  if new.payment_status <> 'unpaid' and new.approval_status <> 'approved' then raise exception 'لا يُدفع مصروف غير معتمد'; end if;
  if new.approval_status = 'submitted' and (tg_op = 'INSERT' or old.approval_status <> 'submitted') then
    new.submitted_by := coalesce(auth.uid(), new.created_by); new.submitted_at := now();
  end if;
  if new.approval_status in ('approved','rejected') and (tg_op = 'INSERT' or old.approval_status <> new.approval_status) then
    if tg_op = 'INSERT' or old.approval_status <> 'submitted' then raise exception 'الاعتماد يكون للمصروف المقدم فقط'; end if;
    if auth.uid() is not null and not has_perm('finance.approve') then raise exception 'اعتماد المصروف يتطلب صلاحية الاعتماد المالي'; end if;
    if auth.uid() is not null and coalesce((finance_rule('separation_of_duties'))::boolean, true) and auth.uid() in (new.submitted_by, new.created_by) then
      raise exception 'لا يمكن اعتماد مصروف قدمته بنفسك';
    end if;
    if new.approval_status = 'approved' then
      new.approved_by := auth.uid(); new.approved_at := now();
      -- an expense against a commitment cannot exceed what is left on it
      if new.commitment_id is not null then
        select coalesce(sum(amount_sar), 0) into other from expenses where commitment_id = new.commitment_id and approval_status = 'approved' and id <> new.id;
        if other + round((new.amount + new.tax_amount) * new.exchange_rate, 2) > c.amount_sar * 1.10 then
          raise exception 'المصروف يتجاوز المتبقي من الالتزام بأكثر من 10%%';
        end if;
      end if;
    elsif coalesce(trim(new.rejection_reason), '') = '' then
      raise exception 'اذكر سبب الرفض';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists expense_before on expenses;
create trigger expense_before before insert or update on expenses for each row execute function expense_before();
drop trigger if exists expense_scope on expenses;
create trigger expense_scope before insert or update of course_id, program_id on expenses for each row execute function fin_scope();

-- ------------------------------------------------------------------ figures (one definition, no double counting)
-- committed (outstanding) = commitment amount − approved expenses recorded against it (never below 0)
-- actual                  = approved expenses (incl. tax), in SAR
-- remaining               = approved budget − outstanding commitments − actual
-- variance                = actual − approved budget (positive = over budget)
create or replace view commitments_v with (security_invoker = true) as
select c.*,
  coalesce((select sum(e.amount_sar) from expenses e where e.commitment_id = c.id and e.approval_status = 'approved'), 0) as invoiced_sar,
  case when c.status = 'cancelled' then 0
       else greatest(c.amount_sar - coalesce((select sum(e.amount_sar) from expenses e where e.commitment_id = c.id and e.approval_status = 'approved'), 0), 0) end as outstanding_sar
from financial_commitments c;

create or replace function public.commitment_status_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare cid uuid := coalesce(new.commitment_id, old.commitment_id); inv numeric; amt numeric;
begin
  if cid is null then return null; end if;
  select amount_sar into amt from financial_commitments where id = cid;
  select coalesce(sum(amount_sar), 0) into inv from expenses where commitment_id = cid and approval_status = 'approved';
  update financial_commitments set status = case when inv = 0 then 'open' when inv >= amt then 'fulfilled' else 'partially_invoiced' end
   where id = cid and status <> 'cancelled';
  return null;
end $$;
drop trigger if exists commitment_status_sync on expenses;
create trigger commitment_status_sync after insert or update of approval_status, commitment_id or delete on expenses for each row execute function commitment_status_sync();

drop view if exists budget_lines_v;
create view budget_lines_v with (security_invoker = true) as
select l.*, b.status as budget_status, b.currency, b.budget_code, b.project_id as budget_project_id, b.course_id as budget_course_id,
  b.development_initiative_id as budget_initiative_id, b.budget_code || ' · ' || l.description as line_label,
  coalesce((select sum(c.outstanding_sar) from commitments_v c where c.budget_line_id = l.id), 0) as committed_amount,
  coalesce((select sum(e.amount_sar) from expenses e where e.budget_line_id = l.id and e.approval_status = 'approved'), 0) as actual_amount,
  coalesce((select sum(e.amount_sar) from expenses e where e.budget_line_id = l.id and e.approval_status = 'approved'), 0) - l.planned_amount as variance_amount,
  l.planned_amount - coalesce((select sum(c.outstanding_sar) from commitments_v c where c.budget_line_id = l.id), 0)
    - coalesce((select sum(e.amount_sar) from expenses e where e.budget_line_id = l.id and e.approval_status = 'approved'), 0) as remaining_amount
from budget_lines l join budgets b on b.id = l.budget_id;

-- Financial position of a scope (course, or a project as a whole including its courses).
create or replace function public.finance_position(p_project uuid default null, p_course uuid default null, p_initiative uuid default null)
returns table(approved_budget numeric, draft_budget numeric, committed numeric, actual numeric, remaining numeric, variance numeric,
              pending_count bigint, pending_amount numeric, unpaid_amount numeric, utilization numeric, budget_status text)
language sql stable security definer set search_path = public as $$
  with b as (
    select * from budgets x
     where case when p_course is not null then x.course_id = p_course
                when p_project is not null then x.project_id = p_project and x.course_id is null and x.program_id is null
                else x.development_initiative_id = p_initiative and x.project_id is null end),
  cur as (select * from b where status = 'approved' order by budget_version desc limit 1),
  dr as (select * from b where status in ('draft','submitted','rejected') order by budget_version desc limit 1),
  e as (select * from expenses x where case when p_course is not null then x.course_id = p_course
                                            when p_project is not null then x.project_id = p_project
                                            else x.development_initiative_id = p_initiative end),
  c as (select * from commitments_v x where case when p_course is not null then x.course_id = p_course
                                                 when p_project is not null then x.project_id = p_project
                                                 else x.development_initiative_id = p_initiative end)
  select (select approved_amount from cur), (select total_budget from dr),
         coalesce((select sum(outstanding_sar) from c), 0),
         coalesce((select sum(amount_sar) from e where approval_status = 'approved'), 0),
         (select approved_amount from cur) - coalesce((select sum(outstanding_sar) from c), 0) - coalesce((select sum(amount_sar) from e where approval_status = 'approved'), 0),
         coalesce((select sum(amount_sar) from e where approval_status = 'approved'), 0) - (select approved_amount from cur),
         (select count(*) from e where approval_status = 'submitted'), coalesce((select sum(amount_sar) from e where approval_status = 'submitted'), 0),
         coalesce((select sum(amount_sar) from e where approval_status = 'approved' and payment_status <> 'paid'), 0),
         case when (select approved_amount from cur) > 0 then round(100 * (coalesce((select sum(outstanding_sar) from c), 0)
               + coalesce((select sum(amount_sar) from e where approval_status = 'approved'), 0)) / (select approved_amount from cur), 1) end,
         coalesce((select status from cur), (select status from dr))
   where has_perm('finance.view')
$$;
revoke execute on function public.finance_position(uuid, uuid, uuid) from anon;

-- Budget alerts when committed + actual crosses the alert threshold or the approved budget (course and project).
create or replace function public.budget_alert() returns trigger
language plpgsql security definer set search_path = public as $$
declare pos record; pct numeric := coalesce((finance_rule('alert_pct'))::numeric, 90); lvl text; nm text; link text; k int;
begin
  for k in 1..2 loop
    if k = 1 and new.course_id is not null then
      select * into pos from finance_position(null, new.course_id);
      select coalesce(course_code || ' ', '') || name, '/ops/course?id=' || id into nm, link from courses where id = new.course_id;
    elsif k = 2 and new.project_id is not null then
      select * into pos from finance_position(new.project_id, null);
      select project_code || ' ' || project_name, '/ops/project?id=' || id into nm, link from projects where id = new.project_id;
    else continue; end if;
    continue when pos.utilization is null;
    lvl := case when pos.utilization > 100 then 'over' when pos.utilization >= pct then 'near' end;
    continue when lvl is null;
    perform notify_users((select array_agg(u) from users_with_perm('finance.approve') u)
                         || (select array_agg(project_manager_user_id) from projects where id = new.project_id),
      'ops_budget', case lvl when 'over' then 'تجاوز الميزانية: ' else 'اقتراب من حد الميزانية: ' end || nm,
      'الاستخدام ' || pos.utilization || '% من الميزانية المعتمدة', link,
      'budget:' || lvl || ':' || k || ':' || coalesce(new.course_id, new.project_id));
  end loop;
  return null;
end $$;
drop trigger if exists budget_alert_exp on expenses;
create trigger budget_alert_exp after insert or update of approval_status on expenses for each row when (new.approval_status = 'approved') execute function budget_alert();
drop trigger if exists budget_alert_com on financial_commitments;
create trigger budget_alert_com after insert on financial_commitments for each row execute function budget_alert();

-- ------------------------------------------------------------------ financial closure
create table if not exists financial_closures (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete restrict,
  course_id uuid references courses(id) on delete restrict,
  budget_total numeric(14,2), actual_total numeric(14,2) not null, variance numeric(14,2),
  outstanding_payments numeric(14,2) not null default 0, open_commitments numeric(14,2) not null default 0,
  closure_notes text not null check (length(trim(closure_notes)) > 4),
  closed_by uuid references profiles(id) default auth.uid(),
  closed_at timestamptz not null default now(),
  check ((project_id is null) <> (course_id is null))
);
create unique index if not exists fclose_project_uq on financial_closures(project_id) where project_id is not null;
create unique index if not exists fclose_course_uq on financial_closures(course_id) where course_id is not null;

create or replace function public.close_finance(p_project uuid default null, p_course uuid default null, p_notes text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare pos record; nid uuid;
begin
  if not has_perm('finance.approve') then raise exception 'الإغلاق المالي يتطلب صلاحية الاعتماد المالي'; end if;
  if (p_project is null) = (p_course is null) then raise exception 'حدد مشروعًا أو كورسًا'; end if;
  if coalesce(length(trim(p_notes)), 0) < 5 then raise exception 'اكتب ملاحظات الإغلاق'; end if;
  select * into pos from finance_position(p_project, p_course);
  if pos.pending_count > 0 then raise exception 'يوجد % مصروف بانتظار الاعتماد', pos.pending_count; end if;
  if exists(select 1 from purchase_requests where approval_status = 'submitted' and (course_id = p_course or project_id = p_project)) then
    raise exception 'يوجد طلبات شراء بانتظار الاعتماد';
  end if;
  if exists(select 1 from budgets where status = 'submitted' and (course_id = p_course or (project_id = p_project and course_id is null))) then
    raise exception 'توجد ميزانية بانتظار الاعتماد';
  end if;
  insert into financial_closures(project_id, course_id, budget_total, actual_total, variance, outstanding_payments, open_commitments, closure_notes)
  values (p_project, p_course, pos.approved_budget, pos.actual, pos.variance, pos.unpaid_amount, pos.committed, p_notes) returning id into nid;
  update budgets set status = 'closed' where status = 'approved' and (course_id = p_course or (project_id = p_project and course_id is null and program_id is null));
  return nid;
end $$;
revoke execute on function public.close_finance(uuid, uuid, text) from anon;

-- reopening = deleting the closure (finance.approve), audited
create or replace function public.guard_finance_closed() returns trigger
language plpgsql security definer set search_path = public as $$
declare cid uuid := coalesce(new.course_id, old.course_id); pid uuid := coalesce(new.project_id, old.project_id);
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if exists(select 1 from financial_closures where course_id = cid) or exists(select 1 from financial_closures where project_id = pid) then
    if tg_table_name = 'expenses' and tg_op = 'UPDATE' and (to_jsonb(new) - array['payment_status','payment_reference','updated_at','updated_by','amount_sar'])
         = (to_jsonb(old) - array['payment_status','payment_reference','updated_at','updated_by','amount_sar']) then
      return new;  -- paying outstanding invoices after closure is allowed
    end if;
    raise exception 'السجلات المالية مغلقة لهذا النطاق';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists guard_closed_exp on expenses;
create trigger guard_closed_exp before insert or update or delete on expenses for each row execute function guard_finance_closed();
drop trigger if exists guard_closed_com on financial_commitments;
create trigger guard_closed_com before insert or update or delete on financial_commitments for each row execute function guard_finance_closed();

-- project completion also needs the financial side settled
create or replace function public.guard_project_finance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and old.status <> 'completed' then
    if exists(select 1 from expenses where project_id = new.id and approval_status = 'submitted') then
      raise exception 'لا يُغلق المشروع ومصروفات بانتظار الاعتماد';
    end if;
    if (exists(select 1 from budgets where project_id = new.id) or exists(select 1 from expenses where project_id = new.id)
        or exists(select 1 from financial_commitments where project_id = new.id))
       and not exists(select 1 from financial_closures where project_id = new.id) then
      raise exception 'أكمل الإغلاق المالي للمشروع أولًا';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_project_finance on projects;
create trigger guard_project_finance before update of status on projects for each row execute function guard_project_finance();

-- a course closes only without expenses awaiting approval
create or replace function public.guard_course_finance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.lifecycle_status = 'closed' and old.lifecycle_status <> 'closed'
     and exists(select 1 from expenses where course_id = new.id and approval_status = 'submitted') then
    raise exception 'لا يُغلق الكورس ومصروفات بانتظار الاعتماد';
  end if;
  return new;
end $$;
drop trigger if exists guard_course_finance on courses;
create trigger guard_course_finance before update of lifecycle_status on courses for each row execute function guard_course_finance();

-- ------------------------------------------------------------------ codes, touch, audit, RLS
create or replace function public.ops_codes_finance() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'budgets' then
    if new.budget_code is null then new.budget_code := next_code('B'); end if;
  elsif tg_table_name = 'purchase_requests' then
    if new.request_code is null then new.request_code := next_code('PR'); end if;
  elsif tg_table_name = 'financial_commitments' then
    if new.commitment_code is null then new.commitment_code := next_code('FC'); end if;
  elsif tg_table_name = 'expenses' then
    if new.expense_code is null then new.expense_code := next_code('EX', 5); end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['budgets','purchase_requests','financial_commitments','expenses'] loop
    execute format('drop trigger if exists codes_f_%1$s on %1$s', t);
    execute format('create trigger codes_f_%1$s before insert on %1$s for each row execute function ops_codes_finance()', t);
  end loop;
  foreach t in array array['budgets','budget_lines','purchase_requests','financial_commitments','expenses'] loop
    execute format('drop trigger if exists touch_%1$s on %1$s', t);
    execute format('create trigger touch_%1$s before update on %1$s for each row execute function touch_row()', t);
  end loop;
  foreach t in array array['cost_categories','budgets','budget_lines','purchase_requests','financial_commitments','expenses','financial_closures'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_row()', t);
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

grant select on commitments_v, budget_lines_v to authenticated;
revoke all on commitments_v, budget_lines_v from anon;

drop policy if exists cc_read on cost_categories;
drop policy if exists cc_write on cost_categories;
create policy cc_read on cost_categories for select to authenticated using (true);
create policy cc_write on cost_categories for all to authenticated using (has_perm('settings.manage') or has_perm('finance.manage')) with check (has_perm('settings.manage') or has_perm('finance.manage'));

drop policy if exists bud_read on budgets;
drop policy if exists bud_write on budgets;
drop policy if exists bud_upd on budgets;
drop policy if exists bud_del on budgets;
create policy bud_read on budgets for select to authenticated using (has_perm('finance.view'));
create policy bud_write on budgets for insert to authenticated with check (has_perm('finance.manage'));
create policy bud_upd on budgets for update to authenticated using (has_perm('finance.manage') or has_perm('finance.approve'));
create policy bud_del on budgets for delete to authenticated using (has_perm('finance.manage') and status = 'draft');

drop policy if exists bl_read on budget_lines;
drop policy if exists bl_write on budget_lines;
create policy bl_read on budget_lines for select to authenticated using (has_perm('finance.view'));
create policy bl_write on budget_lines for all to authenticated using (has_perm('finance.manage')) with check (has_perm('finance.manage'));

-- purchase requests: any ops user raises one; finance sees all; others see their own
drop policy if exists pr_read on purchase_requests;
drop policy if exists pr_ins on purchase_requests;
drop policy if exists pr_upd on purchase_requests;
drop policy if exists pr_del on purchase_requests;
create policy pr_read on purchase_requests for select to authenticated using (has_perm('finance.view') or requested_by = auth.uid());
create policy pr_ins on purchase_requests for insert to authenticated with check (has_ops_access());
create policy pr_upd on purchase_requests for update to authenticated
  using (has_perm('finance.manage') or has_perm('finance.approve') or (requested_by = auth.uid() and approval_status in ('draft','rejected','submitted')));
create policy pr_del on purchase_requests for delete to authenticated using (requested_by = auth.uid() and approval_status = 'draft');

drop policy if exists fc_read on financial_commitments;
drop policy if exists fc_write on financial_commitments;
create policy fc_read on financial_commitments for select to authenticated using (has_perm('finance.view'));
create policy fc_write on financial_commitments for all to authenticated using (has_perm('finance.manage')) with check (has_perm('finance.manage'));

-- expenses: finance enters and approves; course staff may submit claims for courses they can see
drop policy if exists exp_read on expenses;
drop policy if exists exp_ins on expenses;
drop policy if exists exp_upd on expenses;
drop policy if exists exp_del on expenses;
create policy exp_read on expenses for select to authenticated using (has_perm('finance.view') or created_by = auth.uid());
create policy exp_ins on expenses for insert to authenticated
  with check (has_perm('finance.manage') or (has_ops_access() and course_id is not null and can_see_course(course_id)));
create policy exp_upd on expenses for update to authenticated
  using (has_perm('finance.manage') or has_perm('finance.approve') or (created_by = auth.uid() and approval_status in ('draft','rejected')));
create policy exp_del on expenses for delete to authenticated using (approval_status = 'draft' and (created_by = auth.uid() or has_perm('finance.manage')));

drop policy if exists fcl_read on financial_closures;
drop policy if exists fcl_del on financial_closures;
create policy fcl_read on financial_closures for select to authenticated using (has_perm('finance.view'));
create policy fcl_del on financial_closures for delete to authenticated using (has_perm('finance.approve'));

-- Overview of every project and course with financial records (finance.view only, via finance_position).
create or replace function public.finance_overview()
returns table(scope text, id uuid, code text, name text, project_id uuid, approved_budget numeric, committed numeric, actual numeric, remaining numeric,
              variance numeric, pending_count bigint, unpaid_amount numeric, utilization numeric, budget_status text, closed boolean)
language sql stable security definer set search_path = public as $$
  select 'project', p.id, p.project_code, p.project_name, p.id, f.approved_budget, f.committed, f.actual, f.remaining, f.variance, f.pending_count,
         f.unpaid_amount, f.utilization, f.budget_status, exists(select 1 from financial_closures x where x.project_id = p.id)
    from projects p cross join lateral finance_position(p.id, null, null) f
   where p.deleted_at is null and (exists(select 1 from budgets b where b.project_id = p.id) or exists(select 1 from expenses e where e.project_id = p.id)
         or exists(select 1 from financial_commitments c where c.project_id = p.id))
  union all
  select 'course', c.id, c.course_code, c.name, c.project_id, f.approved_budget, f.committed, f.actual, f.remaining, f.variance, f.pending_count,
         f.unpaid_amount, f.utilization, f.budget_status, exists(select 1 from financial_closures x where x.course_id = c.id)
    from courses c cross join lateral finance_position(null, c.id, null) f
   where c.deleted_at is null and (exists(select 1 from budgets b where b.course_id = c.id) or exists(select 1 from expenses e where e.course_id = c.id)
         or exists(select 1 from financial_commitments x where x.course_id = c.id))
$$;
revoke execute on function public.finance_overview() from anon;

-- Spend by cost category for a period (approved expenses, SAR).
create or replace function public.spend_by_category(p_from date default null, p_to date default null, p_project uuid default null)
returns table(category text, name_ar text, actual numeric, expenses bigint)
language sql stable security definer set search_path = public as $$
  select e.category, cc.name_ar, sum(e.amount_sar), count(*)
    from expenses e join cost_categories cc on cc.code = e.category
   where e.approval_status = 'approved' and has_perm('finance.view')
     and (p_from is null or e.expense_date >= p_from) and (p_to is null or e.expense_date <= p_to)
     and (p_project is null or e.project_id = p_project)
   group by e.category, cc.name_ar, cc.sort_order order by cc.sort_order
$$;
revoke execute on function public.spend_by_category(date, date, uuid) from anon;
