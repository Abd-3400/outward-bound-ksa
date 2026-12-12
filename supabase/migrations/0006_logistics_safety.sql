-- =====================================================================================================
-- OBKSA Operations — Phase 4: suppliers, site checks, logistics, assets & inventory, course equipment
-- allocations, maintenance, risk assessments, emergency plans, incidents (restricted), corrective
-- actions, lessons learned, quality checks.
-- Safe to re-run. Depends on 0001, 0003, 0004, 0005.
-- =====================================================================================================

-- ------------------------------------------------------------------ permissions (added once)
do $$
begin
  if not exists (select 1 from permissions where key = 'logistics.view') then
    insert into permissions(key, module, action, description, sort_order) values
      ('logistics.view','logistics','view','عرض اللوجستيات والمواقع',900),
      ('logistics.manage','logistics','manage','إدارة متطلبات اللوجستيات للكورسات',901),
      ('suppliers.manage','suppliers','manage','إدارة الموردين',905),
      ('assets.view','assets','view','عرض الأصول والمخزون والمعدات',910),
      ('assets.manage','assets','manage','إدارة الأصول والمخزون وصرف المعدات وإرجاعها والصيانة',911),
      ('quality.manage','quality','manage','فحوصات الجودة والدروس المستفادة',920)
    on conflict (key) do nothing;
    insert into role_permissions(role_id, permission_key)
    select r.id, p from roles r, unnest(case r.key
        when 'ops_director'       then array['logistics.view','logistics.manage','suppliers.manage','assets.view','assets.manage','quality.manage']
        when 'project_manager'    then array['logistics.view','logistics.manage','suppliers.manage','assets.view']
        when 'department_manager' then array['logistics.view','assets.view']
        when 'finance'            then array['logistics.view','suppliers.manage']
        when 'safety_officer'     then array['logistics.view','assets.view','quality.manage']
        when 'quality_auditor'    then array['logistics.view','assets.view','quality.manage']
        when 'viewer'             then array['logistics.view']
        else array[]::text[] end) p
    on conflict do nothing;
  end if;
  insert into role_permissions(role_id, permission_key)
  select r.id, p.key from roles r cross join permissions p where r.key = 'system_admin' on conflict do nothing;
end $$;

-- ------------------------------------------------------------------ shared helpers
-- Active users holding a permission (for notifications).
create or replace function public.users_with_perm(p text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select pr.id from profiles pr where pr.active and (pr.role = 'admin'
     or exists(select 1 from role_permissions rp where rp.role_id = pr.ops_role_id and rp.permission_key = p))
$$;
revoke execute on function public.users_with_perm(text) from anon, authenticated;

-- In-app notification to several users (nulls and duplicates ignored).
create or replace function public.notify_users(p_users uuid[], p_kind text, p_title text, p_body text, p_link text, p_key text)
returns void language sql security definer set search_path = public as $$
  insert into notifications(user_id, kind, title, body, link, dedupe_key)
  select distinct u, p_kind, p_title, p_body, p_link, p_key || ':' || u
    from unnest(p_users) u where u is not null
  on conflict (user_id, dedupe_key) do nothing
$$;
revoke execute on function public.notify_users(uuid[], text, text, text, text, text) from anon, authenticated;

create or replace function public.is_warehouse() returns boolean
language sql stable security definer set search_path = public as $$
  select has_role(array['admin','warehouse']::user_role[])
$$;

-- ------------------------------------------------------------------ suppliers
create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  supplier_code text unique,
  name text not null check (length(trim(name)) > 1),
  category text not null default 'other' check (category in ('transport','accommodation','catering','equipment','venue','medical','services','other')),
  contact_name text,
  phone text,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  tax_number text,
  payment_terms text,
  status text not null default 'active' check (status in ('active','inactive','blocked')),
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  deleted_at timestamptz
);
create unique index if not exists suppliers_name_uq on suppliers(lower(trim(name))) where deleted_at is null;

-- ------------------------------------------------------------------ site checks for a course
-- Other active courses booked on the same site during overlapping dates.
create or replace function public.site_conflicts(p_course uuid)
returns table(course_id uuid, course_code text, name text, start_date date, days int)
language sql stable security definer set search_path = public as $$
  select o.id, o.course_code, o.name, o.start_date, o.days
    from courses c join courses o on o.location_id = c.location_id and o.id <> c.id
   where c.id = p_course and c.location_id is not null and o.deleted_at is null
     and o.lifecycle_status not in ('cancelled','closed')
     and daterange(o.start_date, o.start_date + o.days, '[)') && daterange(c.start_date, c.start_date + c.days, '[)')
     and can_see_course(p_course)
$$;

-- ------------------------------------------------------------------ logistics requirements
create table if not exists logistics_requirements (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  category text not null check (category in ('transportation','accommodation','catering','water','venue','permits','other')),
  description text not null check (length(trim(description)) > 1),
  quantity numeric(12,2) check (quantity is null or quantity >= 0),
  unit text,
  supplier_id uuid references suppliers(id) on delete set null,
  responsible_department_id uuid references departments(id) on delete set null,
  responsible_role_id uuid references job_titles(id) on delete set null,
  responsible_user_id uuid references profiles(id) on delete set null,
  due_date date,
  status text not null default 'pending' check (status in ('pending','requested','confirmed','delivered','cancelled')),
  estimated_cost numeric(14,2) check (estimated_cost is null or estimated_cost >= 0),
  actual_cost numeric(14,2) check (actual_cost is null or actual_cost >= 0),
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create index if not exists logreq_course_idx on logistics_requirements(course_id);

-- non-managers (the responsible user) may only move status and notes
create or replace function public.logistics_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not has_perm('logistics.manage') then
    if (to_jsonb(new) - array['status','notes','actual_cost','updated_at','updated_by'])
       is distinct from (to_jsonb(old) - array['status','notes','actual_cost','updated_at','updated_by']) then
      raise exception 'يمكنك تحديث الحالة والملاحظات فقط';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists logistics_before on logistics_requirements;
create trigger logistics_before before update on logistics_requirements for each row execute function logistics_before();

-- ------------------------------------------------------------------ inventory = the field app's item catalogue
alter table items add column if not exists item_code text unique;
alter table items add column if not exists unit text not null default 'قطعة';
alter table items add column if not exists storage_location text;
alter table items add column if not exists updated_at timestamptz not null default now();
alter table items add column if not exists updated_by uuid references profiles(id);

-- ------------------------------------------------------------------ assets
create table if not exists assets (
  id uuid primary key default gen_random_uuid(),
  asset_code text unique,
  asset_name text not null check (length(trim(asset_name)) > 1),
  category text not null default 'other' check (category in ('climbing','camping','water','navigation','safety','vehicle','electronics','first_aid','other')),
  item_id uuid references items(id) on delete set null,
  serial_number text,
  purchase_date date,
  purchase_cost numeric(14,2) check (purchase_cost is null or purchase_cost >= 0),
  condition text not null default 'good' check (condition in ('new','good','fair','poor','damaged','retired')),
  storage_location text,
  maintenance_interval_days int check (maintenance_interval_days is null or maintenance_interval_days > 0),
  last_maintenance_date date,
  status text not null default 'available' check (status in ('available','allocated','maintenance','retired','lost')),
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  deleted_at timestamptz
);
create unique index if not exists assets_serial_uq on assets(serial_number) where serial_number is not null and deleted_at is null;

-- ------------------------------------------------------------------ course equipment allocations
create table if not exists course_equipment_allocations (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  asset_id uuid references assets(id) on delete restrict,
  inventory_item_id uuid references items(id) on delete restrict,
  quantity_required int not null default 1 check (quantity_required > 0),
  quantity_issued int not null default 0 check (quantity_issued >= 0),
  quantity_returned int not null default 0 check (quantity_returned >= 0),
  quantity_lost int not null default 0 check (quantity_lost >= 0),
  quantity_damaged int not null default 0 check (quantity_damaged >= 0),
  condition_before text check (condition_before is null or condition_before in ('new','good','fair','poor','damaged')),
  condition_after text check (condition_after is null or condition_after in ('new','good','fair','poor','damaged')),
  status text not null default 'planned' check (status in ('planned','issued','returned','cancelled')),
  issue_date timestamptz,
  return_date timestamptz,
  issued_by uuid references profiles(id),
  received_by uuid references profiles(id),
  returned_by uuid references profiles(id),
  stock_applied boolean not null default false,
  notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  constraint alloc_one_target check ((asset_id is null) <> (inventory_item_id is null)),
  constraint alloc_asset_qty check (asset_id is null or quantity_required = 1),
  constraint alloc_return_qty check (quantity_returned + quantity_lost + quantity_damaged <= greatest(quantity_issued, 0) or status <> 'returned')
);
create index if not exists alloc_course_idx on course_equipment_allocations(course_id);
create unique index if not exists alloc_asset_course_uq on course_equipment_allocations(course_id, asset_id) where asset_id is not null and status <> 'cancelled';
create unique index if not exists alloc_item_course_uq on course_equipment_allocations(course_id, inventory_item_id) where inventory_item_id is not null and status <> 'cancelled';

-- Allocations of the same asset on overlapping courses.
create or replace function public.asset_conflicts(p_asset uuid, p_course uuid)
returns table(course_id uuid, course_code text, name text, start_date date)
language sql stable security definer set search_path = public as $$
  select c2.id, c2.course_code, c2.name, c2.start_date
    from course_equipment_allocations a join courses c2 on c2.id = a.course_id
   where a.asset_id = p_asset and a.course_id <> p_course and a.status in ('planned','issued')
     and course_range(a.course_id) && course_range(p_course) and c2.deleted_at is null
$$;

-- Quantity of a catalogue item already planned/issued on overlapping courses (other than this one).
create or replace function public.item_committed(p_item uuid, p_course uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when a.status = 'issued' then a.quantity_issued else a.quantity_required end), 0)::int
    from course_equipment_allocations a
   where a.inventory_item_id = p_item and a.course_id <> p_course and a.status in ('planned','issued')
     and course_range(a.course_id) && course_range(p_course)
$$;

create or replace function public.allocation_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare a assets%rowtype; stock int;
begin
  if new.asset_id is not null then
    select * into a from assets where id = new.asset_id;
    if a.status in ('retired','lost') or a.deleted_at is not null then raise exception 'الأصل % غير متاح (%)', a.asset_code, a.status; end if;
    if new.status in ('planned','issued') and exists(select 1 from asset_conflicts(new.asset_id, new.course_id)) then
      raise exception 'الأصل % محجوز لكورس آخر في نفس الفترة', a.asset_code;
    end if;
    if tg_op = 'INSERT' and a.status = 'maintenance' then raise exception 'الأصل % في الصيانة', a.asset_code; end if;
  end if;
  if new.status = 'issued' and new.quantity_issued = 0 then new.quantity_issued := new.quantity_required; end if;
  if new.inventory_item_id is not null and new.status = 'issued' then
    select total_stock into stock from items where id = new.inventory_item_id;
    if new.quantity_issued + item_committed(new.inventory_item_id, new.course_id) > stock then
      raise exception 'الكمية المصروفة تتجاوز المخزون المتاح (% متاح)', greatest(stock - item_committed(new.inventory_item_id, new.course_id), 0);
    end if;
  end if;
  if new.status = 'issued' and (tg_op = 'INSERT' or old.status <> 'issued') then
    new.issue_date := coalesce(new.issue_date, now()); new.issued_by := coalesce(new.issued_by, auth.uid());
  end if;
  if new.status = 'returned' and (tg_op = 'INSERT' or old.status <> 'returned') then
    if new.quantity_issued = 0 then raise exception 'لا يمكن تسجيل إرجاع قبل الصرف'; end if;
    if new.quantity_returned + new.quantity_lost + new.quantity_damaged = 0 then
      new.quantity_returned := new.quantity_issued;
    end if;
    if new.quantity_returned + new.quantity_lost + new.quantity_damaged <> new.quantity_issued then
      raise exception 'المرتجع + المفقود + التالف يجب أن يساوي المصروف (%)', new.quantity_issued;
    end if;
    new.return_date := coalesce(new.return_date, now()); new.returned_by := coalesce(new.returned_by, auth.uid());
  end if;
  if tg_op = 'UPDATE' and old.status = 'returned' and new.status <> 'returned' then
    raise exception 'لا يمكن تغيير حالة توزيع مُرجَع';
  end if;
  return new;
end $$;
drop trigger if exists allocation_before on course_equipment_allocations;
create trigger allocation_before before insert or update on course_equipment_allocations for each row execute function allocation_before();

-- Keep asset status and stock in step with issue/return.
create or replace function public.allocation_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.asset_id is not null then
    if new.status = 'issued' then
      update assets set status = 'allocated' where id = new.asset_id and status = 'available';
    elsif new.status = 'returned' and (tg_op = 'INSERT' or old.status <> 'returned') then
      if new.quantity_lost > 0 then
        update assets set status = 'lost' where id = new.asset_id;
      elsif new.quantity_damaged > 0 or new.condition_after in ('poor','damaged') then
        update assets set status = 'maintenance', condition = coalesce(new.condition_after, 'damaged') where id = new.asset_id;
        insert into maintenance_records(asset_id, maintenance_type, description, scheduled_date, status)
        values (new.asset_id, 'corrective', 'بعد الإرجاع من الكورس: ' || coalesce(new.notes, 'تلف'), current_date, 'scheduled');
      else
        update assets set status = 'available', condition = coalesce(new.condition_after, condition) where id = new.asset_id;
      end if;
    elsif new.status = 'cancelled' then
      update assets set status = 'available' where id = new.asset_id and status = 'allocated'
         and not exists(select 1 from course_equipment_allocations x where x.asset_id = new.asset_id and x.status = 'issued' and x.id <> new.id);
    end if;
  end if;
  if new.inventory_item_id is not null and new.status = 'returned' and not new.stock_applied then
    update items set total_stock = greatest(total_stock - new.quantity_lost, 0) where id = new.inventory_item_id;
    update course_equipment_allocations set stock_applied = true where id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists allocation_after on course_equipment_allocations;
create trigger allocation_after after insert or update of status on course_equipment_allocations for each row execute function allocation_after();

-- ------------------------------------------------------------------ maintenance
create table if not exists maintenance_records (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references assets(id) on delete cascade,
  maintenance_type text not null default 'preventive' check (maintenance_type in ('preventive','corrective','inspection')),
  description text,
  scheduled_date date,
  completed_date date,
  cost numeric(14,2) check (cost is null or cost >= 0),
  supplier_id uuid references suppliers(id) on delete set null,
  status text not null default 'scheduled' check (status in ('scheduled','in_progress','completed','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create index if not exists maint_asset_idx on maintenance_records(asset_id);

create or replace function public.maintenance_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then
    update assets set last_maintenance_date = coalesce(new.completed_date, current_date),
                      status = case when status = 'maintenance' then 'available' else status end,
                      condition = case when condition in ('poor','damaged') then 'good' else condition end
     where id = new.asset_id;
  end if;
  return null;
end $$;
drop trigger if exists maintenance_after on maintenance_records;
create trigger maintenance_after after insert or update of status on maintenance_records for each row execute function maintenance_after();

create or replace function public.maintenance_before() returns trigger
language plpgsql as $$
begin
  if new.status = 'completed' and new.completed_date is null then new.completed_date := current_date; end if;
  return new;
end $$;
drop trigger if exists maintenance_before on maintenance_records;
create trigger maintenance_before before insert or update on maintenance_records for each row execute function maintenance_before();

-- ------------------------------------------------------------------ safety reference data
create table if not exists risk_categories (
  code text primary key, name_ar text not null, name_en text not null, sort_order int not null default 0, is_active boolean not null default true
);
insert into risk_categories(code, name_ar, name_en, sort_order) values
  ('ENV','بيئية وطقس','Environmental & weather',1),('ACT','نشاط وتقنية','Activity & technical',2),
  ('MED','طبية وصحية','Medical & health',3),('TRN','نقل ومواصلات','Transport',4),
  ('EQP','معدات','Equipment',5),('BEH','سلوكية وإشراف','Behaviour & supervision',6),
  ('SITE','موقع ومرافق','Site & facilities',7),('OTH','أخرى','Other',9)
on conflict (code) do nothing;

create table if not exists incident_types (
  code text primary key, name_ar text not null, name_en text not null, sort_order int not null default 0, is_active boolean not null default true
);
insert into incident_types(code, name_ar, name_en, sort_order) values
  ('INJURY','إصابة','Injury',1),('ILLNESS','مرض','Illness',2),('NEAR_MISS','حادث وشيك','Near miss',3),
  ('LOST','ضياع/انفصال مشارك','Lost / separated participant',4),('VEHICLE','حادث مركبة','Vehicle incident',5),
  ('EQUIPMENT','عطل أو فشل معدات','Equipment failure',6),('BEHAVIOUR','سلوك/انضباط','Behaviour',7),
  ('ENVIRONMENT','طقس/بيئة','Weather / environment',8),('PROPERTY','ضرر بممتلكات','Property damage',9),('OTHER','أخرى','Other',10)
on conflict (code) do nothing;

-- ------------------------------------------------------------------ risk assessments
create table if not exists risk_assessments (
  id uuid primary key default gen_random_uuid(),
  risk_code text unique,
  project_id uuid references projects(id) on delete cascade,
  program_id uuid references programs(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  site_id uuid references sites(id) on delete set null,
  activity_name text not null check (length(trim(activity_name)) > 1),
  hazard text not null check (length(trim(hazard)) > 1),
  risk_category text references risk_categories(code),
  likelihood int not null check (likelihood between 1 and 5),
  severity int not null check (severity between 1 and 5),
  risk_score int generated always as (likelihood * severity) stored,
  control_measures text,
  residual_likelihood int check (residual_likelihood between 1 and 5),
  residual_severity int check (residual_severity between 1 and 5),
  residual_score int generated always as (residual_likelihood * residual_severity) stored,
  responsible_role_id uuid references job_titles(id) on delete set null,
  responsible_user_id uuid references profiles(id) on delete set null,
  review_date date,
  status text not null default 'draft' check (status in ('draft','under_review','approved','closed')),
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id)
);
create index if not exists risk_course_idx on risk_assessments(course_id);
create index if not exists risk_project_idx on risk_assessments(project_id);

create or replace function public.risk_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.course_id is not null then
    select project_id, program_id, coalesce(new.site_id, location_id) into new.project_id, new.program_id, new.site_id from courses where id = new.course_id;
  end if;
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    if auth.uid() is not null and not has_perm('safety.manage') then raise exception 'اعتماد تقييم المخاطر يحتاج صلاحية السلامة'; end if;
    if auth.uid() is not null and auth.uid() = new.created_by then
      raise exception 'لا يمكن اعتماد تقييم مخاطر أعددته بنفسك';
    end if;
    if new.control_measures is null or length(trim(new.control_measures)) < 3 then raise exception 'أدخل إجراءات التحكم قبل الاعتماد'; end if;
    new.approved_by := auth.uid(); new.approved_at := now();
  elsif new.status in ('draft','under_review') then
    new.approved_by := null; new.approved_at := null;
  end if;
  return new;
end $$;
drop trigger if exists risk_before on risk_assessments;
create trigger risk_before before insert or update on risk_assessments for each row execute function risk_before();

-- ------------------------------------------------------------------ emergency plans
create table if not exists emergency_plans (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  site_id uuid references sites(id) on delete set null,
  plan_version int not null default 1,
  emergency_contacts text,
  nearest_hospital text,
  evacuation_procedure text,
  medical_response_plan text,
  communication_plan text,
  approval_status text not null default 'draft' check (approval_status in ('draft','submitted','approved','rejected','superseded')),
  rejection_reason text,
  approved_by uuid references profiles(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  unique (course_id, plan_version)
);

create or replace function public.emergency_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select coalesce(max(plan_version), 0) + 1 into new.plan_version from emergency_plans where course_id = new.course_id;
    if new.site_id is null then select location_id into new.site_id from courses where id = new.course_id; end if;
  end if;
  if tg_op = 'UPDATE' and old.approval_status = 'approved' and new.approval_status = 'approved'
     and (to_jsonb(new) - array['updated_at','updated_by']) is distinct from (to_jsonb(old) - array['updated_at','updated_by']) then
    raise exception 'الخطة المعتمدة لا تُعدَّل؛ أنشئ إصدارًا جديدًا';
  end if;
  if new.approval_status in ('approved','rejected') and (tg_op = 'INSERT' or old.approval_status <> new.approval_status) then
    if auth.uid() is not null and not has_perm('safety.manage') then raise exception 'اعتماد خطة الطوارئ يحتاج صلاحية السلامة'; end if;
    if auth.uid() is not null and auth.uid() = new.created_by then raise exception 'لا يمكن اعتماد خطة أعددتها بنفسك'; end if;
    if new.approval_status = 'approved' then
      if coalesce(trim(new.emergency_contacts), '') = '' or coalesce(trim(new.evacuation_procedure), '') = '' or coalesce(trim(new.medical_response_plan), '') = '' then
        raise exception 'أكمل جهات الطوارئ وإجراءات الإخلاء والاستجابة الطبية قبل الاعتماد';
      end if;
      new.approved_by := auth.uid(); new.approved_at := now();
    elsif coalesce(trim(new.rejection_reason), '') = '' then
      raise exception 'اذكر سبب الرفض';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists emergency_before on emergency_plans;
create trigger emergency_before before insert or update on emergency_plans for each row execute function emergency_before();

-- approving a new version supersedes older approved versions
create or replace function public.emergency_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.approval_status = 'approved' and (tg_op = 'INSERT' or old.approval_status <> 'approved') then
    update emergency_plans set approval_status = 'superseded' where course_id = new.course_id and id <> new.id and approval_status = 'approved';
  end if;
  return null;
end $$;
drop trigger if exists emergency_after on emergency_plans;
create trigger emergency_after after insert or update of approval_status on emergency_plans for each row execute function emergency_after();

-- ------------------------------------------------------------------ incidents (restricted)
create table if not exists incidents (
  id uuid primary key default gen_random_uuid(),
  incident_code text unique,
  project_id uuid references projects(id) on delete set null,
  course_id uuid references courses(id) on delete set null,
  site_id uuid references sites(id) on delete set null,
  incident_datetime timestamptz not null,
  location_detail text,
  incident_type text not null references incident_types(code),
  severity text not null check (severity in ('minor','moderate','major','critical')),
  description text not null check (length(trim(description)) > 4),
  immediate_action text,
  persons_involved text,
  reported_by uuid references profiles(id) default auth.uid(),
  responsible_role_id uuid references job_titles(id) on delete set null,
  responsible_user_id uuid references profiles(id) on delete set null,
  investigation_status text not null default 'reported' check (investigation_status in ('reported','under_investigation','action_required','closed')),
  root_cause text,
  corrective_action text,
  closure_notes text,
  closed_at timestamptz,
  closed_by uuid references profiles(id),
  restricted_access boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (incident_datetime <= now() + interval '1 day')
);
create index if not exists incidents_course_idx on incidents(course_id);
create index if not exists incidents_status_idx on incidents(investigation_status);

create or replace function public.can_see_incident(i uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from incidents x where x.id = i and (
     has_perm('incidents.view_restricted') or x.reported_by = auth.uid() or x.responsible_user_id = auth.uid()
     or (not x.restricted_access and has_perm('safety.view'))))
$$;

-- ------------------------------------------------------------------ corrective actions
create table if not exists corrective_actions (
  id uuid primary key default gen_random_uuid(),
  action_code text unique,
  source_type text not null check (source_type in ('incident','risk','inspection','audit','lesson','other')),
  source_id uuid,
  course_id uuid references courses(id) on delete set null,
  description text not null check (length(trim(description)) > 4),
  owner_role_id uuid references job_titles(id) on delete set null,
  owner_user_id uuid references profiles(id) on delete set null,
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','completed','verified','cancelled')),
  completion_notes text,
  effectiveness_check text,
  verified_by uuid references profiles(id),
  closed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (source_type in ('other','inspection','audit') or source_id is not null)
);
create index if not exists ca_source_idx on corrective_actions(source_type, source_id);
create index if not exists ca_owner_idx on corrective_actions(owner_user_id, status);

create or replace function public.can_see_action(a corrective_actions) returns boolean
language sql stable security definer set search_path = public as $$
  select a.owner_user_id = auth.uid() or a.created_by = auth.uid()
      or case when a.source_type = 'incident' then can_see_incident(a.source_id) else has_perm('safety.view') or has_perm('quality.manage') end
$$;

create or replace function public.corrective_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.source_type = 'incident' then
    select course_id into new.course_id from incidents where id = new.source_id;
    if not found then raise exception 'الحادث غير موجود'; end if;
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and not has_perm('safety.manage') and not has_perm('quality.manage') then
    -- the owner reports progress only
    if (to_jsonb(new) - array['status','completion_notes','updated_at','updated_by'])
       is distinct from (to_jsonb(old) - array['status','completion_notes','updated_at','updated_by']) then
      raise exception 'يمكن لصاحب الإجراء تحديث الحالة وملاحظات الإنجاز فقط';
    end if;
    if new.status in ('verified','cancelled') then raise exception 'التحقق من فعالية الإجراء لمسؤول السلامة أو الجودة'; end if;
  end if;
  if new.status = 'verified' and (tg_op = 'INSERT' or old.status <> 'verified') then
    if auth.uid() is not null and auth.uid() = new.owner_user_id then raise exception 'لا يمكن التحقق من إجراء مسند إليك'; end if;
    if coalesce(trim(new.effectiveness_check), '') = '' then raise exception 'سجّل نتيجة التحقق من الفعالية'; end if;
    new.verified_by := auth.uid(); new.closed_at := now();
  elsif new.status = 'cancelled' then
    new.closed_at := coalesce(new.closed_at, now());
  elsif new.status in ('open','in_progress','completed') then
    new.closed_at := null; new.verified_by := null;
  end if;
  return new;
end $$;
drop trigger if exists corrective_before on corrective_actions;
create trigger corrective_before before insert or update on corrective_actions for each row execute function corrective_before();

create or replace function public.corrective_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.owner_user_id is not null and (tg_op = 'INSERT' or old.owner_user_id is distinct from new.owner_user_id) then
    perform notify_users(array[new.owner_user_id], 'ops_corrective', 'إجراء تصحيحي مسند إليك: ' || new.action_code,
                         left(new.description, 200), '/ops/safety?tab=actions', 'ca:' || new.id);
  end if;
  return null;
end $$;
drop trigger if exists corrective_after on corrective_actions;
create trigger corrective_after after insert or update of owner_user_id on corrective_actions for each row execute function corrective_after();

-- incident rules: course/project linking, permissioned updates, closing gate, notifications
create or replace function public.incident_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.course_id is not null then
    select project_id, coalesce(new.site_id, location_id) into new.project_id, new.site_id from courses where id = new.course_id;
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and not has_perm('safety.manage') then
    raise exception 'تحديث الحادث لمسؤول السلامة';
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and old.restricted_access and not new.restricted_access and not has_perm('incidents.view_restricted') then
    raise exception 'رفع التقييد يحتاج صلاحية الحوادث المقيدة';
  end if;
  if new.investigation_status = 'closed' and (tg_op = 'INSERT' or old.investigation_status <> 'closed') then
    if coalesce(trim(new.root_cause), '') = '' or coalesce(trim(new.closure_notes), '') = '' then
      raise exception 'سجّل السبب الجذري وملاحظات الإغلاق قبل إغلاق الحادث';
    end if;
    if exists(select 1 from corrective_actions where source_type = 'incident' and source_id = new.id and status not in ('verified','cancelled')) then
      raise exception 'لا يمكن إغلاق الحادث قبل التحقق من كل الإجراءات التصحيحية';
    end if;
    new.closed_at := now(); new.closed_by := auth.uid();
  elsif new.investigation_status <> 'closed' then
    new.closed_at := null; new.closed_by := null;
  end if;
  if tg_op = 'INSERT' then new.reported_by := coalesce(auth.uid(), new.reported_by); end if;
  return new;
end $$;
drop trigger if exists incident_before on incidents;
create trigger incident_before before insert or update on incidents for each row execute function incident_before();

create or replace function public.incident_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare users uuid[];
begin
  select array_agg(u) into users from users_with_perm('incidents.view_restricted') u;
  if new.severity in ('major','critical') then
    users := users || (select array_agg(u) from users_with_perm('readiness.decide') u);
  end if;
  -- never reveal restricted details in the notification body
  perform notify_users(users, 'ops_incident', 'حادث جديد ' || new.incident_code || ' (' ||
      case new.severity when 'critical' then 'حرج' when 'major' then 'كبير' when 'moderate' then 'متوسط' else 'بسيط' end || ')',
      'سُجل حادث جديد ويحتاج متابعة', '/ops/incident?id=' || new.id, 'inc:' || new.id);
  return null;
end $$;
drop trigger if exists incident_after on incidents;
create trigger incident_after after insert on incidents for each row execute function incident_after();

-- ------------------------------------------------------------------ lessons learned & quality checks
create table if not exists lessons_learned (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  category text not null default 'operations' check (category in ('operations','safety','program','logistics','client','instructors','finance','other')),
  observation text not null check (length(trim(observation)) > 4),
  recommendation text,
  status text not null default 'new' check (status in ('new','reviewed','applied','rejected')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (project_id is not null or course_id is not null)
);
create table if not exists quality_checks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  check_type text not null default 'course_delivery' check (check_type in ('course_delivery','site','equipment','documentation','client_feedback','audit')),
  check_date date not null default current_date,
  score int check (score between 0 and 100),
  result text not null default 'pass' check (result in ('pass','minor_findings','major_findings','fail')),
  findings text,
  checked_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  created_by uuid references profiles(id) default auth.uid(), updated_by uuid references profiles(id),
  check (project_id is not null or course_id is not null),
  check (result in ('pass') or coalesce(trim(findings), '') <> '')
);
create or replace function public.course_link_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.course_id is not null then select project_id into new.project_id from courses where id = new.course_id; end if;
  return new;
end $$;
drop trigger if exists link_lessons on lessons_learned;
create trigger link_lessons before insert or update of course_id on lessons_learned for each row execute function course_link_project();
drop trigger if exists link_quality on quality_checks;
create trigger link_quality before insert or update of course_id on quality_checks for each row execute function course_link_project();

-- ------------------------------------------------------------------ codes
create or replace function public.ops_codes_phase4() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'suppliers' then
    if new.supplier_code is null then new.supplier_code := next_code('SUP'); end if;
  elsif tg_table_name = 'assets' then
    if new.asset_code is null then new.asset_code := next_code('A'); end if;
  elsif tg_table_name = 'items' then
    if new.item_code is null then new.item_code := next_code('INV'); end if;
  elsif tg_table_name = 'risk_assessments' then
    if new.risk_code is null then new.risk_code := next_code('R'); end if;
  elsif tg_table_name = 'incidents' then
    if new.incident_code is null then new.incident_code := next_code('INC'); end if;
  elsif tg_table_name = 'corrective_actions' then
    if new.action_code is null then new.action_code := next_code('CA'); end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['suppliers','assets','items','risk_assessments','incidents','corrective_actions'] loop
    execute format('drop trigger if exists codes4_%1$s on %1$s', t);
    execute format('create trigger codes4_%1$s before insert on %1$s for each row execute function ops_codes_phase4()', t);
  end loop;
end $$;
update items set item_code = next_code('INV') where item_code is null;

do $$
declare t text;
begin
  foreach t in array array['suppliers','logistics_requirements','items','assets','course_equipment_allocations','maintenance_records',
                           'risk_assessments','emergency_plans','incidents','corrective_actions','lessons_learned','quality_checks'] loop
    execute format('drop trigger if exists touch_%1$s on %1$s', t);
    execute format('create trigger touch_%1$s before update on %1$s for each row execute function touch_row()', t);
  end loop;
  foreach t in array array['suppliers','logistics_requirements','assets','course_equipment_allocations','maintenance_records',
                           'risk_assessments','emergency_plans','corrective_actions','lessons_learned','quality_checks'] loop
    execute format('drop trigger if exists audit_%1$s on %1$s', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$s for each row execute function audit_row()', t);
  end loop;
  foreach t in array array['suppliers','logistics_requirements','assets','course_equipment_allocations','maintenance_records','risk_categories',
                           'incident_types','risk_assessments','emergency_plans','incidents','corrective_actions','lessons_learned','quality_checks'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Incidents are audited by field name only (descriptions and persons involved are sensitive).
create or replace function public.audit_incident() returns trigger
language plpgsql security definer set search_path = public as $$
declare changed text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(k) into changed from jsonb_each(to_jsonb(new)) n(k, v)
     where k not in ('updated_at','updated_by') and v is distinct from to_jsonb(old)->k;
    if changed is null then return null; end if;
  end if;
  insert into audit_log(entity, entity_id, action, user_id, details)
  values ('incidents', coalesce(new.id, old.id)::text,
          lower(tg_op) || case when tg_op = 'UPDATE' then ':' || new.investigation_status else '' end, auth.uid(),
          jsonb_build_object('fields', coalesce(to_jsonb(changed), '[]'), 'code', coalesce(new.incident_code, old.incident_code),
                             'severity', coalesce(new.severity, old.severity), 'status', coalesce(new.investigation_status, old.investigation_status)));
  return null;
end $$;
drop trigger if exists audit_incidents on incidents;
create trigger audit_incidents after insert or update or delete on incidents for each row execute function audit_incident();

-- ------------------------------------------------------------------ views
create or replace view assets_v with (security_invoker = true) as
select a.*,
  case when a.maintenance_interval_days is null then null
       else coalesce(a.last_maintenance_date, a.purchase_date, a.created_at::date) + a.maintenance_interval_days end as next_maintenance_due,
  (a.maintenance_interval_days is not null and
   coalesce(a.last_maintenance_date, a.purchase_date, a.created_at::date) + a.maintenance_interval_days < current_date) as maintenance_overdue
from assets a where a.deleted_at is null;

create or replace view course_allocations_v with (security_invoker = true) as
select al.*,
  coalesce(a.asset_code, i.item_code) as code,
  coalesce(a.asset_name, i.name_ar) as name,
  case when al.asset_id is not null then 'asset' else 'item' end as kind,
  i.total_stock,
  case when al.inventory_item_id is not null
       then greatest(i.total_stock - item_committed(al.inventory_item_id, al.course_id), 0) end as available_qty,
  case when al.asset_id is not null then (select count(*) from asset_conflicts(al.asset_id, al.course_id))::int else 0 end as conflicts
from course_equipment_allocations al
left join assets a on a.id = al.asset_id
left join items i on i.id = al.inventory_item_id;

create or replace view risk_register_v with (security_invoker = true) as
select r.*,
  case when r.risk_score >= 15 then 'high' when r.risk_score >= 8 then 'medium' else 'low' end as risk_level,
  case when r.residual_score is null then null when r.residual_score >= 15 then 'high' when r.residual_score >= 8 then 'medium' else 'low' end as residual_level,
  c.course_code, c.name as course_name, (r.review_date is not null and r.review_date < current_date and r.status <> 'closed') as review_overdue
from risk_assessments r left join courses c on c.id = r.course_id;

-- Course operations summary for the course page and the dashboard.
create or replace view course_ops_summary_v with (security_invoker = true) as
select c.id as course_id,
  (select count(*) from logistics_requirements l where l.course_id = c.id and l.status not in ('delivered','cancelled','confirmed')) as logistics_open,
  (select count(*) from course_equipment_allocations a where a.course_id = c.id and a.status = 'planned') as equipment_planned,
  (select count(*) from course_equipment_allocations a where a.course_id = c.id and a.status = 'issued') as equipment_out,
  (select count(*) from risk_assessments r where r.course_id = c.id and r.status <> 'closed') as risks_open,
  (select count(*) from risk_assessments r where r.course_id = c.id and r.status <> 'closed' and r.risk_score >= 15) as risks_high,
  (select approval_status from emergency_plans e where e.course_id = c.id order by plan_version desc limit 1) as emergency_plan_status,
  (select count(*) from site_conflicts(c.id)) as site_conflicts
from courses c;

grant select on assets_v, course_allocations_v, risk_register_v, course_ops_summary_v to authenticated;
revoke all on assets_v, course_allocations_v, risk_register_v, course_ops_summary_v from anon;

-- ------------------------------------------------------------------ RLS
drop policy if exists sup_read on suppliers;
drop policy if exists sup_write on suppliers;
create policy sup_read on suppliers for select to authenticated using (deleted_at is null and has_ops_access() or has_perm('suppliers.manage'));
create policy sup_write on suppliers for all to authenticated using (has_perm('suppliers.manage')) with check (has_perm('suppliers.manage'));

drop policy if exists lr_read on logistics_requirements;
drop policy if exists lr_ins on logistics_requirements;
drop policy if exists lr_upd on logistics_requirements;
drop policy if exists lr_del on logistics_requirements;
create policy lr_read on logistics_requirements for select to authenticated
  using (responsible_user_id = auth.uid() or ((has_perm('logistics.view') or has_perm('logistics.manage')) and can_see_course(course_id)));
create policy lr_ins on logistics_requirements for insert to authenticated with check (has_perm('logistics.manage') and can_see_course(course_id));
create policy lr_upd on logistics_requirements for update to authenticated
  using ((has_perm('logistics.manage') and can_see_course(course_id)) or responsible_user_id = auth.uid());
create policy lr_del on logistics_requirements for delete to authenticated using (has_perm('logistics.manage') and can_see_course(course_id));

drop policy if exists items_ops_write on items;
create policy items_ops_write on items for all to authenticated using (has_perm('assets.manage')) with check (has_perm('assets.manage'));

drop policy if exists assets_read on assets;
drop policy if exists assets_write on assets;
create policy assets_read on assets for select to authenticated using (has_perm('assets.view') or has_perm('assets.manage') or is_warehouse());
create policy assets_write on assets for all to authenticated using (has_perm('assets.manage') or is_warehouse()) with check (has_perm('assets.manage') or is_warehouse());

drop policy if exists alloc_read on course_equipment_allocations;
drop policy if exists alloc_write on course_equipment_allocations;
create policy alloc_read on course_equipment_allocations for select to authenticated
  using (has_perm('assets.view') or has_perm('assets.manage') or is_warehouse() or can_see_course(course_id));
create policy alloc_write on course_equipment_allocations for all to authenticated
  using (has_perm('assets.manage') or is_warehouse() or (has_perm('logistics.manage') and can_see_course(course_id)))
  with check (has_perm('assets.manage') or is_warehouse() or (has_perm('logistics.manage') and can_see_course(course_id)));

drop policy if exists maint_read on maintenance_records;
drop policy if exists maint_write on maintenance_records;
create policy maint_read on maintenance_records for select to authenticated using (has_perm('assets.view') or has_perm('assets.manage') or is_warehouse());
create policy maint_write on maintenance_records for all to authenticated using (has_perm('assets.manage') or is_warehouse()) with check (has_perm('assets.manage') or is_warehouse());

drop policy if exists rcat_read on risk_categories;
drop policy if exists rcat_write on risk_categories;
create policy rcat_read on risk_categories for select to authenticated using (true);
create policy rcat_write on risk_categories for all to authenticated using (has_perm('safety.manage')) with check (has_perm('safety.manage'));
drop policy if exists itype_read on incident_types;
drop policy if exists itype_write on incident_types;
create policy itype_read on incident_types for select to authenticated using (true);
create policy itype_write on incident_types for all to authenticated using (has_perm('safety.manage')) with check (has_perm('safety.manage'));

drop policy if exists risk_read on risk_assessments;
drop policy if exists risk_write on risk_assessments;
create policy risk_read on risk_assessments for select to authenticated
  using (has_perm('safety.view') or has_perm('safety.manage') or responsible_user_id = auth.uid() or (course_id is not null and can_see_course(course_id)));
create policy risk_write on risk_assessments for all to authenticated using (has_perm('safety.manage')) with check (has_perm('safety.manage'));

drop policy if exists ep_read on emergency_plans;
drop policy if exists ep_write on emergency_plans;
create policy ep_read on emergency_plans for select to authenticated using (has_perm('safety.view') or has_perm('safety.manage') or can_see_course(course_id));
create policy ep_write on emergency_plans for all to authenticated using (has_perm('safety.manage')) with check (has_perm('safety.manage'));

drop policy if exists inc_read on incidents;
drop policy if exists inc_ins on incidents;
drop policy if exists inc_upd on incidents;
drop policy if exists inc_del on incidents;
-- evaluated on the row itself (a lookup by id cannot see a row being inserted with RETURNING)
create policy inc_read on incidents for select to authenticated using (
  has_perm('incidents.view_restricted') or reported_by = auth.uid() or responsible_user_id = auth.uid()
  or (not restricted_access and has_perm('safety.view')));
create policy inc_ins on incidents for insert to authenticated
  with check (has_ops_access() or (course_id is not null and is_course_staff(course_id)));
create policy inc_upd on incidents for update to authenticated using (has_perm('safety.manage') and (has_perm('incidents.view_restricted') or not restricted_access or reported_by = auth.uid() or responsible_user_id = auth.uid()));
-- incidents are never deleted (no delete policy)

drop policy if exists ca_read on corrective_actions;
drop policy if exists ca_ins on corrective_actions;
drop policy if exists ca_upd on corrective_actions;
drop policy if exists ca_del on corrective_actions;
create policy ca_read on corrective_actions for select to authenticated using (can_see_action(corrective_actions));
create policy ca_ins on corrective_actions for insert to authenticated
  with check ((has_perm('safety.manage') or has_perm('quality.manage')) and (source_type <> 'incident' or can_see_incident(source_id)));
create policy ca_upd on corrective_actions for update to authenticated
  using (((has_perm('safety.manage') or has_perm('quality.manage')) and can_see_action(corrective_actions)) or owner_user_id = auth.uid());
create policy ca_del on corrective_actions for delete to authenticated using (has_perm('safety.manage') and status = 'open');

drop policy if exists ll_read on lessons_learned;
drop policy if exists ll_ins on lessons_learned;
drop policy if exists ll_upd on lessons_learned;
create policy ll_read on lessons_learned for select to authenticated
  using (has_perm('quality.manage') or (course_id is not null and can_see_course(course_id)) or (project_id is not null and can_see_project(project_id)));
create policy ll_ins on lessons_learned for insert to authenticated
  with check (has_ops_access() and ((course_id is not null and can_see_course(course_id)) or (project_id is not null and can_see_project(project_id))));
create policy ll_upd on lessons_learned for update to authenticated using (has_perm('quality.manage') or created_by = auth.uid());

drop policy if exists qc_read on quality_checks;
drop policy if exists qc_write on quality_checks;
create policy qc_read on quality_checks for select to authenticated
  using (has_perm('quality.manage') or (course_id is not null and can_see_course(course_id)) or (project_id is not null and can_see_project(project_id)));
create policy qc_write on quality_checks for all to authenticated using (has_perm('quality.manage')) with check (has_perm('quality.manage'));

revoke execute on function public.site_conflicts(uuid), public.asset_conflicts(uuid, uuid), public.item_committed(uuid, uuid), public.can_see_incident(uuid) from anon;
