-- Phase 6 acceptance: development initiative with linked tasks (19), recurring task → next occurrence (20),
-- meeting with decisions and follow-up tasks (21), internal requests, issues, change requests, SOPs, permissions (22).
create temp table u8 as select
  pg_temp.mk_user('dir8@t', 'trainer', 'ops_director', 'OPS') dir,
  pg_temp.mk_user('dir8b@t', 'trainer', 'ops_director', 'OPS') dir2,
  pg_temp.mk_user('dm8@t', 'trainer', 'department_manager', 'LOG') dm,
  pg_temp.mk_user('own8@t', 'trainer', 'task_owner', 'LOG') own,
  pg_temp.mk_user('pm8@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('qa8@t', 'trainer', 'quality_auditor', 'QUAL') qa,
  pg_temp.mk_user('fin8@t', 'trainer', 'finance', 'FIN') fin,
  pg_temp.mk_user('field8@t', 'trainer', null, null) field;
grant all on u8 to authenticated;
create temp table d8 as select (select id from departments where code = 'LOG') log, (select id from departments where code = 'OPS') ops;
grant all on d8 to authenticated;

-- ---------------------------------------------------------------- 19: development initiative with linked tasks
select pg_temp.as_user((select dm from u8));
select pg_temp.expect_error($$insert into development_initiatives(title, development_area) values ('ليست صلاحيتي', 'PROCESS') returning id$$, 'row-level security');
select pg_temp.as_user((select dir from u8));
insert into development_initiatives(title, development_area, objective, owner_user_id, department_id, start_date, target_date, priority)
values ('توحيد إجراءات التجهيز', 'PROCESS', 'إجراء موحد لتجهيز الكورسات', (select own from u8), (select log from d8), date '2031-01-01', date '2031-03-01', 'high')
returning initiative_code;
create temp table i8 as select id from development_initiatives where title = 'توحيد إجراءات التجهيز';
grant all on i8 to authenticated;
select pg_temp.check((select initiative_code like 'DI-%' and status = 'backlog' from development_initiatives where id = (select id from i8)), 'initiative coded');
insert into tasks(title, workstream, development_initiative_id, department_id, assignee_user_id, weight)
values ('مسودة الإجراء', 'internal_development', (select id from i8), (select log from d8), (select own from u8), 1),
       ('مراجعة الإجراء', 'internal_development', (select id from i8), (select log from d8), (select own from u8), 3);
select pg_temp.expect_error($$insert into tasks(title, workstream, development_initiative_id, project_id) select 'خطأ', 'internal_development', (select id from i8), id from projects limit 1$$, '');
insert into development_deliverables(initiative_id, title, acceptance_criteria) values ((select id from i8), 'وثيقة SOP التجهيز', 'معتمدة من مدير العمليات');
select pg_temp.check((select task_count = 2 and open_tasks = 2 and deliverables = 1 and progress = 0 from initiatives_v where id = (select id from i8)), 'initiative rollup');

-- the owner reports progress but cannot restructure
select pg_temp.as_user((select own from u8));
select pg_temp.check((select count(*) from development_initiatives where id = (select id from i8)) = 1, 'owner sees initiative');
update development_initiatives set status = 'in_progress' where id = (select id from i8);
select pg_temp.expect_error($$update development_initiatives set target_date = date '2031-12-01' where id = (select id from i8)$$, 'الحالة والتقدم');
select pg_temp.expect_error($$update development_initiatives set status = 'blocked' where id = (select id from i8)$$, '');
update tasks set status = 'completed', progress_percent = 100 where title = 'مسودة الإجراء';
select pg_temp.check((select progress from initiatives_v where id = (select id from i8)) = 25, 'weighted progress from tasks');
select pg_temp.expect_error($$update development_initiatives set status = 'completed', outcome = 'تم' where id = (select id from i8)$$, 'مهمة مفتوحة');
update tasks set status = 'completed', progress_percent = 100 where title = 'مراجعة الإجراء';
update development_deliverables set status = 'submitted', evidence_note = 'مرفوع' where initiative_id = (select id from i8);
select pg_temp.expect_error($$update development_deliverables set status = 'approved' where initiative_id = (select id from i8)$$, 'صلاحية إدارة التطوير');
select pg_temp.expect_error($$update development_initiatives set status = 'completed', outcome = 'تم' where id = (select id from i8)$$, 'مخرج غير معتمد');
select pg_temp.as_user((select dir from u8));
update development_deliverables set status = 'approved' where initiative_id = (select id from i8);
select pg_temp.as_user((select own from u8));
select pg_temp.expect_error($$update development_initiatives set status = 'completed' where id = (select id from i8)$$, 'النتيجة');
update development_initiatives set status = 'completed', outcome = 'اعتماد الإجراء الموحد' where id = (select id from i8);
select pg_temp.check((select status = 'completed' and progress_percent = 100 and completed_at is not null from development_initiatives where id = (select id from i8)), 'initiative completed');
-- a finance user without development rights does not see it
select pg_temp.as_user((select fin from u8));
select pg_temp.check((select count(*) from development_initiatives where id = (select id from i8)) = 0, 'initiative hidden without permission');
select pg_temp.check((select count(*) from tasks where development_initiative_id = (select id from i8)) = 0, 'initiative tasks hidden without permission');
-- development approver cannot approve their own submission
select pg_temp.as_user((select dir from u8));
insert into development_deliverables(initiative_id, title) values ((select id from i8), 'تقرير الأثر');
update development_deliverables set status = 'submitted' where title = 'تقرير الأثر';
select pg_temp.expect_error($$update development_deliverables set status = 'approved' where title = 'تقرير الأثر'$$, 'بنفسك');

-- ---------------------------------------------------------------- 20: recurring internal task
select pg_temp.as_user((select own from u8));
select pg_temp.expect_error($$insert into recurring_task_rules(title, frequency, start_date, department_id) values ('x', 'weekly', current_date, (select log from d8)) returning id$$, 'row-level security');
select pg_temp.expect_error($$select generate_recurring_tasks()$$, 'صلاحية');
select pg_temp.as_user((select dm from u8));
insert into recurring_task_rules(title, frequency, interval_count, start_date, lead_days, department_id, assignee_user_id)
values ('جرد المستودع الشهري', 'monthly', 1, current_date + 3, 7, (select log from d8), (select own from u8)) returning id;
create temp table r8 as select id from recurring_task_rules where title = 'جرد المستودع الشهري';
grant all on r8 to authenticated;
select pg_temp.check((select next_due = current_date + 3 and generated_count = 0 from recurring_rules_v where id = (select id from r8)), 'next due = start');
select pg_temp.check(generate_recurring_tasks((select id from r8)) = 1, 'one occurrence generated within lead window');
select pg_temp.check(generate_recurring_tasks((select id from r8)) = 0, 'generation is idempotent');
select pg_temp.check((select count(*) = 1 and min(workstream) = 'internal_task' and min(due_date) = current_date + 3 from tasks where recurring_rule_id = (select id from r8)), 'recurring task created');
select pg_temp.check((select next_due = (current_date + 3 + interval '1 month')::date from recurring_rules_v where id = (select id from r8)), 'next occurrence advanced by a month');
select pg_temp.as_service();
select pg_temp.check(exists(select 1 from notifications where user_id = (select own from u8) and kind = 'ops_recurring'), 'assignee notified');
select pg_temp.as_user((select dm from u8));
-- completing the occurrence creates the next one
select pg_temp.as_user((select own from u8));
update tasks set status = 'completed', progress_percent = 100 where recurring_rule_id = (select id from r8);
select pg_temp.as_user((select dm from u8));
select pg_temp.check((select count(*) from tasks where recurring_rule_id = (select id from r8)) = 2, 'next due task generated on completion');
select pg_temp.check((select max(due_date) from tasks where recurring_rule_id = (select id from r8)) = (current_date + 3 + interval '1 month')::date, 'next task due a month later');
-- weekly every 2 weeks, catch up with an explicit horizon
insert into recurring_task_rules(title, frequency, interval_count, start_date, end_date, lead_days, department_id)
values ('فحص المركبات', 'weekly', 2, date '2030-01-07', date '2030-02-28', 0, (select log from d8));
select pg_temp.check(generate_recurring_tasks((select id from recurring_task_rules where title = 'فحص المركبات'), date '2030-12-31') = 4, 'bi-weekly occurrences until end date');
-- the department manager sees the department's recurring tasks; another department does not
select pg_temp.as_user((select qa from u8));
select pg_temp.check((select count(*) from recurring_task_rules where id = (select id from r8)) = 0, 'rule hidden from other department');

-- ---------------------------------------------------------------- 21: meeting, decisions, follow-up tasks
select pg_temp.as_user((select dm from u8));
insert into meetings(title, meeting_type, meeting_date, department_id, agenda) values ('اجتماع التشغيل الأسبوعي', 'weekly_ops', now(), (select log from d8), 'الجاهزية');
create temp table m8 as select id from meetings where title = 'اجتماع التشغيل الأسبوعي';
grant all on m8 to authenticated;
select pg_temp.expect_error($$update meetings set status = 'held' where id = (select id from m8)$$, '');
update meetings set status = 'held', minutes = 'نوقشت جاهزية الكورسات' where id = (select id from m8);
insert into meeting_actions(meeting_id, action_title, owner_user_id, due_date) values ((select id from m8), 'تحديث قائمة المعدات', (select own from u8), current_date + 5);
select pg_temp.as_service();
select pg_temp.check(exists(select 1 from notifications where user_id = (select own from u8) and kind = 'ops_meeting_action'), 'action owner notified');
select pg_temp.as_user((select dm from u8));
create temp table t8 as select meeting_action_to_task((select id from meeting_actions where action_title = 'تحديث قائمة المعدات')) id;
grant all on t8 to authenticated;
select pg_temp.check((select workstream = 'internal_task' and assignee_user_id = (select own from u8) and due_date = current_date + 5 and department_id = (select log from d8)
  from tasks where id = (select id from t8)), 'action converted to task');
select pg_temp.check(meeting_action_to_task((select id from meeting_actions where action_title = 'تحديث قائمة المعدات')) = (select id from t8), 'conversion idempotent');
-- decision raised from the meeting
insert into decisions(title, related_entity_type, related_entity_id, decision_owner_user_id) values ('اعتماد مورد بديل للخيام', 'meeting', (select id from m8), (select dir from u8));
create temp table dc8 as select id from decisions where title = 'اعتماد مورد بديل للخيام';
grant all on dc8 to authenticated;
select pg_temp.check((select decision_code like 'D-%' and status = 'pending' from decisions where id = (select id from dc8)), 'decision pending');
select pg_temp.as_service();
select pg_temp.check(exists(select 1 from notifications where user_id = (select dir from u8) and kind = 'ops_decision'), 'decision owner notified');
select pg_temp.as_user((select dm from u8));
select pg_temp.expect_error($$update decisions set status = 'approved', decision = 'نعم', rationale = 'x' where id = (select id from dc8)$$, 'صاحب القرار');
select pg_temp.as_user((select dir from u8));
select pg_temp.expect_error($$update decisions set status = 'approved' where id = (select id from dc8)$$, 'المبرر');
update decisions set status = 'approved', decision = 'اعتماد المورد البديل', rationale = 'تأخر المورد الحالي' where id = (select id from dc8);
select pg_temp.expect_error($$update decisions set decision = 'تعديل' where id = (select id from dc8)$$, 'لا يُعدَّل');
select pg_temp.as_service();
select pg_temp.check(exists(select 1 from notifications where user_id = (select dm from u8) and kind = 'ops_decision' and title like 'صدر القرار%'), 'requester told of decision');
select pg_temp.as_user((select dir from u8));
-- completing the task closes the action
select pg_temp.as_user((select own from u8));
update tasks set status = 'completed', progress_percent = 100 where id = (select id from t8);
select pg_temp.check((select status from meeting_actions where task_id = (select id from t8)) = 'done', 'action closed with its task');
-- a field user without ops access sees no meetings or decisions
select pg_temp.as_user((select field from u8));
select pg_temp.check((select count(*) from meetings) + (select count(*) from decisions) = 0, 'no ops access, no meetings');

-- ---------------------------------------------------------------- internal requests
select pg_temp.as_user((select qa from u8));
insert into internal_requests(title, request_type, responsible_department_id, priority) values ('توفير جهاز GPS للتقييم', 'support', (select log from d8), 'high');
create temp table ir8 as select id from internal_requests where title = 'توفير جهاز GPS للتقييم';
grant all on ir8 to authenticated;
select pg_temp.check((select request_code like 'IR-%' and status = 'new' and requesting_department_id = (select id from departments where code = 'QUAL') from internal_requests where id = (select id from ir8)), 'request coded and scoped');
update internal_requests set description = 'للرحلة القادمة' where id = (select id from ir8);
select pg_temp.expect_error($$update internal_requests set status = 'completed', resolution = 'x' where id = (select id from ir8)$$, 'للقسم المسؤول');
select pg_temp.as_user((select own from u8));   -- same department as responsible, no internal.manage
select pg_temp.check((select count(*) from internal_requests where id = (select id from ir8)) = 1, 'responsible department sees request');
update internal_requests set status = 'accepted', responsible_user_id = (select own from u8) where id = (select id from ir8);
select pg_temp.as_user((select qa from u8));
select pg_temp.expect_error($$update internal_requests set description = 'تعديل' where id = (select id from ir8)$$, 'قيد المعالجة');
select pg_temp.as_user((select own from u8));
select pg_temp.expect_error($$update internal_requests set status = 'completed' where id = (select id from ir8)$$, 'نتيجة');
update internal_requests set status = 'completed', resolution = 'سُلّم الجهاز' where id = (select id from ir8);
select pg_temp.as_service();
select pg_temp.check(exists(select 1 from notifications where user_id = (select qa from u8) and kind = 'ops_request' and title like 'تحديث طلبك%'), 'requester notified');
select pg_temp.as_user((select own from u8));
select pg_temp.as_user((select fin from u8));
select pg_temp.check((select count(*) from internal_requests where id = (select id from ir8)) = 0, 'unrelated department cannot see request');

-- ---------------------------------------------------------------- issues and change requests
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select dir::text from u8), false);
insert into projects(project_name, project_manager_user_id) values ('مشروع المرحلة 6', (select pm from u8));
create temp table p8 as select id from projects where project_name = 'مشروع المرحلة 6';
grant all on p8 to authenticated;
select pg_temp.as_user((select pm from u8));
insert into issues(title, severity, project_id, owner_user_id) values ('تأخر تأكيد الموقع', 'high', (select id from p8), (select own from u8));
select pg_temp.expect_error($$update issues set status = 'resolved' where title = 'تأخر تأكيد الموقع'$$, 'طريقة حل');
update issues set status = 'escalated' where title = 'تأخر تأكيد الموقع';
select pg_temp.as_service();
select pg_temp.check(exists(select 1 from notifications where user_id = (select dir from u8) and kind = 'ops_issue'), 'escalation notifies decision makers');
select pg_temp.as_user((select pm from u8));
update issues set status = 'resolved', resolution = 'تم تأكيد الموقع البديل' where title = 'تأخر تأكيد الموقع';
select pg_temp.check((select resolved_at is not null and issue_code like 'ISS-%' from issues where title = 'تأخر تأكيد الموقع'), 'issue resolved');
insert into change_requests(project_id, requested_change, reason, impact_budget) values ((select id from p8), 'زيادة عدد المشاركين إلى 40', 'طلب العميل', 12000);
update change_requests set approval_status = 'submitted' where project_id = (select id from p8);
select pg_temp.expect_error($$update change_requests set approval_status = 'approved', decision_notes = 'ok' where project_id = (select id from p8)$$, '');
select pg_temp.as_user((select dir from u8));
select pg_temp.expect_error($$update change_requests set approval_status = 'approved' where project_id = (select id from p8)$$, 'ملاحظات القرار');
update change_requests set approval_status = 'approved', decision_notes = 'معتمد مع زيادة الميزانية' where project_id = (select id from p8);
select pg_temp.check((select approval_status = 'approved' and approved_by = (select dir from u8) and change_code like 'CR-%' from change_requests where project_id = (select id from p8)), 'change request approved');
select pg_temp.expect_error($$update change_requests set impact_budget = 1 where project_id = (select id from p8)$$, 'لا يُعدَّل');
update change_requests set approval_status = 'implemented' where project_id = (select id from p8);

-- ---------------------------------------------------------------- SOP register
select pg_temp.as_user((select dir from u8));
insert into sop_documents(title, category, owner_department_id, review_date, initiative_id) values ('إجراء تجهيز الكورس', 'operations', (select log from d8), current_date - 1, (select id from i8));
select pg_temp.expect_error($$update sop_documents set status = 'approved' where title = 'إجراء تجهيز الكورس'$$, 'أعددته بنفسك');
select pg_temp.as_user((select qa from u8));
select pg_temp.expect_error($$update sop_documents set status = 'published' where title = 'إجراء تجهيز الكورس'$$, 'بعد اعتماده');
update sop_documents set status = 'approved' where title = 'إجراء تجهيز الكورس';
update sop_documents set status = 'published' where title = 'إجراء تجهيز الكورس';
select pg_temp.check((select review_overdue and effective_date = current_date and document_code like 'SOP-%' from sop_register_v where title = 'إجراء تجهيز الكورس'), 'SOP published, review overdue flagged');
select pg_temp.as_user((select dir from u8));
select pg_temp.expect_error($$update sop_documents set summary = 'تغيير' where title = 'إجراء تجهيز الكورس'$$, 'إصدارًا جديدًا');
insert into sop_documents(title, version, supersedes_id) select 'إجراء تجهيز الكورس', '2.0', id from sop_documents where title = 'إجراء تجهيز الكورس';
select pg_temp.as_user((select qa from u8));
update sop_documents set status = 'approved' where version = '2.0';
update sop_documents set status = 'published' where version = '2.0';
select pg_temp.check((select status from sop_documents where title = 'إجراء تجهيز الكورس' and version = '1.0') = 'obsolete', 'old version obsolete');
select pg_temp.as_user((select fin from u8));
select pg_temp.check((select count(*) from sop_documents where status = 'published') >= 1, 'published SOPs visible to ops users');

-- audit trail written
select pg_temp.as_service();
select pg_temp.check((select count(distinct entity) from audit_log where entity in ('development_initiatives','decisions','meetings','internal_requests','change_requests')) = 5, 'audit trail on internal tables');
