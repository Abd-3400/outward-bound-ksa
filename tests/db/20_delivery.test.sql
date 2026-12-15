-- Phase 2 acceptance: client → project → programs → courses → generated tasks → task center rules.
create temp table u as select
  pg_temp.mk_user('pm@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('dm@t', 'trainer', 'department_manager', 'LOG') dm,
  pg_temp.mk_user('own@t', 'trainer', 'task_owner', 'LOG') own,
  pg_temp.mk_user('other@t', 'trainer', 'task_owner', 'FIN') other;
grant select on u to authenticated;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

select pg_temp.as_user((select pm from u));
-- 1. client + project with unique codes
with x as (insert into clients(name, contact_person) values ('جهة تجريبية', 'منسق الجهة') returning id) insert into ids select 'client', id from x;
with x as (insert into projects(client_id, project_name, start_date, end_date, project_manager_user_id)
  values ((select v from ids where k='client'), 'مشروع تجريبي', '2027-03-01', '2027-06-30', (select pm from u)) returning id) insert into ids select 'project', id from x;
select pg_temp.check((select project_code ~ '^P-\d{4}$' from projects where id = (select v from ids where k='project')), 'project code generated');
select pg_temp.expect_error($$insert into clients(name) values ('جهة تجريبية')$$, 'duplicate');
-- 2. several programs; 3. several courses per program
with x as (insert into programs(project_id, name) values ((select v from ids where k='project'), 'برنامج القيادة') returning id) insert into ids select 'prog1', id from x;
with x as (insert into programs(project_id, name) values ((select v from ids where k='project'), 'برنامج العمل الجماعي') returning id) insert into ids select 'prog2', id from x;
with x as (insert into courses(name, program_id, start_date, days, cohort_name) values ('دفعة 1', (select v from ids where k='prog1'), '2027-04-10', 3, 'A') returning id) insert into ids select 'c1', id from x;
with x as (insert into courses(name, program_id, start_date, days, cohort_name) values ('دفعة 2', (select v from ids where k='prog1'), '2027-05-10', 4, 'B') returning id) insert into ids select 'c2', id from x;
with x as (insert into courses(name, program_id, start_date, days) values ('دفعة أولى', (select v from ids where k='prog2'), '2027-05-20', 7) returning id) insert into ids select 'c3', id from x;
select pg_temp.check((select count(*) from courses where project_id = (select v from ids where k='project')) = 3, 'courses inherit project from program');
select pg_temp.check((select count(distinct course_code) from courses where project_id = (select v from ids where k='project')) = 3, 'course codes unique');
-- 4. generate template tasks, no duplicates on second run
select pg_temp.check(generate_tasks(p_course => (select v from ids where k='c1')) = (select count(*) from task_templates where template_set = 'standard' and applies_to = 'course' and active) and (select count(*) from task_templates where template_set = 'standard' and applies_to = 'course' and active) >= 60, 'tasks generated for course 1 (every active template)');
select pg_temp.check(generate_tasks(p_course => (select v from ids where k='c1')) = 0, 'second generation creates no duplicates');
select generate_tasks(p_course => (select v from ids where k='c2'));
select pg_temp.check(generate_tasks(p_project => (select v from ids where k='project')) = (select count(*) from task_templates where template_set = 'standard' and applies_to = 'project' and active), 'project-level tasks generated');
select pg_temp.check((select count(*) from tasks where course_id = (select v from ids where k='c1') and due_date = '2027-03-20') > 0, 'due dates relative to course start');
select pg_temp.check((select count(*) from task_checklist_items ci join tasks t on t.id = ci.task_id where t.course_id = (select v from ids where k='c1')) > 0, 'checklists copied');
-- RACI: exactly one accountable per task
select pg_temp.check(not exists(select task_id from task_assignments where assignment_type='accountable' group by task_id having count(*) > 1), 'single accountable');
select pg_temp.check((select count(*) from tasks t where t.project_id = (select v from ids where k='project')
   and not exists(select 1 from task_assignments a where a.task_id = t.id and a.assignment_type = 'accountable')) = 0, 'every task has an accountable');
-- 5/6. task center sees everything for the PM; filters by department / course / status
select pg_temp.check((select count(*) from tasks_v where project_id = (select v from ids where k='project')) =
                     (select count(*) from tasks where project_id = (select v from ids where k='project')), 'all tasks visible in task center');
select pg_temp.check((select count(*) from tasks_v where department_name = 'قسم النقل' and course_id = (select v from ids where k='c1')) = 7, 'filter by department + course');
-- assign a logistics task to the owner
update tasks set assignee_user_id = (select own from u) where id = (select id from tasks where course_id = (select v from ids where k='c1') and title = 'تأكيد الحجوزات');
insert into ids select 'task', id from tasks where course_id = (select v from ids where k='c1') and title = 'تأكيد الحجوزات';

-- 22/23. permissions at the database level
select pg_temp.as_user((select other from u));
select pg_temp.check((select count(*) from tasks_v) = 0, 'unrelated task owner sees no tasks');
select pg_temp.check((select count(*) from projects) = 0, 'unrelated user sees no projects');
create or replace function pg_temp.upd_count(t uuid) returns int language plpgsql as $f$
declare n int; begin update tasks set status = 'completed' where id = t; get diagnostics n = row_count; return n; end $f$;
select pg_temp.check(pg_temp.upd_count((select v from ids where k='task')) = 0, 'unrelated user cannot update the task');
select pg_temp.as_user((select own from u));
select pg_temp.check((select count(*) from tasks_v) = 1, 'task owner sees only own task');
select pg_temp.check((select count(*) from projects) = 1, 'task owner sees the project of own task');
select pg_temp.check((select count(*) from clients) = 0, 'task owner cannot read clients');
select pg_temp.expect_error(format($$update tasks set due_date = '2030-01-01' where id = %L$$, (select v from ids where k='task')), 'الحالة والتقدم');
-- 7. update with reason → history
update tasks set status = 'blocked', blocker_description = 'المورد لم يؤكد', status_reason = 'انتظار المورد' where id = (select v from ids where k='task');
update tasks set status = 'in_progress', progress_percent = 40, status_reason = 'أكد المورد' where id = (select v from ids where k='task');
select pg_temp.check((select count(*) from task_history where task_id = (select v from ids where k='task') and field = 'status') = 2, 'status history recorded');
select pg_temp.check((select reason from task_history where task_id = (select v from ids where k='task') and field='status' order by id desc limit 1) = 'أكد المورد', 'reason kept');
select pg_temp.check((select blocker_description from tasks where id = (select v from ids where k='task')) is null, 'blocker cleared when unblocked');
select pg_temp.expect_error(format($$update tasks set status = 'blocked' where id = %L$$, (select v from ids where k='task')), 'tasks_blocked_reason');
insert into task_comments(task_id, comment) values ((select v from ids where k='task'), 'تم التواصل مع المورد');
update tasks set status = 'completed' where id = (select v from ids where k='task');
select pg_temp.check((select progress_percent = 100 and completed_at is not null from tasks where id = (select v from ids where k='task')), 'completion sets 100%');

-- department manager sees department tasks across courses, not others
select pg_temp.as_user((select dm from u));
select pg_temp.check((select count(*) from tasks_v) = 14 and (select bool_and(department_name = 'قسم النقل') from tasks_v), 'department view across courses');

-- 8. overdue derived from dates, not from a status
select pg_temp.as_service();
update tasks set due_date = current_date - 3, status = 'in_progress' where title = 'قائمة المعدات' and course_id = (select v from ids where k='c1');
select pg_temp.check((select is_overdue from tasks_v where title = 'قائمة المعدات' and course_id = (select v from ids where k='c1')), 'overdue derived');
select pg_temp.check(not (select is_overdue from tasks_v where id = (select v from ids where k='task')), 'completed task never overdue');
-- weighted progress
update tasks set weight = 1, progress_percent = 0, status = 'not_started' where project_id = (select v from ids where k='project');
update tasks set weight = 3, progress_percent = 100, status = 'completed' where id = (select v from ids where k='task');
select pg_temp.check(project_progress((select v from ids where k='project')) =
  round(300.0 / ((select count(*) from tasks where project_id = (select v from ids where k='project')) + 2), 1), 'weighted progress');
-- single owner rule, dependency cycles, template sync
select pg_temp.expect_error($$insert into tasks(title, workstream) values ('مهمة', 'delivery')$$, 'tasks_workstream_owner');
insert into tasks(title, workstream) values ('مهمة داخلية', 'internal_task');
insert into task_dependencies(predecessor_task_id, successor_task_id)
  select a.id, b.id from tasks a, tasks b where a.title = 'قائمة المعدات' and b.title = 'التحقق من الكميات' and a.course_id = b.course_id and a.course_id = (select v from ids where k='c1');
select pg_temp.expect_error($$insert into task_dependencies(predecessor_task_id, successor_task_id)
  select b.id, a.id from tasks a, tasks b where a.title = 'قائمة المعدات' and b.title = 'التحقق من الكميات' and a.course_id = b.course_id and a.course_id = (select v from ids where k='c1')$$, 'حلقة');
update task_templates set description = 'وصف محدث' where default_title = 'التحقق من الكميات';
select pg_temp.check((select version from task_templates where default_title = 'التحقق من الكميات') = 2, 'template version bumped');
select pg_temp.check((select count(*) from tasks where title = 'التحقق من الكميات' and description = 'وصف محدث') = 0, 'old tasks unchanged until explicit sync');
select pg_temp.as_user((select pm from u));
select pg_temp.expect_error($$select sync_template_tasks((select id from task_templates where default_title = 'التحقق من الكميات'))$$, 'غير مصرح');
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select id::text from profiles where role = 'admin' limit 1), false);
-- notification on assignment
select pg_temp.check(exists(select 1 from notifications where user_id = (select own from u) and kind = 'ops_task_assigned'), 'assignee notified');
select pg_temp.check(exists(select 1 from audit_log where entity = 'tasks' and details ? 'old'), 'task changes audited with old/new');

-- 17/18 (gates): GO needs a decision; a course closes only when done; the project closes only when everything is closed.
select pg_temp.as_service();
select pg_temp.expect_error(format($$update courses set lifecycle_status = 'go' where id = %L$$, (select v from ids where k='c3')), 'قرار GO');
select pg_temp.expect_error(format($$update courses set lifecycle_status = 'in_progress' where id = %L$$, (select v from ids where k='c3')), 'بعد قرار GO');
update courses set lifecycle_status = 'cancelled' where id = (select v from ids where k='c3');
update courses set lifecycle_status = 'closed' where id = (select v from ids where k='c3');
select pg_temp.check((select lifecycle_status from courses where id = (select v from ids where k='c3')) = 'closed', 'course closed while project stays open');
select pg_temp.check((select status from projects where id = (select v from ids where k='project')) <> 'completed', 'project still open');
select pg_temp.expect_error(format($$update courses set lifecycle_status = 'closed' where id = %L$$, (select v from ids where k='c1')), 'بعد اكتماله');
select pg_temp.expect_error(format($$update projects set status = 'completed' where id = %L$$, (select v from ids where k='project')), 'متطلبات الإغلاق');
-- finish everything, then the project can close
update courses set go_no_go_decision = 'go' where project_id = (select v from ids where k='project') and id <> (select v from ids where k='c3');
update courses set lifecycle_status = 'go' where project_id = (select v from ids where k='project') and id <> (select v from ids where k='c3');
update courses set lifecycle_status = 'in_progress' where project_id = (select v from ids where k='project') and id <> (select v from ids where k='c3');
update courses set lifecycle_status = 'completed' where project_id = (select v from ids where k='project') and id <> (select v from ids where k='c3');
update tasks set status = 'completed' where project_id = (select v from ids where k='project');
update courses set lifecycle_status = 'closed' where project_id = (select v from ids where k='project') and id <> (select v from ids where k='c3');
update projects set status = 'completed' where id = (select v from ids where k='project');
select pg_temp.check((select closed_at is not null from projects where id = (select v from ids where k='project')), 'project closed after requirements met');
