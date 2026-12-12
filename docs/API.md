# API and services

The app uses Supabase's auto-generated REST API (PostgREST) through `@supabase/supabase-js`. Every call runs as the signed-in user, so RLS and triggers apply to every request. There is no privileged server route for the ops module.

## Tables and views used by the ops UI
| Resource | Read | Write |
|---|---|---|
| `projects_v` | list/detail (with progress and counts) | — |
| `projects` | id/code/name/status lookups (budget column not readable) | insert/update (`projects.create/edit`) |
| `programs`, `courses` | lists and details | `programs.manage`, `courses.manage` |
| `tasks_v` | Task Center, filters, CSV export | — |
| `tasks` | — | insert (`tasks.create`), update (see RLS) |
| `task_checklist_items`, `task_comments`, `task_dependencies`, `task_assignments`, `task_history` | task detail | as per RLS |
| `project_milestones`, `project_deliverables`, `client_requirements` | project tabs | `projects.edit` (approval: `projects.approve`) |
| `task_templates` | templates page | `templates.manage` |
| `clients` | `clients.view` | create/edit |
| `departments`, `job_titles`, `roles`, `permissions`, `role_permissions`, `profiles`, `membership_history` | settings | `*.manage` |
| `task_dept_stats` | dashboard | — |
| `audit_log` | `audit.view` | export entries are inserted by the client |

## RPCs (`supabase.rpc(name, args)`)
| Name | Args | Returns |
|---|---|---|
| `generate_tasks` | `{ p_course? , p_program?, p_project?, p_template_set? }` | number of tasks created |
| `sync_template_tasks` | `{ p_template }` | number of tasks updated |
| `copy_template_set` | `{ p_src, p_dst }` | number of templates copied |
| `course_progress` | `{ c }` | weighted % |
| `project_progress` | `{ p }` | % |
| `can_update_task` | `{ t }` | boolean (used to show/hide the update panel) |
| `touch_last_login` | — | records last login |
| `generate_readiness` | `{ p_course, p_template_set? }` | number of items created |
| `course_readiness` | `{ c }` | readiness % |
| `open_critical_items` | `{ c }` | JSON list of open critical items |
| `decide_go_no_go` | `{ p_course, p_decision, p_reason, p_review_due?, p_override? }` | decision id |
| `instructor_conflicts` | `{ p_instructor, p_course }` | overlapping assignments |

| `initiative_progress` | `{ i }` | % |
| `generate_recurring_tasks` | `{ p_rule, p_until }` | tasks created (`internal.manage`) |
| `meeting_action_to_task` | `{ p_action }` | task id |
| `ops_control_summary` | — | JSON control figures |
| `executive_summary` | `{ p_from, p_to }` | JSON executive dashboard (`reports.view`; money needs `finance.view`, incidents `safety.view`) |
| `my_permissions` | — | effective permission keys (role + active delegations) |
| `run_notification_scan` | `{ p_force }` | notifications sent (`settings.manage`) |

Errors are raised in Arabic by the database (for example "لا يمكن اعتماد مهمة مسندة إليك") and shown to the user as-is.

## Server routes (operations)
`GET /api/ops/report?type=&format=json|xlsx|csv|pdf&from=&to=&project=&department=` — needs `reports.view`, the report's own permission (finance/safety) and `reports.export` for files. Runs with the caller's RLS. Exports are audited. 30 requests/min per user.

## Rate limits
Every API route is limited through `src/lib/ratelimit.ts` (fixed window in `rate_limits`, returns 429, fails open if the DB is unreachable): ai-report 30/min per IP + 10 per 10 min per user, admin/users 20/min, reports/export 20/min, journey/action 60/min, journey/tick 10/min, voice 120/min, whatsapp 300/min.

## Server routes (field app)
`/api/ai-report`, `/api/reports/export`, `/api/whatsapp/webhook`, `/api/voice/webhook`, `/api/admin/*`. See README.
