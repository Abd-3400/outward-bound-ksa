-- Phase 5 acceptance: budget + lines + approval (separation of duties), purchase request → commitment,
-- expenses and approval, figures without double counting, variance (tests 15, 16), budget alerts,
-- financial closure and the project/course closing gates (tests 17, 18), restricted visibility (23).
create temp table u7 as select
  pg_temp.mk_user('pm7@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('fin7@t', 'trainer', 'finance', 'FIN') fin,
  pg_temp.mk_user('fin7b@t', 'trainer', 'finance', 'FIN') fin2,
  pg_temp.mk_user('dir7@t', 'trainer', 'ops_director', 'OPS') dir,
  pg_temp.mk_user('own7@t', 'trainer', 'task_owner', 'LOG') own,
  pg_temp.mk_user('field7@t', 'trainer', null, null) field,
  (select id from profiles where role = 'admin' limit 1) adm;
grant all on u7 to authenticated;

select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select adm::text from u7), false);
insert into projects(project_name, project_manager_user_id) values ('مشروع المالية', (select pm from u7));
insert into programs(project_id, name) select id, 'برنامج المالية' from projects where project_name = 'مشروع المالية';
insert into courses(name, program_id, start_date, days, lifecycle_status) select 'كورس م1', id, date '2031-05-01', 3, 'preparation' from programs where name = 'برنامج المالية';
insert into courses(name, program_id, start_date, days, lifecycle_status) select 'كورس م2', id, date '2031-06-01', 3, 'preparation' from programs where name = 'برنامج المالية';
insert into suppliers(name, category) values ('مورد مالية 7', 'transport');
create temp table k7 as select (select id from projects where project_name = 'مشروع المالية') p, (select id from courses where name = 'كورس م1') c1,
  (select id from courses where name = 'كورس م2') c2, (select id from suppliers where name = 'مورد مالية 7') s;
grant all on k7 to authenticated;

-- budget with lines (finance), approval by a different finance user
select pg_temp.as_user((select fin from u7));
insert into budgets(title, course_id) values ('ميزانية كورس م1', (select c1 from k7));
create temp table b7 as select id from budgets where course_id = (select c1 from k7);
grant all on b7 to authenticated;
select pg_temp.check((select project_id = (select p from k7) and budget_code like 'B-%' and budget_version = 1 from budgets where id = (select id from b7)), 'budget scoped and coded');
select pg_temp.expect_error($$update budgets set status = 'submitted' where id = (select id from b7)$$, 'أضف بنود');
insert into budget_lines(budget_id, cost_category, description, planned_amount) values
  ((select id from b7), 'TRANSPORT', 'حافلات', 4000), ((select id from b7), 'CATERING', 'وجبات', 6000);
select pg_temp.check((select total_budget from budgets where id = (select id from b7)) = 10000, 'total maintained from lines');
update budgets set status = 'submitted' where id = (select id from b7);
select pg_temp.expect_error($$update budget_lines set planned_amount = 1 where budget_id = (select id from b7)$$, 'مقفلة');
select pg_temp.expect_error($$update budgets set status = 'approved' where id = (select id from b7)$$, 'بنفسك');
select pg_temp.as_user((select pm from u7));
update budgets set status = 'approved' where id = (select id from b7);   -- PM has no finance.manage/approve: no row matches
select pg_temp.check((select status from budgets where id = (select id from b7)) = 'submitted', 'non-finance cannot approve');
select pg_temp.as_user((select fin2 from u7));
update budgets set status = 'approved' where id = (select id from b7);
select pg_temp.check((select approved_amount = 10000 and approved_by = (select fin2 from u7) from budgets where id = (select id from b7)), 'budget approved by second finance user');
select pg_temp.expect_error($$update budgets set notes = 'x' where id = (select id from b7)$$, 'إصدارًا جديدًا');

-- purchase request (any ops user) → approval (not the requester) → commitment
select pg_temp.as_user((select own from u7));
insert into purchase_requests(course_id, description, estimated_amount, supplier_id, approval_status)
values ((select c1 from k7), 'حافلتان للكورس', 3000, (select s from k7), 'submitted');
select pg_temp.check((select request_code like 'PR-%' and project_id = (select p from k7) from purchase_requests), 'PR coded and scoped');
select pg_temp.check((select count(*) from budgets) = 0, 'task owner cannot see budgets');
select pg_temp.as_service();
select pg_temp.check((select count(*) from notifications where kind = 'ops_approval' and user_id = (select fin from u7)) = 1, 'approvers notified of PR');
select pg_temp.as_user((select fin from u7));
select pg_temp.expect_error($$insert into financial_commitments(purchase_request_id, supplier_id, description, committed_amount) select id, (select s from k7), 'x', 3000 from purchase_requests$$, 'غير معتمد');
update purchase_requests set budget_line_id = (select id from budget_lines where description = 'حافلات');
update purchase_requests set approval_status = 'approved';
insert into financial_commitments(purchase_request_id, supplier_id, description, committed_amount) select id, (select s from k7), 'عقد النقل', 3000 from purchase_requests;
select pg_temp.check((select course_id = (select c1 from k7) and budget_line_id is not null from financial_commitments), 'commitment inherits scope and line');

-- expenses: course staff submit a claim; finance approves; separation of duties
select pg_temp.as_user((select pm from u7));
insert into expenses(course_id, category, description, amount, approval_status) values ((select c1 from k7), 'CATERING', 'وجبات اليوم الأول', 2000, 'submitted');
select pg_temp.as_user((select fin from u7));
insert into expenses(commitment_id, category, description, amount, tax_amount, approval_status) select id, 'TRANSPORT', 'فاتورة النقل 1', 1000, 150, 'submitted' from financial_commitments;
select pg_temp.expect_error($$update expenses set approval_status = 'approved' where description = 'فاتورة النقل 1'$$, 'بنفسك');
update expenses set approval_status = 'approved' where description = 'وجبات اليوم الأول';
select pg_temp.expect_error($$update expenses set budget_line_id = (select id from budget_lines where description = 'وجبات') where description = 'وجبات اليوم الأول'$$, 'لا يُعدَّل');
select pg_temp.as_user((select fin2 from u7));
update expenses set approval_status = 'approved' where description = 'فاتورة النقل 1';

-- figures: approved 10000; commitment 3000 with 1150 invoiced → outstanding 1850; actual 2000 + 1150 = 3150
select pg_temp.check((select status from financial_commitments) = 'partially_invoiced', 'commitment partially invoiced');
select pg_temp.check((select outstanding_sar from commitments_v) = 1850, 'outstanding commitment');
select pg_temp.check((select approved_budget = 10000 and committed = 1850 and actual = 3150 and remaining = 5000 and variance = -6850 and pending_count = 0
  from finance_position(null, (select c1 from k7))), 'remaining = approved − committed − actual, variance = actual − approved');
select pg_temp.check((select actual_amount = 1150 and committed_amount = 1850 and remaining_amount = 1000 and variance_amount = -2850 from budget_lines_v where description = 'حافلات'), 'line figures');
select pg_temp.as_user((select own from u7));
select pg_temp.check((select count(*) from finance_position(null, (select c1 from k7))) = 0, 'position hidden without finance.view');

-- over-budget alert
select pg_temp.as_user((select fin from u7));
insert into expenses(course_id, category, description, amount, approval_status) values ((select c1 from k7), 'EQUIPMENT', 'معدات إضافية', 6000, 'submitted');
select pg_temp.as_user((select fin2 from u7));
update expenses set approval_status = 'approved' where description = 'معدات إضافية';
select pg_temp.check((select variance from finance_position(null, (select c1 from k7))) = -850, 'variance after more spending');
select pg_temp.as_service();
select pg_temp.check((select count(*) from notifications where kind = 'ops_budget' and title like 'تجاوز%') >= 1, 'over-budget alert sent');

-- new version supersedes the approved one
select pg_temp.as_user((select fin from u7));
select new_budget_version((select id from b7));
select pg_temp.expect_error($$select new_budget_version((select id from b7))$$, 'مسودة');
update budget_lines set planned_amount = 8000 where description = 'وجبات' and budget_id <> (select id from b7);
update budgets set status = 'submitted' where course_id = (select c1 from k7) and budget_version = 2;
select pg_temp.as_user((select fin2 from u7));
update budgets set status = 'approved' where course_id = (select c1 from k7) and budget_version = 2;
select pg_temp.check((select status from budgets where id = (select id from b7)) = 'superseded', 'v1 superseded');
select pg_temp.check((select approved_budget = 12000 and variance = -2850 from finance_position(null, (select c1 from k7))), 'position uses the current approved version');

-- course 1 closes (other course stays open) — test 17; project cannot complete yet — test 18
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select adm::text from u7), false);
update courses set lifecycle_status = 'cancelled' where id = (select c1 from k7);
select pg_temp.as_user((select pm from u7));
insert into expenses(course_id, category, description, amount, approval_status) values ((select c1 from k7), 'OTHER', 'مطالبة متأخرة', 100, 'submitted');
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select adm::text from u7), false);
select pg_temp.expect_error($$update courses set lifecycle_status = 'closed' where id = (select c1 from k7)$$, 'بانتظار الاعتماد');
select pg_temp.as_user((select fin2 from u7));
update expenses set approval_status = 'rejected', rejection_reason = 'خارج النطاق' where description = 'مطالبة متأخرة';
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select adm::text from u7), false);
update courses set lifecycle_status = 'closed' where id = (select c1 from k7);
select pg_temp.check((select lifecycle_status from courses where id = (select c2 from k7)) = 'preparation', 'other course unaffected');
update courses set lifecycle_status = 'cancelled' where id = (select c2 from k7);
update courses set lifecycle_status = 'closed' where id = (select c2 from k7);
select pg_temp.expect_error($$update projects set status = 'completed' where id = (select p from k7)$$, 'الإغلاق المالي');

-- financial closure
select pg_temp.as_user((select fin from u7));
select pg_temp.expect_error($$select close_finance((select p from k7), null, '')$$, 'ملاحظات');
select close_finance((select p from k7), null, 'تمت مطابقة كل المصروفات');
select pg_temp.check((select actual_total = 9150 and outstanding_payments = 9150 from financial_closures where project_id = (select p from k7)), 'closure snapshot (all approved spend, unpaid)');
select pg_temp.expect_error($$insert into expenses(course_id, category, description, amount) values ((select c1 from k7), 'OTHER', 'بعد الإغلاق', 10)$$, 'مغلقة');
update expenses set payment_status = 'paid', payment_reference = 'TRX-1' where description = 'معدات إضافية';
select pg_temp.check((select payment_status from expenses where description = 'معدات إضافية') = 'paid', 'payments allowed after closure');
select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select adm::text from u7), false);
update projects set status = 'completed' where id = (select p from k7);
select pg_temp.check((select status from projects where id = (select p from k7)) = 'completed', 'project closes after financial closure');
