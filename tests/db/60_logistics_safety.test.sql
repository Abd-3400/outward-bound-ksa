-- Phase 4 acceptance: logistics, site conflicts, equipment allocation / issue / return (test 13),
-- maintenance, risk assessment + incident + corrective action (test 14), restricted incident visibility.
create temp table u6 as select
  pg_temp.mk_user('pm6@t', 'trainer', 'project_manager', 'PM') pm,
  pg_temp.mk_user('dir6@t', 'trainer', 'ops_director', 'OPS') dir,
  pg_temp.mk_user('safe6@t', 'trainer', 'safety_officer', 'SAFE') safe,
  pg_temp.mk_user('safe6b@t', 'trainer', 'safety_officer', 'SAFE') safe2,
  pg_temp.mk_user('own6@t', 'trainer', 'task_owner', 'LOG') own,
  pg_temp.mk_user('view6@t', 'trainer', 'viewer', 'QUAL') viewer,
  pg_temp.mk_user('field6@t', 'trainer', null, null) field,
  pg_temp.mk_user('wh6@t', 'warehouse', null, null) wh,
  (select id from profiles where role = 'admin' limit 1) adm;
grant all on u6 to authenticated;

select pg_temp.as_service();
select set_config('request.jwt.claim.sub', (select adm::text from u6), false);
insert into sites(name) values ('موقع الاختبار 6');
insert into projects(project_name, project_manager_user_id) values ('مشروع المرحلة 4', (select pm from u6));
insert into programs(project_id, name) select id, 'برنامج المرحلة 4' from projects where project_name = 'مشروع المرحلة 4';
insert into courses(name, program_id, start_date, days, lifecycle_status, trainer_id, location_id)
select 'كورس ل1', p.id, date '2031-02-10', 3, 'preparation', (select field from u6), s.id from programs p, sites s where p.name = 'برنامج المرحلة 4' and s.name = 'موقع الاختبار 6';
insert into courses(name, program_id, start_date, days, lifecycle_status, location_id)
select 'كورس ل2', p.id, date '2031-02-11', 3, 'preparation', s.id from programs p, sites s where p.name = 'برنامج المرحلة 4' and s.name = 'موقع الاختبار 6';
insert into items(name_ar, category, total_stock) values ('خوذة اختبار', 'individual', 10);
create temp table k6 as select (select id from courses where name = 'كورس ل1') a, (select id from courses where name = 'كورس ل2') b,
  (select id from items where name_ar = 'خوذة اختبار') item;
grant all on k6 to authenticated;
select pg_temp.check((select item_code from items where id = (select item from k6)) like 'INV-%', 'inventory items get codes');

-- site double booking is visible
select pg_temp.as_user((select pm from u6));
select pg_temp.check((select count(*) from site_conflicts((select a from k6))) = 1, 'site conflict detected');

-- suppliers and logistics
insert into suppliers(name, category) values ('مورد النقل 6', 'transport');
select pg_temp.check((select supplier_code from suppliers where name = 'مورد النقل 6') like 'SUP-%', 'supplier code');
select pg_temp.expect_error($$insert into suppliers(name) values ('  مورد النقل 6 ')$$, 'duplicate');
insert into logistics_requirements(course_id, category, description, quantity, supplier_id, responsible_user_id, due_date, estimated_cost)
select (select a from k6), 'transportation', 'حافلتان ذهاب وعودة', 2, id, (select own from u6), date '2031-02-01', 3000 from suppliers where name = 'مورد النقل 6';
select pg_temp.check((select logistics_open from course_ops_summary_v where course_id = (select a from k6)) = 1, 'open logistics counted');
select pg_temp.as_user((select own from u6));
update logistics_requirements set status = 'confirmed', notes = 'تم التأكيد' where course_id = (select a from k6);
select pg_temp.expect_error($$update logistics_requirements set estimated_cost = 1 where course_id = (select a from k6)$$, 'الحالة والملاحظات');
select pg_temp.as_user((select viewer from u6));
select pg_temp.check((select count(*) from logistics_requirements) = 1, 'viewer with logistics.view sees requirements');
select pg_temp.expect_error($$insert into logistics_requirements(course_id, category, description) values ((select a from k6), 'water', 'مياه')$$, 'row-level security');

-- assets and equipment allocations (test 13)
select pg_temp.as_user((select wh from u6));
insert into assets(asset_name, category, serial_number, maintenance_interval_days, last_maintenance_date) values ('حبل تسلق 60م', 'climbing', 'SN-6-1', 180, date '2020-01-01');
create temp table a6 as select id from assets where serial_number = 'SN-6-1';
grant all on a6 to authenticated;
select pg_temp.check((select asset_code from assets where id = (select id from a6)) like 'A-%', 'asset code');
select pg_temp.check((select maintenance_overdue from assets_v where id = (select id from a6)), 'maintenance overdue flagged');
insert into course_equipment_allocations(course_id, asset_id) values ((select a from k6), (select id from a6));
select pg_temp.expect_error($$insert into course_equipment_allocations(course_id, asset_id) values ((select b from k6), (select id from a6))$$, 'محجوز');
insert into course_equipment_allocations(course_id, inventory_item_id, quantity_required) values ((select a from k6), (select item from k6), 8);
insert into course_equipment_allocations(course_id, inventory_item_id, quantity_required) values ((select b from k6), (select item from k6), 4);
-- issuing on course B would exceed the 10 in stock (8 planned on the overlapping course A)
select pg_temp.expect_error($$update course_equipment_allocations set status = 'issued' where course_id = (select b from k6) and inventory_item_id is not null$$, 'المخزون');
update course_equipment_allocations set status = 'cancelled' where course_id = (select b from k6);
update course_equipment_allocations set status = 'issued', condition_before = 'good' where course_id = (select a from k6);
select pg_temp.check((select status from assets where id = (select id from a6)) = 'allocated', 'issued asset is allocated');
select pg_temp.check((select quantity_issued from course_equipment_allocations where course_id = (select a from k6) and inventory_item_id is not null) = 8, 'issued quantity defaults to required');
select pg_temp.expect_error($$update course_equipment_allocations set status = 'returned', quantity_returned = 5 where course_id = (select a from k6) and inventory_item_id is not null$$, 'يساوي المصروف');
update course_equipment_allocations set status = 'returned', quantity_returned = 6, quantity_lost = 1, quantity_damaged = 1
 where course_id = (select a from k6) and inventory_item_id is not null;
select pg_temp.check((select total_stock from items where id = (select item from k6)) = 9, 'lost items leave stock');
update course_equipment_allocations set status = 'returned', condition_after = 'damaged', notes = 'تآكل' where course_id = (select a from k6) and asset_id is not null;
select pg_temp.check((select status from assets where id = (select id from a6)) = 'maintenance', 'damaged asset goes to maintenance');
select pg_temp.check((select count(*) from maintenance_records where asset_id = (select id from a6) and status = 'scheduled') = 1, 'corrective maintenance opened');
select pg_temp.expect_error($$update course_equipment_allocations set status = 'issued' where course_id = (select a from k6) and asset_id is not null$$, 'مُرجَع');
update maintenance_records set status = 'completed', cost = 150 where asset_id = (select id from a6);
select pg_temp.check((select status = 'available' and last_maintenance_date = current_date from assets where id = (select id from a6)), 'maintenance completes the asset');
select pg_temp.as_user((select viewer from u6));
select pg_temp.check((select count(*) from assets) = 0, 'viewer without assets.view sees no assets');

-- risk assessment (test 14a)
select pg_temp.as_user((select safe from u6));
insert into risk_assessments(course_id, activity_name, hazard, risk_category, likelihood, severity, control_measures, residual_likelihood, residual_severity)
values ((select a from k6), 'التسلق', 'سقوط من ارتفاع', 'ACT', 3, 5, 'حبال مزدوجة وفحص قبل كل صعود', 1, 5);
select pg_temp.check((select risk_score = 15 and residual_score = 5 and risk_level = 'high' and residual_level = 'low' and project_id is not null
  from risk_register_v where activity_name = 'التسلق'), 'risk score, residual and levels');
select pg_temp.expect_error($$update risk_assessments set status = 'approved' where activity_name = 'التسلق'$$, 'بنفسك');
select pg_temp.as_user((select safe2 from u6));
update risk_assessments set status = 'approved' where activity_name = 'التسلق';
select pg_temp.check((select approved_by = (select safe2 from u6) from risk_assessments where activity_name = 'التسلق'), 'risk approved by a second officer');

-- emergency plan: approval needs completeness and a second person; new versions supersede
select pg_temp.as_user((select safe from u6));
insert into emergency_plans(course_id, emergency_contacts) values ((select a from k6), '997 / المنسق');
select pg_temp.as_user((select safe2 from u6));
select pg_temp.expect_error($$update emergency_plans set approval_status = 'approved' where course_id = (select a from k6)$$, 'أكمل');
update emergency_plans set evacuation_procedure = 'نقطة التجمع عند المخيم', medical_response_plan = 'إسعاف أولي ثم أقرب مستشفى' where course_id = (select a from k6);
update emergency_plans set approval_status = 'approved' where course_id = (select a from k6);
select pg_temp.expect_error($$update emergency_plans set nearest_hospital = 'x' where course_id = (select a from k6)$$, 'إصدارًا جديدًا');
select pg_temp.as_user((select safe from u6));
insert into emergency_plans(course_id, emergency_contacts, evacuation_procedure, medical_response_plan) values ((select a from k6), 'جديد', 'جديد', 'جديد');
select pg_temp.as_user((select safe2 from u6));
update emergency_plans set approval_status = 'approved' where course_id = (select a from k6) and plan_version = 2;
select pg_temp.check((select approval_status from emergency_plans where course_id = (select a from k6) and plan_version = 1) = 'superseded', 'old version superseded');

-- incident reported from the field, restricted visibility (tests 14b, 23)
select pg_temp.as_user((select field from u6));
insert into incidents(course_id, incident_datetime, incident_type, severity, description, persons_involved)
values ((select a from k6), now() - interval '1 hour', 'INJURY', 'major', 'التواء كاحل أثناء المسير', 'مشارك رقم 4') returning incident_code;
select pg_temp.check((select count(*) from incidents) = 1, 'reporter sees own incident');
select pg_temp.check((select incident_code like 'INC-%' and project_id is not null from incidents), 'incident code and project link');
update incidents set severity = 'minor';
select pg_temp.check((select severity from incidents) = 'major', 'reporter cannot edit the incident');
select pg_temp.as_user((select pm from u6));
select pg_temp.check((select count(*) from incidents) = 0, 'project manager cannot see restricted incident');
select pg_temp.as_user((select viewer from u6));
select pg_temp.check((select count(*) from incidents) = 0, 'viewer cannot see incidents');
select pg_temp.as_service();
select pg_temp.check((select count(*) from notifications where kind = 'ops_incident' and body not like '%كاحل%') >= 2, 'officers notified without details');
select pg_temp.check((select details ? 'fields' and not (details::text like '%كاحل%') from audit_log where entity = 'incidents' order by created_at desc limit 1), 'incident audit hides details');

-- corrective action and closing gate
select pg_temp.as_user((select safe from u6));
update incidents set investigation_status = 'under_investigation';
insert into corrective_actions(source_type, source_id, description, owner_user_id, due_date)
select 'incident', id, 'مراجعة مسار المسير وإضافة نقطة استراحة', (select own from u6), current_date + 7 from incidents;
select pg_temp.check((select course_id = (select a from k6) and action_code like 'CA-%' from corrective_actions), 'action linked to course');
select pg_temp.expect_error($$update incidents set investigation_status = 'closed', root_cause = 'أرض وعرة', closure_notes = 'تمت المعالجة'$$, 'الإجراءات التصحيحية');
select pg_temp.as_user((select own from u6));
select pg_temp.check((select count(*) from corrective_actions) = 1, 'owner sees the action');
select pg_temp.check((select count(*) from incidents) = 0, 'owner still cannot see the restricted incident');
update corrective_actions set status = 'completed', completion_notes = 'أضيفت نقطة استراحة';
select pg_temp.expect_error($$update corrective_actions set status = 'verified'$$, 'السلامة');
select pg_temp.expect_error($$update corrective_actions set due_date = current_date + 30$$, 'الحالة');
select pg_temp.as_user((select safe from u6));
select pg_temp.expect_error($$update corrective_actions set status = 'verified'$$, 'الفعالية');
update corrective_actions set status = 'verified', effectiveness_check = 'لا إصابات مشابهة في الكورس التالي';
update incidents set investigation_status = 'closed', root_cause = 'أرض وعرة', closure_notes = 'تمت المعالجة';
select pg_temp.check((select closed_at is not null and closed_by = (select safe from u6) from incidents), 'incident closed');
delete from incidents;
select pg_temp.as_service();
select pg_temp.check((select count(*) from incidents) = 1, 'incidents are never deleted');
select pg_temp.check((select count(*) from notifications where kind = 'ops_corrective' and user_id = (select own from u6)) = 1, 'owner notified of action');

-- lessons learned and quality checks
select pg_temp.as_user((select pm from u6));
insert into lessons_learned(course_id, category, observation, recommendation) values ((select a from k6), 'logistics', 'تأخر الحافلة 30 دقيقة', 'تأكيد المورد قبل يومين');
select pg_temp.expect_error($$insert into quality_checks(course_id, result) values ((select a from k6), 'pass')$$, 'row-level security');
select pg_temp.as_user((select safe from u6));
select pg_temp.expect_error($$insert into quality_checks(course_id, result) values ((select a from k6), 'fail')$$, 'check');
insert into quality_checks(course_id, result, score, findings) values ((select a from k6), 'minor_findings', 85, 'نقص في توثيق التسليم');
select pg_temp.check((select project_id is not null from quality_checks), 'quality check linked to project');
