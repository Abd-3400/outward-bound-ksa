-- 0012: evaluations after the course, weather rules that hold GO, and the directorate dashboards.
create temp table u12 as select
  pg_temp.mk_user('dir12@t', 'trainer', 'ops_director', 'OPS') director,
  pg_temp.mk_user('safe12@t', 'trainer', 'safety_officer', 'SAFE') safety,
  pg_temp.mk_user('lead12@t', 'trainer', 'task_owner', 'INSTR') lead,
  pg_temp.mk_user('log12@t', 'trainer', 'task_owner', 'LOG') logistics,
  pg_temp.mk_user('outsider12@t', 'trainer', 'task_owner', 'PART') outsider;
grant all on u12 to authenticated;
create temp table k12(k text primary key, v uuid);
grant all on k12 to authenticated, anon;

select pg_temp.as_service();
-- a finished course with two instructors, two activities and two participants
with x as (insert into sites(name, latitude, longitude) values ('وادي تجريبي', 21.4, 39.8) returning id) insert into k12 select 'site', id from x;
with x as (insert into courses(name, start_date, days, lifecycle_status, location_id, trainer_id, planned_participants)
  values ('كورس منتهٍ', current_date - 10, 3, 'completed', (select v from k12 where k = 'site'), (select lead from u12), 2) returning id) insert into k12 select 'past', id from x;
with x as (insert into instructors(full_name, first_aid_expiry) values ('مدرب قوي', current_date + 400) returning id) insert into k12 select 'i1', id from x;
with x as (insert into instructors(full_name, first_aid_expiry) values ('مدرب يحتاج تدريب', current_date + 30) returning id) insert into k12 select 'i2', id from x;
insert into course_instructors(course_id, instructor_id, assigned_role, assignment_status)
values ((select v from k12 where k = 'past'), (select v from k12 where k = 'i1'), 'lead', 'confirmed'),
       ((select v from k12 where k = 'past'), (select v from k12 where k = 'i2'), 'assistant', 'confirmed');
with x as (insert into activities(name_ar, weather_tags) values ('مسير الوادي', '{wadi}') returning id) insert into k12 select 'wadi', id from x;
with x as (insert into activities(name_ar, weather_tags) values ('الحبال العالية', '{height}') returning id) insert into k12 select 'rope', id from x;
insert into course_day_activities values ((select v from k12 where k = 'past'), 1, (select v from k12 where k = 'wadi')),
                                         ((select v from k12 where k = 'past'), 2, (select v from k12 where k = 'rope'));
with x as (insert into participants(course_id, full_name, attendance_status) values ((select v from k12 where k = 'past'), 'مشارك 1', 'completed') returning id) insert into k12 select 'p1', id from x;
with x as (insert into participants(course_id, full_name, attendance_status) values ((select v from k12 where k = 'past'), 'مشارك 2', 'completed') returning id) insert into k12 select 'p2', id from x;

-- the participant: before the course, then the questionnaire after it
create temp table tok12 as select feedback_token t from participants where id = (select v from k12 where k = 'p1');
grant select on tok12 to anon;
set role anon;
select pg_temp.check(submit_assessment((select t from tok12), 'pre', array[2,2,2,2,2]), 'pre self-assessment saved');
select pg_temp.check((get_feedback_form((select t from tok12))->'instructors') @> jsonb_build_array(jsonb_build_object('name', 'مدرب قوي')), 'form lists the course instructors');
select pg_temp.check(submit_course_feedback((select t from tok12), array[5,5,4,4,5], 'رائع',
  jsonb_build_array(jsonb_build_object('id', (select v from k12 where k = 'i1'), 'clarity', 5, 'safety', 5, 'rapport', 5, 'group_mgmt', 4, 'motivation', 5),
                    jsonb_build_object('id', (select v from k12 where k = 'i2'), 'clarity', 3, 'safety', 4, 'rapport', 4, 'group_mgmt', 2, 'motivation', 3),
                    jsonb_build_object('id', gen_random_uuid(), 'clarity', 1, 'safety', 1, 'rapport', 1, 'group_mgmt', 1, 'motivation', 1)),
  jsonb_build_array(jsonb_build_object('id', (select v from k12 where k = 'wadi'), 'benefit', 5, 'enjoyment', 5),
                    jsonb_build_object('id', (select v from k12 where k = 'rope'), 'benefit', 2, 'enjoyment', 3)),
  jsonb_build_object('teamwork', 4, 'leadership', 4, 'confidence', 5, 'communication', 4, 'responsibility', 4)), 'post-course questionnaire saved');
select pg_temp.check(not submit_course_feedback((select t from tok12), array[1,1,1,1,1], null, null, null, null), 'answered only once');
select pg_temp.check(not exists(select 1 from instructor_feedback), 'the public cannot read the answers');
select pg_temp.as_service();
select pg_temp.check((select count(*) from instructor_feedback where participant_id = (select v from k12 where k = 'p1')) = 2, 'an instructor not on the course is ignored');
select pg_temp.check((select pre_assessment_status = 'done' and post_assessment_status = 'done' from participants where id = (select v from k12 where k = 'p1')), 'assessment status follows the answers');

-- the course leader reviews instructors, activities and logistics; cannot review themselves
update instructors set profile_id = (select lead from u12) where id = (select v from k12 where k = 'i1');
select pg_temp.as_user((select lead from u12));
insert into instructor_reviews(course_id, instructor_id, clarity, safety, rapport, group_mgmt, motivation, improvements)
values ((select v from k12 where k = 'past'), (select v from k12 where k = 'i2'), 3, 4, 4, 3, 3, 'إدارة المجموعة في الأنشطة الطويلة');
select pg_temp.expect_error($$insert into instructor_reviews(course_id, instructor_id, clarity, safety, rapport, group_mgmt, motivation)
  values ((select v from k12 where k = 'past'), (select v from k12 where k = 'i1'), 5, 5, 5, 5, 5)$$, 'لا يقيّم المدرب نفسه');
insert into activity_reviews(course_id, activity_id, success, issue) values ((select v from k12 where k = 'past'), (select v from k12 where k = 'rope'), 2, 'انتظار طويل');
insert into course_logistics_reviews(course_id, transport_on_time, catering_on_time, catering_sufficient, equipment_complete, accommodation_ready)
values ((select v from k12 where k = 'past'), false, true, true, true, null);
select pg_temp.check((select has_issue from course_logistics_reviews where course_id = (select v from k12 where k = 'past')), 'a late bus is a logistics issue');

select pg_temp.as_user((select outsider from u12));
select pg_temp.expect_error($$insert into activity_reviews(course_id, activity_id, success) values ((select v from k12 where k = 'past'), (select v from k12 where k = 'wadi'), 5)$$, 'row-level security');

-- a second weak course for the same instructor → flagged for training
select pg_temp.as_service();
with x as (insert into courses(name, start_date, days, lifecycle_status) values ('كورس سابق', current_date - 40, 3, 'completed') returning id) insert into k12 select 'past2', id from x;
insert into course_instructors(course_id, instructor_id, assigned_role, assignment_status) values ((select v from k12 where k = 'past2'), (select v from k12 where k = 'i2'), 'assistant', 'confirmed');
insert into instructor_reviews(course_id, instructor_id, reviewer_id, clarity, safety, rapport, group_mgmt, motivation)
values ((select v from k12 where k = 'past2'), (select v from k12 where k = 'i2'), (select director from u12), 4, 4, 4, 3, 4);
select pg_temp.check(exists(select 1 from instructor_flags where instructor_id = (select v from k12 where k = 'i2') and item = 'group_mgmt'), 'weak item in two courses in a row is flagged');
select pg_temp.check(not exists(select 1 from instructor_flags where instructor_id = (select v from k12 where k = 'i1')), 'strong instructor is not flagged');
select pg_temp.as_user((select director from u12));
select pg_temp.check((instructor_scorecard((select v from k12 where k = 'i2'))->'items'->0->>'item') in ('safety','rapport'), 'scorecard puts the strongest item first');

-- weather: rain over a wadi activity two days out holds GO until safety decides
select pg_temp.as_service();
with x as (insert into courses(name, start_date, days, lifecycle_status, location_id, trainer_id)
  values ('كورس قريب', current_date + 2, 2, 'ready', (select v from k12 where k = 'site'), (select lead from u12)) returning id) insert into k12 select 'soon', id from x;
insert into course_day_activities values ((select v from k12 where k = 'soon'), 1, (select v from k12 where k = 'wadi'));
insert into course_weather(course_id, day, precip_mm, precip_prob, wind_kmh, gust_kmh, temp_max, temp_min)
values ((select v from k12 where k = 'soon'), current_date + 2, 12, 90, 15, 20, 28, 18),
       ((select v from k12 where k = 'soon'), current_date + 3, 0, 5, 10, 15, 30, 19);
select pg_temp.check((select count(*) from course_weather_risks where course_id = (select v from k12 where k = 'soon') and code = 'RAIN_WADI') = 1, 'rain over a wadi activity is a red risk');
select pg_temp.check(not exists(select 1 from course_weather_risks where course_id = (select v from k12 where k = 'soon') and code = 'GUST_HEIGHT'), 'no height activity → no wind risk');
select apply_weather_risks();
select pg_temp.check(exists(select 1 from course_readiness_checks where course_id = (select v from k12 where k = 'soon') and item_title = 'مراجعة الطقس' and is_critical and status = 'not_ready'), 'weather review added as a critical item');
select pg_temp.check(exists(select 1 from notifications where user_id = (select safety from u12) and kind = 'ops_weather'), 'safety team is told');
select apply_weather_risks();
select pg_temp.check((select count(*) from course_readiness_checks where course_id = (select v from k12 where k = 'soon') and item_title = 'مراجعة الطقس') = 1, 'no duplicate item');

select pg_temp.as_user((select outsider from u12));
select pg_temp.expect_error($$select record_weather_decision((select v from k12 where k = 'soon'), 'proceed', 'لا بأس')$$, 'قسم السلامة');
select pg_temp.as_user((select safety from u12));
select pg_temp.expect_error($$select record_weather_decision((select v from k12 where k = 'soon'), 'modify', '')$$, 'سبب');
select record_weather_decision((select v from k12 where k = 'soon'), 'modify', 'نستبدل مسير الوادي بنشاط في المخيم يوم المطر');
select pg_temp.as_service();
select pg_temp.check((select status = 'ready' from course_readiness_checks where course_id = (select v from k12 where k = 'soon') and item_title = 'مراجعة الطقس'), 'decision closes the item');
-- a new risk after the decision opens it again
update course_weather set wind_kmh = 60 where course_id = (select v from k12 where k = 'soon') and day = current_date + 3;
select apply_weather_risks();
select pg_temp.check((select status = 'not_ready' from course_readiness_checks where course_id = (select v from k12 where k = 'soon') and item_title = 'مراجعة الطقس'), 'new risk reopens the item');

-- incidents keep the weather of their day
insert into incidents(course_id, incident_datetime, incident_type, severity, description)
values ((select v from k12 where k = 'past'), now() - interval '9 days', 'NEAR_MISS', 'minor', 'انزلاق بسيط على الصخور');
insert into course_weather(course_id, day, precip_mm, temp_max, temp_min) values ((select v from k12 where k = 'past'), (now() at time zone 'Asia/Riyadh')::date - 8, 3, 25, 15);
insert into incidents(course_id, incident_datetime, incident_type, severity, description)
values ((select v from k12 where k = 'past'), now() - interval '8 days', 'INJURY', 'minor', 'التواء كاحل في مسير الوادي الممطر');
select pg_temp.check((select (weather->>'precip_mm')::numeric = 3 from incidents where description = 'التواء كاحل في مسير الوادي الممطر'), 'incident stores the weather');

-- dashboards
select pg_temp.as_user((select director from u12));
select pg_temp.check((select bool_and(directorate_dashboard(c, current_date - 60, current_date + 30) ? 'main') from unnest(array['OPS','PRG','INS','PTC','SAS','LGS']) c), 'every dashboard builds');
select pg_temp.check((directorate_dashboard('PTC', current_date - 60, current_date)->'main'->>'value')::numeric = 100, 'participant who rated higher after the course counts as improved');
select pg_temp.check((directorate_dashboard('LGS', current_date - 60, current_date)->'main'->>'value')::numeric = 0, 'a course with a logistics issue is not "ok"');
select pg_temp.check(jsonb_path_exists(directorate_dashboard('INS', current_date - 60, current_date + 30)->'alerts', '$[*] ? (@.title like_regex "يحتاج تدريبًا")'), 'instructor dashboard raises the training need');
select pg_temp.check(jsonb_path_exists(directorate_dashboard('SAS', current_date - 60, current_date + 30)->'alerts', '$[*] ? (@.title like_regex "قرار طقس")'), 'safety dashboard raises the weather decision');
select pg_temp.check((org_kpis(current_date - 60, current_date)->'capacity') ? 'courses', 'upper management sees capacity');

select pg_temp.as_user((select logistics from u12));
select pg_temp.check(directorate_dashboard('LGS', current_date - 30, current_date) ? 'main', 'a section head opens their directorate dashboard');
select pg_temp.expect_error($$select directorate_dashboard('INS', current_date - 30, current_date)$$, 'صلاحية');
select pg_temp.as_service();
