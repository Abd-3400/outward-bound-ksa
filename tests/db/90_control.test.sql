-- Phase 7: control summary respects permissions (22, 23), notification rules + scan (due soon, overdue, course approaching,
-- weekly, recurring), saved views, attachments visibility and type/size checks, rate limiting, import log.
create temp table u9 as select
  pg_temp.mk_user('dir9@t', 'trainer', 'ops_director', 'OPS') dir,
  pg_temp.mk_user('own9@t', 'trainer', 'task_owner', 'LOG') own,
  pg_temp.mk_user('pm9@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('fin9@t', 'trainer', 'finance', 'FIN') fin,
  pg_temp.mk_user('field9@t', 'trainer', null, null) field,
  (select id from profiles where role = 'admin' limit 1) adm;
grant all on u9 to authenticated;

-- control summary: sections follow permissions
select pg_temp.as_user((select own from u9));
select pg_temp.check(not (ops_control_summary() ? 'finance') and not (ops_control_summary() ? 'safety') and ops_control_summary() ? 'internal', 'task owner: no finance/safety sections');
select pg_temp.as_user((select fin from u9));
select pg_temp.check(ops_control_summary() ? 'finance' and (ops_control_summary()->'finance') ? 'approved_budget', 'finance user sees budgets vs actual');
select pg_temp.as_user((select dir from u9));
select pg_temp.check(ops_control_summary() ?& array['safety','finance','development','internal'], 'director sees all sections');
select pg_temp.as_user((select field from u9));
select pg_temp.check(ops_control_summary() = '{}'::jsonb, 'no ops access, empty summary');

-- notification scan
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select adm::text from u9), false);
insert into projects(project_name, project_manager_user_id) values ('مشروع التنبيهات', (select pm from u9));
insert into programs(project_id, name) select id, 'برنامج التنبيهات' from projects where project_name = 'مشروع التنبيهات';
insert into courses(name, program_id, start_date, days, lifecycle_status, trainer_id)
  select 'كورس التنبيهات', id, (now() at time zone 'Asia/Riyadh')::date + 3, 2, 'preparation', (select own from u9) from programs where name = 'برنامج التنبيهات';
insert into tasks(title, workstream, project_id, assignee_user_id, due_date, department_id)
  select 'مهمة قريبة', 'delivery', id, (select own from u9), (now() at time zone 'Asia/Riyadh')::date + 1, (select id from departments where code = 'LOG') from projects where project_name = 'مشروع التنبيهات';
insert into tasks(title, workstream, project_id, assignee_user_id, due_date, start_date)
  select 'مهمة متأخرة', 'delivery', id, (select own from u9), (now() at time zone 'Asia/Riyadh')::date - 2, (now() at time zone 'Asia/Riyadh')::date - 9 from projects where project_name = 'مشروع التنبيهات';
set session_replication_role = replica;  -- bypass the touch trigger to simulate a stale task
update tasks set last_update = now() - interval '10 days' where title = 'مهمة متأخرة';
set session_replication_role = origin;

select pg_temp.as_user((select own from u9));
select pg_temp.expect_error($$select run_notification_scan()$$, 'صلاحية الإعدادات');
update notification_rules set enabled = false where key = 'task_overdue';
select pg_temp.check((select enabled from notification_rules where key = 'task_overdue'), 'non-admin cannot change rules');
select pg_temp.as_service();
create temp table s9 as select run_notification_scan(true) r;
select pg_temp.check(exists(select 1 from notifications where user_id = (select own from u9) and kind = 'ops_due_soon' and title like '%مهمة قريبة'), 'due soon notified');
select pg_temp.check(exists(select 1 from notifications where user_id = (select own from u9) and kind = 'ops_overdue' and title like '%مهمة متأخرة'), 'overdue notified');
select pg_temp.check(exists(select 1 from notifications where user_id = (select own from u9) and kind = 'ops_course_soon'), 'course approaching → trainer');
select pg_temp.check(exists(select 1 from notifications where user_id = (select pm from u9) and kind = 'ops_course_soon'), 'course approaching → project manager');
select pg_temp.check(exists(select 1 from notifications where user_id = (select pm from u9) and kind = 'ops_weekly'), 'weekly update reminder (forced)');
select pg_temp.check((select (last_run_at is not null) from notification_rules where key = 'task_overdue'), 'rule run recorded');
-- idempotent on the same day
create temp table c9 as select count(*) n from notifications;
select run_notification_scan(true);
select pg_temp.check((select count(*) from notifications) = (select n from c9), 'scan is idempotent per day');
-- a disabled rule produces nothing
update notification_rules set enabled = false where key = 'task_due_soon';
delete from notifications where kind = 'ops_due_soon';
select run_notification_scan(true);
select pg_temp.check(not exists(select 1 from notifications where kind = 'ops_due_soon'), 'disabled rule silent');
update notification_rules set enabled = true where key = 'task_due_soon';
select pg_temp.check((select count(*) from notification_rules where channel <> 'in_app') = 0, 'in-app only');

-- saved views
select pg_temp.as_user((select own from u9));
insert into saved_views(page, name, filters) values ('tasks', 'متأخراتي', '{"overdue": true, "mine": true}');
insert into saved_views(page, name, filters, is_shared) values ('tasks', 'المستودع', '{"department": "LOG"}', true);
select pg_temp.as_user((select pm from u9));
select pg_temp.check((select count(*) from saved_views where page = 'tasks') = 1, 'only shared views of others are visible');
update saved_views set name = 'x';
select pg_temp.check((select count(*) from saved_views where name = 'x') = 0, 'cannot edit others views');
select pg_temp.as_user((select field from u9));
select pg_temp.expect_error($$insert into saved_views(page, name) values ('tasks', 'v') returning id$$, 'row-level security');

-- attachments
select pg_temp.as_user((select own from u9));
create temp table t9 as select id from tasks where title = 'مهمة قريبة';
grant all on t9 to authenticated;
insert into attachments(entity_type, entity_id, file_name, mime_type, size_bytes, storage_path)
  select 'task', id, 'قائمة.pdf', 'application/pdf', 2048, 'task/' || id || '/a-list.pdf' from t9;
select pg_temp.expect_error($$insert into attachments(entity_type, entity_id, file_name, mime_type, size_bytes, storage_path) select 'task', id, 'x.exe', 'application/x-msdownload', 10, 'task/' || id || '/x.exe' from t9$$, 'check');
select pg_temp.expect_error($$insert into attachments(entity_type, entity_id, file_name, mime_type, size_bytes, storage_path) select 'task', id, 'big.pdf', 'application/pdf', 20000000, 'task/' || id || '/big.pdf' from t9$$, 'check');
select pg_temp.expect_error($$insert into attachments(entity_type, entity_id, file_name, mime_type, size_bytes, storage_path) select 'task', id, 'p.pdf', 'application/pdf', 10, 'project/' || id || '/p.pdf' from t9$$, 'check');
select pg_temp.check(attachment_path_ok('task/' || (select id from t9) || '/a-list.pdf'), 'storage path allowed for a visible task');
select pg_temp.as_user((select fin from u9));
select pg_temp.check((select count(*) from attachments where entity_id = (select id from t9)) = 0, 'attachment hidden when the task is hidden');
select pg_temp.check(not attachment_path_ok('task/' || (select id from t9) || '/a-list.pdf'), 'storage path refused for a hidden task');
select pg_temp.expect_error($$insert into attachments(entity_type, entity_id, file_name, mime_type, size_bytes, storage_path) select 'task', id, 'n.pdf', 'application/pdf', 10, 'task/' || id || '/n.pdf' from t9 returning id$$, 'row-level security');

-- rate limiting
select pg_temp.expect_error($$select rate_limit_hit('x', 1, 60)$$, 'permission denied');
select pg_temp.as_service();
select pg_temp.check(rate_limit_hit('t9', 2, 60) and rate_limit_hit('t9', 2, 60) and not rate_limit_hit('t9', 2, 60), 'third hit in window refused');

-- import log
select pg_temp.as_user((select dir from u9));
insert into import_logs(entity, file_name, total_rows, inserted, skipped) values ('suppliers', 'suppliers.xlsx', 3, 2, 1);
select pg_temp.as_user((select own from u9));
select pg_temp.check((select count(*) from import_logs) = 0, 'import logs private to importer');
