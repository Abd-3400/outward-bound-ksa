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

## Designed for later phases
- `tasks.workstream` and `tasks.development_initiative_id` are ready for Phase 6. The FK is added when `development_initiatives` lands.
- `client_requirements.evidence_attachment_id` is ready for attachments (Phase 7).
- Finance, safety, incident and participant-sensitive permissions are already seeded and mapped to roles.
