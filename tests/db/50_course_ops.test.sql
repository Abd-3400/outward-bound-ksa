-- Phase 3 acceptance: readiness %, GO/NO-GO rules, automatic GO withdrawal, instructors and conflicts,
-- participants, groups, attendance, sensitive data.
create temp table u5 as select
  pg_temp.mk_user('pm5@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('dir5@t', 'trainer', 'ops_director', 'OPS') dir,
  pg_temp.mk_user('own5@t', 'trainer', 'task_owner', 'SAFE') own,
  pg_temp.mk_user('out5@t', 'trainer', 'task_owner', 'FIN') outsider,
  pg_temp.mk_user('field5@t', 'trainer', null, null) field,
  (select id from profiles where role = 'admin' limit 1) adm;
grant all on u5 to authenticated;

select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select adm::text from u5), false);
insert into projects(project_name, project_manager_user_id) values ('مشروع المرحلة 3', (select pm from u5));
insert into programs(project_id, name) select id, 'برنامج المرحلة 3' from projects where project_name = 'مشروع المرحلة 3';
insert into courses(name, program_id, start_date, days, lifecycle_status, trainer_id)
select 'كورس أ', id, date '2030-03-10', 3, 'preparation', (select field from u5) from programs where name = 'برنامج المرحلة 3';
insert into courses(name, program_id, start_date, days, lifecycle_status)
select 'كورس ب', id, date '2030-03-11', 2, 'preparation' from programs where name = 'برنامج المرحلة 3';
create temp table k as select (select id from courses where name = 'كورس أ') a, (select id from courses where name = 'كورس ب') b;
grant all on k to authenticated;

-- readiness checklist generation (no duplicates) and the % rule (N/A excluded from the denominator)
select pg_temp.as_user((select pm from u5));
select pg_temp.check(generate_readiness((select a from k)) = 26, 'standard readiness checklist generated');
select pg_temp.check(generate_readiness((select a from k)) = 0, 'no duplicates on re-generation');
select pg_temp.check((select count(*) from course_readiness_checks where course_id = (select a from k) and is_critical) = 12, '12 critical items');
select pg_temp.check((select due_date from course_readiness_checks where course_id = (select a from k) and item_title = 'تقييم المخاطر معتمد') = date '2030-03-03', 'due date relative to start');
update course_readiness_checks set status = 'not_applicable' where course_id = (select a from k) and item_title in ('العهدة/السلفة التشغيلية مصروفة', 'ميزانية الكورس معتمدة');
update course_readiness_checks set status = 'ready' where course_id = (select a from k) and not is_critical and status = 'not_ready';
update course_readiness_checks set status = 'partial' where course_id = (select a from k) and item_title = 'توزيع المجموعات منجز';
-- 26 items, 2 N/A, 11 ready (12 non-critical non-N/A, one of them partial) → 11 / 24 = 45.8
select pg_temp.check((select readiness_percentage from courses where id = (select a from k)) = 45.8, 'readiness % = ready / (all - N/A)');
select pg_temp.check(course_readiness((select a from k)) = 45.8, 'course_readiness matches');

-- GO / NO-GO permissions and the safety rule
select pg_temp.expect_error($$select decide_go_no_go((select a from k), 'go', 'جاهزون للتنفيذ')$$, 'صلاحية اتخاذ القرار');
select pg_temp.expect_error($$update courses set go_no_go_decision = 'go' where id = (select a from k)$$, 'شاشة القرار');
select pg_temp.expect_error($$update courses set lifecycle_status = 'ready' where id = (select a from k)$$, 'حرجة');
select pg_temp.as_user((select dir from u5));
select pg_temp.expect_error($$select decide_go_no_go((select a from k), 'go', 'جاهزون للتنفيذ')$$, 'عنصر سلامة حرج');
select pg_temp.expect_error($$select decide_go_no_go((select a from k), 'go', 'جاهزون للتنفيذ', null, 'استثناء بمبرر طويل بما يكفي للتوثيق')$$, 'سياسة');
select pg_temp.expect_error($$select decide_go_no_go((select a from k), 'go', '')$$, 'مبرر');

-- an item owner may report status but not restructure; a critical item is not waved through as N/A without the decision permission
select pg_temp.as_user((select pm from u5));
update course_readiness_checks set responsible_user_id = (select own from u5) where course_id = (select a from k) and item_title = 'خطة الطوارئ معتمدة ومعممة';
select pg_temp.as_user((select own from u5));
select pg_temp.check((select count(*) from course_readiness_checks where course_id = (select a from k)) = 1, 'owner sees only their item');
update course_readiness_checks set status = 'ready', evidence_note = 'الخطة في المجلد المشترك' where item_title = 'خطة الطوارئ معتمدة ومعممة';
select pg_temp.expect_error($$update course_readiness_checks set item_title = 'x' where item_title = 'خطة الطوارئ معتمدة ومعممة'$$, 'حالة البند');
select pg_temp.check((select checked_by from course_readiness_checks where item_title = 'خطة الطوارئ معتمدة ومعممة') = (select own from u5), 'checked_by recorded');
select pg_temp.as_user((select pm from u5));
select pg_temp.expect_error($$update course_readiness_checks set status = 'not_applicable', comments = 'لا أنشطة مائية' where course_id = (select a from k) and item_title = 'التنسيق مع أقرب مرفق طبي'$$, 'قرار GO');
select pg_temp.expect_error($$update course_readiness_checks set is_critical = false where course_id = (select a from k) and item_title = 'التنسيق مع أقرب مرفق طبي'$$, 'قرار GO');

-- all critical items ready → GO is recorded with maker, date, reason and snapshot
update course_readiness_checks set status = 'ready' where course_id = (select a from k) and is_critical;
select pg_temp.as_user((select dir from u5));
select decide_go_no_go((select a from k), 'go', 'كل عناصر السلامة مكتملة');
select pg_temp.check((select lifecycle_status = 'go' and go_no_go_decision = 'go' and decision_by = (select dir from u5) from courses where id = (select a from k)), 'GO recorded on the course');
select pg_temp.check((select count(*) from go_no_go_decisions where course_id = (select a from k) and decision = 'go' and decision_maker_user_id = (select dir from u5) and decision_reason <> '') = 1, 'decision row with maker and reason');
select pg_temp.as_service();
select pg_temp.check(exists(select 1 from notifications where user_id = (select pm from u5) and kind = 'ops_go_decision'), 'project manager notified');
select pg_temp.check(exists(select 1 from audit_log where entity = 'go_no_go_decisions' and action = 'decision:go'), 'decision audited');

-- a critical item that stops being ready withdraws the GO automatically
select pg_temp.as_user((select pm from u5));
update course_readiness_checks set status = 'partial' where course_id = (select a from k) and item_title = 'معدات السلامة والإسعاف جاهزة';
select pg_temp.check((select lifecycle_status = 'readiness_review' and go_no_go_decision = 'pending' from courses where id = (select a from k)), 'GO withdrawn automatically');
select pg_temp.check((select count(*) from go_no_go_decisions where course_id = (select a from k) and is_automatic) = 1, 'withdrawal logged');
select pg_temp.expect_error($$update courses set lifecycle_status = 'in_progress' where id = (select a from k)$$, 'GO');

-- NO-GO is always allowed with a reason
select pg_temp.as_user((select dir from u5));
select decide_go_no_go((select a from k), 'no_go', 'معدات الإسعاف غير مكتملة');
select pg_temp.check((select lifecycle_status from courses where id = (select a from k)) = 'no_go', 'NO-GO recorded');

-- configurable rules: minimum readiness, and a documented override only when policy allows and the user holds readiness.override
select pg_temp.as_service();
update organizations set settings_json = jsonb_set(settings_json, '{go_rules}', '{"min_readiness": 100, "allow_safety_override": true}');
select pg_temp.as_user((select dir from u5));
select pg_temp.expect_error($$select decide_go_no_go((select a from k), 'go', 'نحاول مرة أخرى')$$, 'سلامة حرج');
select pg_temp.expect_error($$select decide_go_no_go((select a from k), 'go', 'نحاول مرة أخرى', null, 'استثناء بمبرر طويل بما يكفي للتوثيق')$$, 'صلاحية استثنائية');
select pg_temp.as_user((select adm from u5));
select pg_temp.expect_error($$select decide_go_no_go((select a from k), 'go', 'استثناء', null, 'قصير')$$, 'مبررًا موثقًا');
select decide_go_no_go((select a from k), 'go', 'استثناء معتمد من الإدارة', null, 'معدات الإسعاف البديلة متوفرة من الجهة المستضيفة وموثقة');
select pg_temp.check((select is_override and override_justification is not null and open_items_count = 1 from go_no_go_decisions
                      where course_id = (select a from k) order by decided_at desc limit 1), 'override documented with open items snapshot');
select pg_temp.as_service();
update organizations set settings_json = jsonb_set(settings_json, '{go_rules}', '{"min_readiness": 0, "allow_safety_override": false}');

-- instructors: conflicts and availability
select pg_temp.as_user((select pm from u5));
insert into instructors(full_name, phone, first_aid_expiry) values ('مدرب أ', '0500000001', date '2031-01-01'), ('مدرب ب', '0500000002', date '2030-03-11');
update instructors set availability_status = 'unavailable' where full_name = 'مدرب ب';
select pg_temp.check((select instructor_code from instructors where full_name = 'مدرب أ') like 'I-%', 'instructor code');
insert into course_instructors(course_id, instructor_id, assigned_role, assignment_status)
select (select a from k), id, 'lead', 'confirmed' from instructors where full_name = 'مدرب أ';
insert into course_instructors(course_id, instructor_id, assignment_status)
select (select b from k), id, 'proposed' from instructors where full_name = 'مدرب أ';
select pg_temp.check((select count(*) from instructor_conflicts((select id from instructors where full_name = 'مدرب أ'), (select b from k))) = 1, 'overlap detected');
select pg_temp.expect_error($$update course_instructors set assignment_status = 'confirmed' where course_id = (select b from k)$$, 'تعارض');
select pg_temp.expect_error($$insert into course_instructors(course_id, instructor_id, assignment_status) select (select b from k), id, 'confirmed' from instructors where full_name = 'مدرب ب'$$, 'غير متاح');
select pg_temp.check((select conflicts from course_instructors_v where course_id = (select b from k)) = 1, 'conflict flag in view');

-- participants: profile → enrolment copy, group capacity → team, attendance range
insert into participant_profiles(full_name, phone, organization) values ('مشارك 1', '0550000001', 'جهة'), ('مشارك 2', '0550000002', 'جهة');
select pg_temp.expect_error($$insert into participant_profiles(full_name, phone) values ('مكرر', '0550000001')$$, 'duplicate');
insert into participant_groups(course_id, group_name, team_number, capacity) values ((select a from k), 'الصقور', 2, 1);
insert into participants(course_id, full_name, profile_id, group_id)
select (select a from k), '', id, (select id from participant_groups where group_name = 'الصقور') from participant_profiles where full_name = 'مشارك 1';
select pg_temp.check((select full_name = 'مشارك 1' and phone = '0550000001' and team = 2 from participants where profile_id = (select id from participant_profiles where full_name = 'مشارك 1')), 'enrolment copies profile and team');
select pg_temp.expect_error($$insert into participants(course_id, full_name, profile_id, group_id) select (select a from k), '', id, (select id from participant_groups where group_name = 'الصقور') from participant_profiles where full_name = 'مشارك 2'$$, 'ممتلئة');
insert into participants(course_id, full_name, profile_id) select (select a from k), '', id from participant_profiles where full_name = 'مشارك 2';
select pg_temp.expect_error($$insert into participants(course_id, full_name, profile_id) select (select a from k), '', id from participant_profiles where full_name = 'مشارك 2'$$, 'duplicate');
update participant_profiles set phone = '0550000009' where full_name = 'مشارك 2';
select pg_temp.check((select phone from participants where full_name = 'مشارك 2') = '0550000009', 'profile changes flow to enrolment');
insert into attendance_records(participant_id, session_date, attendance_status) select id, date '2030-03-10', 'present' from participants where full_name = 'مشارك 1';
select pg_temp.expect_error($$insert into attendance_records(participant_id, session_date, attendance_status) select id, date '2030-03-20', 'present' from participants where full_name = 'مشارك 1'$$, 'خارج مدة');
select pg_temp.check((select days_present from course_participants_v where full_name = 'مشارك 1') = 1, 'attendance summary');

-- sensitive data: only participants.view_sensitive; audit without values
select pg_temp.expect_error($$insert into participant_sensitive(participant_id, emergency_contact_phone) select id, '0599999999' from participant_profiles where full_name = 'مشارك 1'$$, 'row-level security');
select pg_temp.as_user((select dir from u5));
insert into participant_sensitive(participant_id, emergency_contact_name, emergency_contact_phone, relevant_requirements)
select id, 'ولي الأمر', '0599999999', 'حساسية' from participant_profiles where full_name = 'مشارك 1';
select pg_temp.as_user((select pm from u5));
select pg_temp.check((select count(*) from participant_sensitive) = 0, 'PM cannot read sensitive data');
select pg_temp.check((select has_emergency_contact from course_participants_v where full_name = 'مشارك 1'), 'PM sees only that an emergency contact exists');
select pg_temp.as_service();
select pg_temp.check(not exists(select 1 from audit_log where entity = 'participant_sensitive' and details::text like '%0599999999%'), 'sensitive values not in audit');
select pg_temp.check(exists(select 1 from audit_log where entity = 'participant_sensitive'), 'sensitive change audited');

-- visibility: unrelated users see nothing; the field trainer of the course still sees its participants
select pg_temp.as_user((select outsider from u5));
select pg_temp.check((select count(*) from participants where course_id = (select a from k)) = 0, 'outsider sees no participants');
select pg_temp.check((select count(*) from course_readiness_checks where course_id = (select a from k)) = 0, 'outsider sees no readiness');
select pg_temp.check((select count(*) from participant_profiles) = 0, 'outsider sees no participant profiles');
select pg_temp.check((select count(*) from instructors) = 0, 'outsider sees no instructors');
select pg_temp.as_user((select field from u5));
select pg_temp.check((select count(*) from participants where course_id = (select a from k)) = 2, 'field trainer still sees the course participants');
select pg_temp.check((select count(*) from participants where course_id = (select b from k)) = 0, 'but not another course');
select pg_temp.as_service();
