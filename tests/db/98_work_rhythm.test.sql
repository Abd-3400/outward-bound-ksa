-- 0013: alerts with owners, measured KPIs, collaborator calls, the course lead's checklist and the weekly summary.
create temp table u13 as select
  pg_temp.mk_user('dir13@t', 'trainer', 'ops_director', 'OPS') director,
  pg_temp.mk_user('instr13@t', 'trainer', 'task_owner', 'INSTR') coordinator,
  pg_temp.mk_user('safe13@t', 'trainer', 'task_owner', 'SAFE') safety,
  pg_temp.mk_user('lead13@t', 'trainer', 'task_owner', 'INSTR') lead,
  pg_temp.mk_user('out13@t', 'trainer', 'task_owner', 'PART') outsider;
grant all on u13 to authenticated;
create temp table k13(k text primary key, v uuid);
grant all on k13 to authenticated, anon;

select pg_temp.as_service();
-- the safety section has a manager: alerts about safety go to them
with t as (insert into job_titles(department_id, name_ar, name_en, is_manager) values ((select id from departments where code = 'SAFE'), 'رئيس قسم السلامة 13', 'Safety head 13', true) returning id)
update departments set manager_role_id = (select id from t) where code = 'SAFE';
update profiles set job_title_id = (select manager_role_id from departments where code = 'SAFE') where id = (select safety from u13);

select pg_temp.as_user((select safety from u13));
select pg_temp.check(my_unit()->>'directorate' = 'SAS' and my_unit()->>'department' = 'SAFE' and (my_unit()->>'manager')::boolean, 'my unit: section, directorate, manager');

-- ------------------------------------------------------------------ collaborators and calls
select pg_temp.as_service();
with x as (insert into courses(name, start_date, days, lifecycle_status) values ('كورس قادم 13', current_date + 10, 3, 'preparation') returning id) insert into k13 select 'c', id from x;
with x as (insert into courses(name, start_date, days, lifecycle_status) values ('كورس متعارض 13', current_date + 11, 2, 'preparation') returning id) insert into k13 select 'clash', id from x;
with x as (insert into instructors(full_name, phone, employment_type, first_aid_expiry) values ('متعاون خبير 13', '0500000001', 'collaborator', current_date + 400) returning id) insert into k13 select 'veteran', id from x;
with x as (insert into instructors(full_name, phone, employment_type, first_aid_expiry) values ('متعاون جديد 13', '0500000002', 'collaborator', current_date + 400) returning id) insert into k13 select 'newbie', id from x;
with x as (insert into instructors(full_name, phone, employment_type, first_aid_expiry) values ('متعاون مشغول 13', '0500000003', 'collaborator', current_date + 400) returning id) insert into k13 select 'busy', id from x;
with x as (insert into instructors(full_name, phone, employment_type, first_aid_expiry) values ('متعاون شهادته منتهية 13', '0500000004', 'collaborator', current_date + 5) returning id) insert into k13 select 'expired', id from x;
with x as (insert into instructors(full_name, phone, employment_type) values ('موظف دائم 13', '0500000005', 'staff') returning id) insert into k13 select 'staff', id from x;
insert into course_instructors(course_id, instructor_id, assigned_role, assignment_status) values ((select v from k13 where k = 'clash'), (select v from k13 where k = 'busy'), 'assistant', 'confirmed');
-- the veteran has two rated courses
do $$ declare c uuid; i int; begin
  for i in 1..2 loop
    insert into courses(name, start_date, days, lifecycle_status) values ('سابق 13-' || i, current_date - 30 * i, 2, 'completed') returning id into c;
    insert into course_instructors(course_id, instructor_id, assigned_role, assignment_status) values (c, (select v from k13 where k = 'veteran'), 'assistant', 'confirmed');
    insert into instructor_reviews(course_id, instructor_id, reviewer_id, clarity, safety, rapport, group_mgmt, motivation)
    values (c, (select v from k13 where k = 'veteran'), (select director from u13), 5, 5, 4, 4, 5);
  end loop;
end $$;
select pg_temp.check(rated_courses((select v from k13 where k = 'veteran')) = 2, 'two rated courses');

-- a newcomer cannot lead
select pg_temp.expect_error($$insert into course_instructors(course_id, instructor_id, assigned_role, assignment_status)
  values ((select v from k13 where k = 'c'), (select v from k13 where k = 'newbie'), 'lead', 'proposed')$$, 'لا يُكلَّف مدربًا رئيسيًا');

-- only the assignment section opens calls
select pg_temp.as_user((select outsider from u13));
select pg_temp.expect_error($$select create_call((select v from k13 where k = 'c'), 1)$$, 'لقسم التكليف');
select pg_temp.as_user((select director from u13));
insert into k13 select 'call', create_call((select v from k13 where k = 'c'), 1, 'assistant', null, 'إحاطة مساء الأربعاء');
select pg_temp.check((select count(*) from call_invites where call_id = (select v from k13 where k = 'call')) = 2, 'first wave: twice the seats');
select pg_temp.check(exists(select 1 from call_invites where call_id = (select v from k13 where k = 'call') and instructor_id = (select v from k13 where k = 'newbie')), 'a seat is kept for a newcomer');
select pg_temp.check(not exists(select 1 from call_invites v join instructors i on i.id = v.instructor_id where v.call_id = (select v from k13 where k = 'call')
  and i.full_name in ('متعاون مشغول 13', 'متعاون شهادته منتهية 13', 'موظف دائم 13')), 'busy, expired certificate and staff are not invited');
select pg_temp.expect_error($$select create_call((select v from k13 where k = 'c'), 1)$$, 'يوجد نداء مفتوح');
-- a lead call never goes to a newcomer
insert into k13 select 'leadcall', create_call((select v from k13 where k = 'c'), 1, 'lead');
select pg_temp.check(not exists(select 1 from call_invites where call_id = (select v from k13 where k = 'leadcall') and instructor_id = (select v from k13 where k = 'newbie')), 'lead call skips newcomers');

-- the collaborator answers from the public link
select pg_temp.as_service();
create temp table tok13 as select v.token, i.full_name from call_invites v join instructors i on i.id = v.instructor_id where v.call_id = (select v from k13 where k = 'call');
grant select on tok13 to anon;
set role anon;
select pg_temp.check(get_call_invite((select token from tok13 where full_name = 'متعاون خبير 13'))->>'course' = 'كورس قادم 13', 'invite page shows the course');
select pg_temp.check(respond_call_invite((select token from tok13 where full_name = 'متعاون خبير 13'), true) = 'available', 'veteran is available');
select pg_temp.check(respond_call_invite((select token from tok13 where full_name = 'متعاون جديد 13'), false, 'سفر') = 'unavailable', 'newcomer is not');
select pg_temp.check(not exists(select 1 from call_invites), 'the public cannot list invites');
select pg_temp.as_service();
select pg_temp.check(exists(select 1 from notifications where kind = 'ops_call' and user_id = (select director from u13)), 'the caller is told who is available');

-- pick: the course gets the instructor, the call is filled, the rest are thanked
select pg_temp.as_user((select director from u13));
select select_call_invite((select id from call_invites where call_id = (select v from k13 where k = 'call') and status = 'available'));
select pg_temp.as_service();
select pg_temp.check((select status = 'filled' and filled_at is not null from instructor_calls where id = (select v from k13 where k = 'call')), 'call filled');
select pg_temp.check(exists(select 1 from course_instructors where course_id = (select v from k13 where k = 'c') and instructor_id = (select v from k13 where k = 'veteran') and assignment_status = 'confirmed'), 'assigned to the course');
select pg_temp.check(not exists(select 1 from call_invites where call_id = (select v from k13 where k = 'call') and status in ('pending','available')), 'nobody left waiting');
set role anon;
select pg_temp.check(respond_call_invite((select token from tok13 where full_name = 'متعاون جديد 13'), true) = 'unavailable', 'late answers change nothing');
select pg_temp.as_service();

-- a second wave after 24 hours without enough answers
update instructor_calls set last_wave_at = now() - interval '25 hours' where id = (select v from k13 where k = 'leadcall');
with x as (insert into instructors(full_name, phone, employment_type, first_aid_expiry) values ('متعاون خبير آخر 13', '0500000006', 'collaborator', current_date + 400) returning id) insert into k13 select 'vet2', id from x;
do $$ declare c uuid; i int; begin
  for i in 1..2 loop
    insert into courses(name, start_date, days, lifecycle_status) values ('سابق ب 13-' || i, current_date - 100 * i, 2, 'completed') returning id into c;
    insert into course_instructors(course_id, instructor_id, assigned_role, assignment_status) values (c, (select v from k13 where k = 'vet2'), 'assistant', 'confirmed');
    insert into instructor_reviews(course_id, instructor_id, reviewer_id, clarity, safety, rapport, group_mgmt, motivation) values (c, (select v from k13 where k = 'vet2'), (select director from u13), 4, 4, 4, 4, 4);
  end loop;
end $$;
select pg_temp.check(advance_calls() >= 1, 'next wave sent');
select pg_temp.check(exists(select 1 from call_invites where call_id = (select v from k13 where k = 'leadcall') and instructor_id = (select v from k13 where k = 'vet2') and wave = 2), 'second wave reaches new candidates');

-- ------------------------------------------------------------------ dashboards: headline + 3, measuring
select pg_temp.as_user((select director from u13));
select pg_temp.check(jsonb_array_length(directorate_dashboard('PTC', current_date - 90, current_date + 30)->'support') = 3, 'three supporting KPIs');
select pg_temp.check(jsonb_array_length(directorate_dashboard('PTC', current_date - 90, current_date + 30)->'more') >= 1, 'the rest under details');
select pg_temp.check(directorate_dashboard('INS', current_date - 90, current_date + 30)->'main'->>'status' = 'measuring', 'few ratings: being measured, not red');
select pg_temp.check(directorate_dashboard('INS', current_date - 90, current_date + 30)->'lists'->0->>'kind' = 'calls', 'open calls first on the instructors dashboard');
select pg_temp.check(exists(select 1 from jsonb_array_elements(directorate_dashboard('INS', current_date - 90, current_date + 30)->'support') s where s->>'key' = 'call_response'), 'call response among the supporting KPIs');

-- ------------------------------------------------------------------ alerts: owner, due, act, escalate
select pg_temp.as_service();
with x as (insert into courses(name, start_date, days, lifecycle_status) values ('كورس طقس 13', current_date + 2, 2, 'readiness_review') returning id) insert into k13 select 'wx', id from x;
insert into course_readiness_checks(course_id, category_id, item_title, is_critical, status) values ((select v from k13 where k = 'wx'), (select id from readiness_categories where code = 'SAFETY'), 'مراجعة الطقس', true, 'not_ready');
select sync_ops_alerts();
select pg_temp.check((select owner_id from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13') = (select safety from u13), 'weather alert owned by the safety head');
select pg_temp.check((select unit_code = 'SAFE' and dir_code = 'SAS' and due_at < now() + interval '13 hours' from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13'), 'routed to SAFE with a 12h deadline');
select pg_temp.check(exists(select 1 from notifications where user_id = (select safety from u13) and kind = 'ops_alert'), 'owner notified');
select pg_temp.check((select owner_id = any(ops_directors()) from ops_alerts where title like 'بدون قرار انطلاق: كورس طقس 13%'), 'no section manager: goes to the operations director');

select pg_temp.as_user((select outsider from u13));
select pg_temp.check(not exists(select 1 from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13'), 'other units do not see it');
select pg_temp.expect_error($$select act_on_alert((select key from ops_alerts limit 1), 'done')$$, 'غير موجود');
select pg_temp.as_user((select safety from u13));
select pg_temp.expect_error($$select act_on_alert((select key from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13'), 'snooze', '', current_date + 2)$$, 'سبب التأجيل');
select pg_temp.expect_error($$select act_on_alert((select key from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13'), 'snooze', 'ننتظر تحديث الأرصاد', current_date + 30)$$, '14');
select act_on_alert((select key from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13'), 'snooze', 'ننتظر تحديث الأرصاد', current_date + 1);
select pg_temp.as_service();
select pg_temp.check((select status = 'snoozed' and note = 'ننتظر تحديث الأرصاد' from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13'), 'snoozed with reason');
select sync_ops_alerts();
select pg_temp.check((select status from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13') = 'snoozed', 'still snoozed until the date');

-- overdue: escalated once
update ops_alerts set due_at = now() - interval '1 hour' where title like 'بدون قرار انطلاق: كورس طقس 13%';
select pg_temp.check((sync_ops_alerts()->>'escalated')::int >= 1, 'overdue alert escalated');
select pg_temp.check(exists(select 1 from notifications where kind = 'ops_escalation' and user_id = (select director from u13)), 'operations director told');
select pg_temp.check((sync_ops_alerts()->>'escalated')::int = 0, 'escalated only once');

-- the condition goes away: resolved
update course_readiness_checks set status = 'ready' where course_id = (select v from k13 where k = 'wx');
select sync_ops_alerts();
select pg_temp.check((select status from ops_alerts where title = 'قرار طقس مطلوب: كورس طقس 13') = 'resolved', 'resolved when the condition clears');

-- ------------------------------------------------------------------ course lead
with x as (insert into courses(name, start_date, days, lifecycle_status, trainer_id) values ('كورس انتهى للقائد 13', current_date - 4, 2, 'completed', (select lead from u13)) returning id) insert into k13 select 'led', id from x;
select pg_temp.as_user((select lead from u13));
select pg_temp.check((select count(*) from jsonb_array_elements(my_lead_courses()) e where e->>'name' = 'كورس انتهى للقائد 13' and e->>'phase' = 'after') = 1, 'lead sees the finished course');
select pg_temp.check((select not (i->>'done')::boolean from jsonb_array_elements(my_lead_courses()) e, jsonb_array_elements(e->'items') i where e->>'name' = 'كورس انتهى للقائد 13' and i->>'label' = 'تقييم اللوجستيات'), 'logistics review still to do');
select pg_temp.as_service();
update courses set start_date = current_date - 3 where id = (select v from k13 where k = 'led');  -- ended 2 days ago
select pg_temp.check(lead_reminders() >= 1, 'lead reminded');
select pg_temp.check(exists(select 1 from notifications where user_id = (select lead from u13) and kind = 'ops_lead_report'), 'reminder reached the lead');

-- ------------------------------------------------------------------ weekly summary
update departments set manager_role_id = (select manager_role_id from departments where code = 'SAFE') where code = 'SAS';
select pg_temp.check(weekly_digest(true) >= 1, 'weekly summary sent');
select pg_temp.check(exists(select 1 from notifications where kind = 'ops_weekly' and user_id = (select safety from u13) and title like '%المواقع والسلامة%'), 'SAS director gets the SAS summary');
select pg_temp.check(exists(select 1 from notifications where kind = 'ops_weekly' and user_id = (select director from u13)), 'operations director gets the office summary');
select pg_temp.check((select count(*) from notifications where kind = 'ops_weekly' and user_id = (select safety from u13)) = (select count(*) from notifications where kind = 'ops_weekly' and user_id = (select safety from u13) and dedupe_key like 'weekly:%'), 'one per week');
select ops_cycle();
