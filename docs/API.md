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

Errors are raised in Arabic by the database (for example "لا يمكن اعتماد مهمة مسندة إليك") and shown to the user as-is.

## Server routes (field app, unchanged)
`/api/ai-report`, `/api/reports/export`, `/api/whatsapp/webhook`, `/api/voice/webhook`, `/api/admin/*`. See README.
