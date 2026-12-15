# Database design

Migrations: `supabase/migrations/0001_schema.sql` (field app), `0002_*`, `0003_journey.sql` (participant journey), and **`0004_ops_foundation.sql`** (operations system, phases 1–2, plus hooks for later phases).

## Entity relationships (phases 1–2)

```
organizations
departments 1─* job_titles                 roles *─* permissions (role_permissions)
     │              │                          │
profiles ── department_id, job_title_id, ops_role_id, manager_id ── membership_history
clients 1─* projects 1─* programs 1─* courses           sites 1─* courses (location_id)
                 │ 1─* project_milestones / project_deliverables / client_requirements
tasks ── project_id / program_id / course_id / parent_task_id / template_id
  ├─* task_checklist_items   ├─* task_comments   ├─* task_history
  ├─* task_assignments (RACI, one active accountable)
  └─* task_dependencies (predecessor → successor, cycle-checked)
task_templates (template_set, applies_to, version) ─→ tasks
audit_log (every insert/update/delete with old/new)   code_counters (P, PG, C, T, CL)
```

## Tables added in 0004

| Table | Purpose | Key rules |
|---|---|---|
| organizations | Organization profile (timezone Asia/Riyadh, SAR) | One row |
| roles, permissions, role_permissions | RBAC: 9 system roles, 41 `module.action` permissions | System admin always has every permission |
| departments, job_titles | 14 departments, 30 positions; department `manager_role_id` → job_titles | Unique (department, name) |
| profiles (+cols) | department_id, job_title_id, ops_role_id, manager_id, last_login_at | `guard_profile_update`: no self-promotion; you cannot grant a role holding permissions you lack |
| membership_history | Every change of role, department, title, manager or active flag | Written by trigger |
| clients | client_code CL-, contact, status, soft delete | Unique name among non-deleted |
| sites | site_code S-, type, capacity | |
| projects | project_code P-, client, dates, status, priority, risk, budget, progress method | Closing gate; budget masked/guarded |
| programs | program_code PG-, objectives, outcomes, weight | |
| courses (+cols) | course_code C-, project, program, cohort, type, site, planned participants, coordinator role, lifecycle_status, readiness %, GO decision, weight | Lifecycle gate; project derived from program |
| project_milestones, project_deliverables, client_requirements | Project scope tracking | Deliverable approval needs `projects.approve`, no self-approval |
| task_templates | Set, level, phase, department, title, relative due days (from start/end), weight, safety flag, checklist, version | Version bump on edit |
| tasks | task_code T-, workstream (delivery / internal_development / internal_task), hierarchy, department, role, assignee, reviewer, status, priority, progress, weight, safety, dates, next action, blocker, approval | See triggers below |
| task_checklist_items, task_comments, task_history, task_dependencies, task_assignments | Task detail | |
| code_counters | Gap-free human codes | |

### Constraints on `tasks`
- `tasks_single_owner`: a task belongs to at most one of course, program or project-only scope.
- `tasks_workstream_owner`: delivery tasks need a project; internal tasks must not have one.
- `tasks_blocked_reason`: a blocked task needs a blocker description.
- Unique template indexes per course, program and project: generation cannot duplicate.

### Triggers
- `tasks_before`:
  - Assigns codes and derives project/program from the course and the department from the role.
  - Completion sets 100% and `completed_at`; unblocking clears the blocker.
  - Task owners may only report progress. Changing the assignee needs `tasks.assign`. Approval needs `tasks.approve` and not being the assignee. Soft delete needs `tasks.delete`.
- `tasks_after`:
  - Writes the history entries and keeps the accountable RACI row in sync.
  - Notifies on assignment and on a block.
- `guard_course_lifecycle`, `guard_project_close`, `guard_deliverable`, `guard_project_budget`, `guard_dependency_cycle`, `bump_template_version`.
- `touch_row` (updated_at/by) and `audit_row` (audit_log with old/new, changed keys only on update) run on every ops table.

### Views
- `tasks_v` (security_invoker): task + names + derived `is_overdue`.
- `projects_v` (security barrier): visibility enforced by `can_see_project`; budget only for `finance.view` holders; progress and task counts.
- `task_dept_stats` (security_invoker): dashboard counts per department.

### RPCs
| Function | Who | Does |
|---|---|---|
| `generate_tasks(p_course, p_program, p_project, p_template_set)` | `tasks.create` + can see the project | Creates tasks + checklists from templates, due dates relative to start/end, no duplicates; returns the count |
| `sync_template_tasks(p_template)` | `templates.manage` | Pushes the template's current version to not-started tasks |
| `copy_template_set(p_src, p_dst)` | `templates.manage` | Copies a template set |
| `project_progress(id)`, `course_progress(id)` | anyone who can see it | Weighted progress |
| `has_perm(key)`, `my_department()`, `can_see_project`, `can_see_task`, `can_update_task` | internal helpers | Used by RLS |

## Row-level security (summary)
- **Projects:** visible with `projects.view_all`; otherwise to the project manager, or to someone holding a task in it (their own, or their department's with `tasks.view_department`).
- **Tasks:**
  - Visible with `tasks.view_all`, to the assignee, to the department (with `tasks.view_department`) and to the project manager.
  - Updatable by the assignee, by `tasks.edit_all` holders, and by department-scoped edit/assign holders.
- **Clients:** require `clients.view`. Writes require create/edit.
- **Settings tables** (departments, roles, permissions): readable by ops users; writable only with the matching `*.manage` permission.
- **Audit log:** readable with `audit.view` (or legacy admin).

## Tables added in 0005 (Phase 3)
- `readiness_categories`, `readiness_item_templates` (template set, category, department, critical flag, relative due days).
- `course_readiness_checks` (one per course per template; status not_ready/partial/ready/not_applicable; evidence, comments, checked by/at).
- `go_no_go_decisions` (append-only: decision, reason, readiness %, open critical items JSON, open item count, override flag and justification, automatic flag, maker user and role, review date).
- `instructors`, `course_instructors` (role, status, briefing, evaluation).
- `participant_profiles`, `participant_sensitive` (emergency contact, relevant requirements), `participant_groups`, `attendance_records`.
- The existing `participants` table is the enrolment record. It gained profile, registration, attendance, group, assessment and consent columns, so the field app keeps working.

Key rules:
- `course_readiness(c)` = ready ÷ non-N/A.
- `decide_go_no_go` is the only way to change a course's decision columns. `guard_course_decision` enforces this through the `obksa.ctx` setting.
- `readiness_after` recalculates the course %. It withdraws a GO automatically if a critical item stops being ready.
- Critical items can be marked N/A or un-flagged only with `readiness.decide` and a comment.
- Group capacity and the attendance date range are enforced by triggers. Confirming an instructor on an overlapping course is rejected.
- Views (security invoker): `course_readiness_v`, `course_participants_v`, `course_instructors_v`.
- RLS: readiness follows course visibility and the item owner; decisions are read-only; sensitive data needs `participants.view_sensitive`. The `participants` read policy was tightened to field staff of the course, or `participants.view` plus course visibility.

## Tables added in 0006 (logistics, assets, safety)
`suppliers`, `logistics_requirements`, `assets`, `course_equipment_allocations`, `maintenance_records`, `risk_categories`, `incident_types`, `risk_assessments`, `emergency_plans`, `incidents` (restricted), `corrective_actions`, `lessons_learned`, `quality_checks`. Views: `assets_v`, `course_allocations_v`, `risk_register_v`, `course_ops_summary_v`.

## Tables added in 0007 (finance)
`cost_categories`, `budgets`, `budget_lines`, `purchase_requests`, `financial_commitments`, `expenses`, `financial_closures`. Views: `commitments_v`, `budget_lines_v`. Approvals are by a different user than the requester.

## Tables added in 0008 (internal operations)
`development_areas`, `development_initiatives`, `development_deliverables`, `sop_documents`, `internal_requests`, `recurring_task_rules` (+ `tasks.recurring_rule_id`, unique per due date), `meetings`, `meeting_actions`, `issues`, `decisions`, `change_requests`. FKs to `development_initiatives` from tasks, budgets, purchase requests, commitments and expenses. Views: `initiatives_v`, `sop_register_v`, `recurring_rules_v`; `tasks_v` recreated with initiative columns.

## Tables added in 0009 (control)
- `notification_rules` (9 keys) + `run_notification_scan()`; pg_cron job `ops-notification-scan` daily 04:10 UTC. Dedupe keys are per day/week.
- `saved_views` (owner, or shared).
- `attachments` + private storage bucket `ops-attachments` (10 MB, allowed MIME list). Read access follows `can_see_entity(type, id)`.
- `rate_limits` + `rate_limit_hit()` (service role only, used by API routes).
- `import_logs`.
- `ops_control_summary()` returns the dashboard control figures, each section gated by permission.

## Added in 0010 (management)
- `projects.contract_value` — revenue; masked in `projects_v` and not granted on the base table, like `budget_amount`.
- `approval_delegations` (+ `approval_delegations_v`) — `has_perm()` also grants `*.approve` / `*.decide` that the delegator's role holds, while a delegation is active. One level only.
- `client_errors` — browser errors (insert by any user, read by admins; 30 per user per 10 minutes; pruned after 90 days).
- `executive_summary(from, to)`.

## Added in 0011 (operations organization)
- `departments.parent_id`, `departments.kind` (`office` | `directorate` | `section`). Trigger `guard_department_tree`: a section's parent must be a directorate; directorates and the office have no parent; a directorate with sections cannot be demoted.
- Structure: office «مكتب مدير التشغيل» (OPS); directorates PRG (programs & projects), INS (instructors), PTC (participants), SAS (sites & safety), LGS (logistics); 14 active sections. QUAL, OPEX and ADMIN were merged (all references moved); FIN and PROC are inactive, since finance and procurement belong to the upper level.
- One manager title per unit (`manager_role_id`), named «مدير …» for a directorate and «رئيس …» for a section.
- `in_my_scope(uuid)` replaces direct comparisons with `my_department()` in the visibility functions and policies.
- Role `upper_management`.
- The operating request on `projects`: `requesting_entity`, `program_type`, `planned_participants`, `planned_cohorts`, `preferred_city`. `projects_v.client_name` = the requesting entity, or the linked client's name for older rows.

## Notes on earlier placeholders
- `tasks.workstream` and `tasks.development_initiative_id` now have their FK (0008).
- `client_requirements.evidence_attachment_id` can point to a row in `attachments`.
- Finance, safety, incident and participant-sensitive permissions are already seeded and mapped to roles.

## Added in 0012 (quality, KPIs, weather)
- `kpi_targets`, `kpi()` helper; dashboard functions `dash_office|prg|ins|ptc|sas|lgs`, `directorate_dashboard(code, from, to)`, `org_kpis(from, to)`.
- Evaluations: `instructor_feedback`, `activity_feedback`, `participant_assessments` (pre / post / followup), `instructor_reviews`, `activity_reviews`, `course_logistics_reviews`, `bus_trips`. Views `instructor_course_items`, `instructor_flags`, `activity_course_scores` (no direct client access); RPCs `instructor_scorecard`, `course_activity_scores`.
- Public RPCs (anon, token-based): `get_feedback_form`, `submit_course_feedback`, `get_assessment_form`, `submit_assessment`.
- Weather: `weather_rules`, `course_weather`, `weather_decisions`, `incidents.weather`, `activities.weather_tags`, view `course_weather_risks`, `apply_weather_risks()` (service role), `record_weather_decision()`.

## Added in 0013 (work rhythm)
- `instructors.employment_type` (`staff` | `collaborator`).
- `instructor_calls`, `call_invites` (public token), `instructor_messages` (WhatsApp log, unique `dedupe_key`).
- `kpi_targets.min_n`; `kpi_sample`, `kpi_measuring`.
- `ops_alerts` (key = md5(title|href), owner, status open/done/snoozed/resolved, due, escalation) and `alert_routes` (title pattern → section, hours to act).
- Functions: `my_unit`, `call_candidates`, `send_call_wave`, `create_call`, `select_call_invite`, `close_call`, `get_call_invite`/`respond_call_invite` (anon), `advance_calls`, `sync_ops_alerts`, `act_on_alert`, `my_lead_courses`, `lead_reminders`, `weekly_digest`, `ops_cycle`.
- Trigger `collaborator_lead_guard`: a collaborator cannot be a confirmed lead before two rated courses.
