-- Deliverables: approval needs projects.approve and is never self-approval.
create temp table u2 as select
  pg_temp.mk_user('pm2@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('dir@t', 'trainer', 'ops_director', 'OPS') dir;
grant all on u2 to authenticated;
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select id::text from profiles where role = 'admin' limit 1), false);
insert into projects(project_name, status, project_manager_user_id) values ('مشروع اختبار المخرجات', 'planning', (select pm from u2));
select pg_temp.as_user((select pm from u2));
insert into project_deliverables(project_id, title, status) select id, 'تقرير ختامي', 'submitted' from projects where project_name = 'مشروع اختبار المخرجات';
insert into project_deliverables(project_id, title, status) select id, 'مخرج المدير', 'pending' from projects where project_name = 'مشروع اختبار المخرجات';
select pg_temp.check((select submitted_by from project_deliverables where title = 'تقرير ختامي') = (select pm from u2), 'submitter recorded');
select pg_temp.expect_error($$update project_deliverables set status = 'approved' where title = 'تقرير ختامي'$$, 'صلاحية الاعتماد');
select pg_temp.as_user((select dir from u2));
update project_deliverables set status = 'submitted' where title = 'مخرج المدير';
select pg_temp.expect_error($$update project_deliverables set status = 'approved' where title = 'مخرج المدير'$$, 'بنفسك');
update project_deliverables set status = 'approved' where title = 'تقرير ختامي';
select pg_temp.check((select approved_by from project_deliverables where title = 'تقرير ختامي') = (select dir from u2), 'director approved PM deliverable');
select pg_temp.as_service();

-- Task approval: completing a task that needs approval leaves it pending; only tasks.approve holders, never the assignee.
select set_config('request.jwt.claim.sub', (select id::text from profiles where role = 'admin' limit 1), false);
insert into tasks(title, workstream, project_id, assignee_user_id, requires_approval)
select 'مهمة تحتاج اعتماد', 'delivery', id, (select pm from u2), true from projects where project_name = 'مشروع اختبار المخرجات';
insert into tasks(title, workstream, project_id, assignee_user_id, requires_approval)
select 'مهمة المدير', 'delivery', id, (select dir from u2), true from projects where project_name = 'مشروع اختبار المخرجات';
select pg_temp.as_user((select pm from u2));
update tasks set status = 'completed' where title = 'مهمة تحتاج اعتماد';
select pg_temp.check((select approval_status from tasks where title = 'مهمة تحتاج اعتماد') = 'pending', 'completion awaits approval');
select pg_temp.expect_error($$update tasks set approval_status = 'approved' where title = 'مهمة تحتاج اعتماد'$$, 'صلاحية الاعتماد');
select pg_temp.as_user((select dir from u2));
update tasks set status = 'completed' where title = 'مهمة المدير';
select pg_temp.expect_error($$update tasks set approval_status = 'approved' where title = 'مهمة المدير'$$, 'مسندة إليك');
update tasks set approval_status = 'rejected', status_reason = 'ينقصه التوقيع' where title = 'مهمة تحتاج اعتماد';
select pg_temp.check((select status from tasks where title = 'مهمة تحتاج اعتماد') = 'in_progress', 'rejection reopens the task');
update tasks set status = 'completed' where title = 'مهمة تحتاج اعتماد';
update tasks set approval_status = 'approved' where title = 'مهمة تحتاج اعتماد';
select pg_temp.check((select approval_status from tasks where title = 'مهمة تحتاج اعتماد') = 'approved', 'director approved the task');
select pg_temp.as_service();
-- soft delete needs tasks.delete
select pg_temp.as_user((select pm from u2));
select pg_temp.expect_error($$update tasks set deleted_at = now() where title = 'مهمة تحتاج اعتماد'$$, 'صلاحية الحذف');
select pg_temp.as_service();
