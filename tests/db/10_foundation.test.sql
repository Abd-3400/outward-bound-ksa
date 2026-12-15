-- Phase 1: reference data, permissions, no privilege escalation, membership history.
select pg_temp.check((select count(*) from departments where is_active) = 20, 'operations structure: office + 5 directorates + 14 sections');
select pg_temp.check((select count(*) from departments where kind = 'directorate' and is_active) = 5, '5 directorates');
select pg_temp.check(not exists(select 1 from departments where kind = 'section' and is_active and parent_id is null), 'every section has a directorate');
select pg_temp.check(not exists(select 1 from departments where code in ('FIN','PROC') and is_active), 'finance and procurement live upstream');
select pg_temp.check((select count(*) from roles where is_system) = 10, '10 system roles (with upper management)');
select pg_temp.check((select count(*) from task_templates where applies_to = 'course') >= 70, 'course templates seeded');
select pg_temp.check(not exists(select 1 from clients) and not exists(select 1 from projects), 'no fake clients/projects in seed');

create temp table u as select
  pg_temp.mk_user('admin@t', 'admin') a,
  pg_temp.mk_user('pm@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('dm@t', 'trainer', 'department_manager', 'LOG') dm,
  pg_temp.mk_user('own@t', 'trainer', 'task_owner', 'LOG') own,
  pg_temp.mk_user('viewer@t', 'trainer', 'viewer') v,
  pg_temp.mk_user('none@t', 'trainer') none;
grant select on u to authenticated;

-- legacy admin is a full ops admin
select pg_temp.as_user((select a from u));
select pg_temp.check(has_perm('roles.manage') and has_perm('finance.approve'), 'admin has every permission');
-- user with no ops role sees no clients and cannot create
select pg_temp.as_user((select none from u));
select pg_temp.check(not has_ops_access(), 'no ops access without role');
select pg_temp.expect_error($$insert into clients(name) values ('عميل')$$, 'row-level security');
-- department manager cannot grant system_admin (privilege escalation)
select pg_temp.as_service();
insert into role_permissions(role_id, permission_key) select id, 'users.manage' from roles where key = 'department_manager';
select pg_temp.as_user((select dm from u));
select pg_temp.expect_error(format($$update profiles set ops_role_id = (select id from roles where key='system_admin') where id = %L$$, (select own from u)), 'صلاحيات لا تملكها');
select pg_temp.expect_error(format($$update profiles set role = 'admin' where id = %L$$, (select own from u)), 'للمدير فقط');
-- allowed: assign a role whose permissions they hold, recorded in membership history
update profiles set ops_role_id = (select id from roles where key = 'task_owner'), job_title_id = (select id from job_titles where name_ar = 'منسق لوجستي')
 where id = (select v from u);
select pg_temp.as_service();
select pg_temp.check((select count(*) from membership_history where user_id = (select v from u) and field in ('ops_role_id','job_title_id')) = 2, 'membership history recorded');
select pg_temp.check(exists(select 1 from audit_log where entity = 'role_permissions'), 'permission change audited');
-- viewer cannot edit departments
select pg_temp.as_user((select pm from u));
select pg_temp.expect_error($$insert into departments(code, name_ar, name_en, kind) values ('X','س','X','directorate')$$, 'row-level security');
