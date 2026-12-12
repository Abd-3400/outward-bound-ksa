-- The project budget is readable only by finance.view holders.
create temp table u3 as select
  pg_temp.mk_user('dm3@t', 'trainer', 'department_manager', 'LOG') dm,
  pg_temp.mk_user('fin3@t', 'trainer', 'finance', 'FIN') fin,
  pg_temp.mk_user('out3@t', 'trainer', 'task_owner', 'SAFE') outsider;
grant all on u3 to authenticated;
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select id::text from profiles where role = 'admin' limit 1), false);
insert into projects(project_name, budget_amount) values ('مشروع الميزانية', 125000);
insert into tasks(title, workstream, project_id, department_id)
select 'مهمة لوجستية', 'delivery', id, (select id from departments where code = 'LOG') from projects where project_name = 'مشروع الميزانية';
select pg_temp.as_user((select dm from u3));
select pg_temp.check((select count(*) from projects_v where project_name = 'مشروع الميزانية') = 1, 'dept manager sees the project through its tasks');
select pg_temp.check((select budget_amount from projects_v where project_name = 'مشروع الميزانية') is null, 'budget hidden without finance.view');
select pg_temp.expect_error($$select budget_amount from projects$$, 'permission denied');
select pg_temp.as_user((select fin from u3));
select pg_temp.check((select budget_amount from projects_v where project_name = 'مشروع الميزانية') = 125000, 'finance sees the budget');
select pg_temp.as_user((select outsider from u3));
select pg_temp.check((select count(*) from projects_v where project_name = 'مشروع الميزانية') = 0, 'unrelated user does not see the project in the view');
select pg_temp.as_service();
select pg_temp.as_user((select id from profiles where email = 'pm2@t'));
select pg_temp.expect_error($$insert into projects(project_name, budget_amount) values ('مشروع بميزانية', 10)$$, 'إدارة المالية');
insert into projects(project_name) values ('مشروع بلا ميزانية');
select pg_temp.as_user((select fin from u3));
select pg_temp.check((select count(*) from projects_v where project_name = 'مشروع بلا ميزانية') = 1, 'finance sees all projects');
select pg_temp.as_service();
