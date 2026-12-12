-- 0010: contract value masked like the budget, approval delegation (backup approver),
-- effective permissions, client error log, executive summary gated by permissions.
create temp table u10 as select
  pg_temp.mk_user('dir10@t', 'trainer', 'ops_director', 'OPS') dir,
  pg_temp.mk_user('own10@t', 'trainer', 'task_owner', 'LOG') own,
  pg_temp.mk_user('pm10@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('fin10@t', 'trainer', 'finance', 'FIN') fin,
  pg_temp.mk_user('field10@t', 'trainer', null, null) field,
  (select id from profiles where role = 'admin' limit 1) adm;
grant all on u10 to authenticated;

-- ---------------------------------------------------------------- contract value
select pg_temp.as_user((select pm from u10));
select pg_temp.expect_error($$insert into projects(project_name, contract_value) values ('مشروع بقيمة', 1000)$$, 'قيمة العقد');
select pg_temp.as_user((select adm from u10));
insert into projects(project_name, contract_value, status, start_date, project_manager_user_id)
  values ('مشروع الإدارة', 250000, 'active', (now() at time zone 'Asia/Riyadh')::date, (select pm from u10));
select pg_temp.as_user((select fin from u10));
select pg_temp.check((select contract_value from projects_v where project_name = 'مشروع الإدارة') = 250000, 'finance sees the contract value');
select pg_temp.as_user((select pm from u10));
select pg_temp.expect_error($$update projects set contract_value = 1 where project_name = 'مشروع الإدارة'$$, 'قيمة العقد');
select pg_temp.as_user((select own from u10));
select pg_temp.expect_error($$select contract_value from projects$$, 'permission denied');
select pg_temp.as_user((select adm from u10));
select pg_temp.check((select contract_value from projects_v where project_name = 'مشروع الإدارة') = 250000, 'admin sees the contract value');

-- ---------------------------------------------------------------- delegation
select pg_temp.as_user((select own from u10));
select pg_temp.check(not has_perm('finance.approve'), 'task owner cannot approve finance by default');
select pg_temp.expect_error($$insert into approval_delegations(delegator_id, delegate_id, starts_on, ends_on, reason)
  values ((select fin from u10), (select own from u10), current_date, current_date + 5, 'إجازة')$$, '');

select pg_temp.as_user((select fin from u10));
select pg_temp.expect_error($$insert into approval_delegations(delegate_id, starts_on, ends_on, reason)
  values ((select field from u10), current_date, current_date + 5, 'إجازة')$$, 'دور تشغيلي');
select pg_temp.expect_error($$insert into approval_delegations(delegate_id, starts_on, ends_on, reason)
  values ((select own from u10), current_date, current_date + 200, 'إجازة')$$, '');
insert into approval_delegations(delegate_id, starts_on, ends_on, reason)
  values ((select own from u10), (now() at time zone 'Asia/Riyadh')::date, (now() at time zone 'Asia/Riyadh')::date + 5, 'إجازة سنوية');
select pg_temp.expect_error($$update approval_delegations set ends_on = ends_on + 1 where reason = 'إجازة سنوية'$$, 'لا يمكن تعديل');

select pg_temp.as_user((select own from u10));
select pg_temp.check(has_perm('finance.approve'), 'delegate can approve while delegation is active');
select pg_temp.check(not has_perm('finance.manage'), 'only approval permissions are delegated');
select pg_temp.check('finance.approve' = any(my_permissions()), 'my_permissions includes delegated approval');
select pg_temp.check((select count(*) from notifications where user_id = (select own from u10) and kind = 'ops_delegation') = 1, 'delegate notified');
update approval_delegations set revoked = true where reason = 'إجازة سنوية';
select pg_temp.check(has_perm('finance.approve'), 'delegate cannot revoke it');
select pg_temp.check((select count(*) from approval_delegations_v where is_active) = 1, 'delegate sees the active delegation');

select pg_temp.as_user((select fin from u10));
update approval_delegations set revoked = true where reason = 'إجازة سنوية';
select pg_temp.as_user((select own from u10));
select pg_temp.check(not has_perm('finance.approve'), 'revoked delegation stops at once');

-- future delegation is not active yet
select pg_temp.as_user((select dir from u10));
insert into approval_delegations(delegate_id, starts_on, ends_on, reason)
  values ((select pm from u10), (now() at time zone 'Asia/Riyadh')::date + 10, (now() at time zone 'Asia/Riyadh')::date + 12, 'سفر عمل');
select pg_temp.as_user((select pm from u10));
select pg_temp.check(not has_perm('projects.approve'), 'future delegation not active yet');

-- ---------------------------------------------------------------- client errors
select pg_temp.as_user((select own from u10));
insert into client_errors(message, path) select 'خطأ ' || g, '/ops' from generate_series(1, 35) g;
select pg_temp.check((select count(*) from client_errors) = 0, 'users cannot read the error log');
select pg_temp.as_user((select adm from u10));
select pg_temp.check((select count(*) from client_errors where user_id = (select own from u10)) = 30, 'error log throttled to 30 per 10 minutes');

-- ---------------------------------------------------------------- executive summary
select pg_temp.as_user((select own from u10));
select pg_temp.expect_error($$select executive_summary(current_date - 30, current_date)$$, 'صلاحية التقارير');
select pg_temp.as_user((select pm from u10));
select pg_temp.check(executive_summary(current_date - 30, current_date)->'safety' is not null, 'project manager sees safety');
select pg_temp.as_user((select field from u10));
select pg_temp.expect_error($$select executive_summary(current_date - 30, current_date)$$, 'صلاحية التقارير');
select pg_temp.as_user((select fin from u10));
select pg_temp.check(executive_summary(current_date - 30, current_date) ?& array['delivery','satisfaction','instructors','pipeline','finance','quality'], 'finance: all non-safety sections');
select pg_temp.check(executive_summary(current_date - 30, current_date)->'safety' = 'null'::jsonb, 'finance: no safety section');
select pg_temp.check((executive_summary(current_date - 30, current_date)->'finance'->>'contracts_won')::numeric >= 250000, 'contracts won counted');
select pg_temp.check(exists(select 1 from jsonb_array_elements(executive_summary(current_date - 30, current_date)->'finance'->'by_project') x
  where x->>'name' = 'مشروع الإدارة' and (x->>'margin')::numeric = 250000), 'project margin = contract − spent − committed');
select pg_temp.as_user((select dir from u10));
select pg_temp.expect_error($$select executive_summary(current_date, current_date - 1)$$, 'فترة صحيحة');
select pg_temp.check((executive_summary(current_date - 30, current_date)->'period'->>'working_days')::int between 20 and 24, 'working days Sunday–Thursday');
