-- 0011: operations organisation — a directorate sees its sections, a section sees only itself,
-- the office sees everything; upper management reads numbers without finance.
create temp table u11 as select
  pg_temp.mk_user('dirins@t', 'trainer', 'department_manager', 'INS') dir_ins,
  pg_temp.mk_user('headq@t', 'trainer', 'department_manager', 'INSTR_Q') head_q,
  pg_temp.mk_user('opsoff@t', 'trainer', 'department_manager', 'OPS') office,
  pg_temp.mk_user('upper@t', 'trainer', 'upper_management', null) upper;
grant all on u11 to authenticated;

select pg_temp.as_service();
insert into tasks(title, workstream, department_id, status)
values ('تجديد شهادات الإسعاف', 'internal_task', (select id from departments where code = 'INSTR_Q'), 'planned'),
       ('توزيع المدربين على دفعة يناير', 'internal_task', (select id from departments where code = 'INSTR'), 'planned'),
       ('حجز الحافلات', 'internal_task', (select id from departments where code = 'LOG'), 'planned');

select pg_temp.as_user((select dir_ins from u11));
select pg_temp.check((select count(*) from tasks where title in ('تجديد شهادات الإسعاف','توزيع المدربين على دفعة يناير')) = 2, 'directorate sees both of its sections');
select pg_temp.check(not exists(select 1 from tasks where title = 'حجز الحافلات'), 'directorate does not see another directorate');

select pg_temp.as_user((select head_q from u11));
select pg_temp.check(exists(select 1 from tasks where title = 'تجديد شهادات الإسعاف'), 'section sees its own work');
select pg_temp.check(not exists(select 1 from tasks where title = 'توزيع المدربين على دفعة يناير'), 'section does not see a sibling section');

select pg_temp.as_user((select office from u11));
select pg_temp.check((select count(*) from tasks where title in ('تجديد شهادات الإسعاف','توزيع المدربين على دفعة يناير','حجز الحافلات')) = 3, 'operations office sees every directorate');

select pg_temp.as_user((select upper from u11));
select pg_temp.check(has_perm('projects.create') and has_perm('reports.view') and not has_perm('finance.view'), 'upper management files requests and reads numbers, no finance');
insert into projects(project_name, requesting_entity, program_type, planned_participants, planned_cohorts, preferred_city, start_date, end_date)
values ('طلب تشغيل تجريبي', 'جهة تجريبية', 'قيادة', 48, 3, 'الرياض', '2027-02-01', '2027-04-30');
select pg_temp.check((select client_name = 'جهة تجريبية' and planned_participants = 48 from projects_v where project_name = 'طلب تشغيل تجريبي'), 'operating request carries its numbers');

-- the tree holds two levels
select pg_temp.as_service();
select pg_temp.expect_error($$insert into departments(code, name_ar, name_en, kind) values ('ORPHAN','قسم بلا إدارة','Orphan','section')$$, 'يتبع إدارة');
select pg_temp.expect_error($$insert into departments(code, name_ar, name_en, kind, parent_id) values ('DEEP','قسم فرعي','Deep','section', (select id from departments where code = 'INSTR'))$$, 'يتبع إدارة فقط');
