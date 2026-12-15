# Feature status

Legend: ✅ complete and tested · 🟡 partial · ⏳ not started (planned phase)

## Phase 1 — Foundation
| Feature | Status |
|---|---|
| Organization settings | ✅ |
| 14 departments, 30 job titles, department managers | ✅ |
| 9 roles, 41 permissions, editable permission matrix | ✅ |
| User ↔ department / title / ops role / manager, with membership history | ✅ |
| Self-promotion and privilege-escalation guards | ✅ (DB tests) |
| Audit trail (old/new values) on all ops tables, audit view | ✅ |

## Phase 2 — Delivery core
| Feature | Status |
|---|---|
| Clients (codes, duplicate check, soft delete, project link) | ✅ |
| Projects: list, filters, detail tabs, weighted/manual progress, risk, closing gate | ✅ |
| Programs and courses (cohorts), course lifecycle with DB gates, course board | ✅ |
| Milestones, deliverables (submit/approve, no self-approval), client requirements | ✅ |
| Task templates: about 80 standard tasks (§5.3), versioning, sync, copy set, choose set when generating | ✅ |
| Task generation for project/program/course, no duplicates, relative due dates, checklists | ✅ |
| Task Center: list/board (drag)/calendar, filters, sorting, paging, bulk status/assign, CSV export (audited) | ✅ |
| Task detail: update with reason, blocker, next action, checklist, comments, history, dependencies (cycle-safe), subtasks, RACI, approval | ✅ |
| Overdue (derived), notifications on assignment and block | ✅ |
| Dashboard (clickable KPIs, by status, by department, upcoming courses, missing GO, recent updates) | ✅ |
| Global search (codes and names, RLS-aware) | ✅ |
| Budget visible only to finance | ✅ (DB tests) |
| Timeline (Gantt) view of tasks | ⏳ Phase 7 |
| Saved filters | ⏳ Phase 7 |

## Phase 3 — Course operations: readiness, GO/NO-GO, people
| Feature | Status |
|---|---|
| Readiness categories (9) and standard readiness items (26, 12 safety-critical), editable in Templates | ✅ |
| Generate a course's readiness checklist (no duplicates), owners, departments, due dates, evidence, comments | ✅ |
| Readiness % = ready ÷ applicable (N/A excluded, partial = not ready), kept on the course | ✅ (DB tests) |
| Open items and open critical items with owners | ✅ |
| GO/NO-GO decision: maker, date, reason, readiness snapshot, open items, review date, history, audit, notifications | ✅ (DB tests) |
| GO blocked while a critical item is open or below the policy minimum; override only if policy allows, with `readiness.override` and a written justification | ✅ (DB tests) |
| GO withdrawn automatically if a critical item stops being ready | ✅ (DB tests) |
| Instructors: profile, competencies, first-aid expiry, availability | ✅ |
| Course instructor assignments: roles, status, briefing/evaluation, overlap conflicts blocked on confirm | ✅ (DB tests) |
| Participants: profiles, enrolment, registration status, groups (capacity), daily attendance, pre/post assessment, consent | ✅ |
| Sensitive participant data in a separate table, `participants.view_sensitive` only, audited by field name | ✅ (DB tests) |
| Field app keeps working with the tightened participant visibility | ✅ (live check) |

## Phase 4 — Logistics, assets, safety, quality (`0006_logistics_safety.sql`)
| Feature | Status |
|---|---|
| Suppliers, sites, logistics requirements (transport, accommodation, catering, site booking) per course | ✅ |
| Assets register linked to the field equipment module; course equipment allocation with issue/return and overlap checks | ✅ (DB tests) |
| Maintenance records; assets under maintenance cannot be allocated | ✅ (DB tests) |
| Risk assessments (likelihood × impact), emergency plans per course | ✅ |
| Incidents with restricted visibility (`incidents.view_restricted`), corrective actions, lessons learned, quality checks | ✅ (DB tests) |

## Phase 5 — Finance (`0007_finance.sql`)
| Feature | Status |
|---|---|
| Budgets and budget lines by cost category, per project/course/initiative | ✅ |
| Purchase requests, commitments, expenses; approval with separation of duties (no self-approval) | ✅ (DB tests) |
| Variance (planned / committed / actual), budget alerts at thresholds | ✅ (DB tests) |
| Financial closure gate before project closing | ✅ (DB tests) |

## Phase 6 — Internal operations (`0008_internal_ops.sql`)
| Feature | Status |
|---|---|
| Development initiatives (9 areas), linked tasks/budgets/expenses, deliverables with independent approval, completion gate | ✅ (DB tests) |
| SOP register: versions, independent approval, publish supersedes the old version, approved docs immutable | ✅ (DB tests) |
| Internal requests between departments, routed to department managers, resolution required | ✅ (DB tests) |
| Recurring task rules; next occurrence generated on completion, no duplicates | ✅ (DB tests) |
| Meetings (minutes required when held), actions → tasks with status sync | ✅ (DB tests) |
| Issues with escalation, decisions (immutable once decided), change requests (independent approval) | ✅ (DB tests) |

## Phase 7 — Control, reporting, hardening (`0009_control.sql`)
| Feature | Status |
|---|---|
| Control dashboard (`ops_control_summary`): safety, finance, development, internal — each gated by permission | ✅ |
| 9 operations reports with filters; Excel / CSV / PDF export via `/api/ops/report` (permission-checked, audited) | ✅ (live) |
| Notification rules (9, in-app) and a daily scan via pg_cron at 04:10 UTC; manual "run now" in Settings | ✅ (DB tests) |
| Attachments: private bucket, type/size checks, visibility follows the parent record | ✅ (DB tests + live) |
| Saved views (own or shared) on Task Center and registries | ✅ |
| Import with preview and validation (clients, suppliers, sites, assets, items) from CSV/Excel; import log | ✅ (live) |
| English UI toggle (LTR); static strings translated, some composite/dynamic strings stay Arabic | ✅ partial |
| Rate limiting on all server routes; security headers | ✅ (live) |
| External email/SMS notifications | ❌ needs a provider integration |

## Management layer (`0010_management.sql`)
| Feature | Status |
|---|---|
| One grouped menu for the whole platform (side menu on desktop, tab bar + full menu on phones), shown per role and permission | ✅ (live) |
| Operations dashboard is the home page for anyone with an operations role | ✅ |
| Executive dashboard: delivery, satisfaction, instructor utilization, sales pipeline, revenue and margin by client/project, discipline, safety | ✅ (DB tests + live) |
| Project contract value (revenue), visible to `finance.view`, set by `finance.manage` | ✅ (DB tests) |
| Approval delegation for a period (approve/decide permissions only, one level, revocable, notified, audited) | ✅ (DB tests) |
| Browser error log for the admin (`/admin/errors`) and a friendly error screen | ✅ |
| Phone push alerts for operations notifications (every 10 minutes, quiet hours respected) | ✅ |
| Live smoke test in the repo (`npm run test:e2e`) | ✅ |
| WhatsApp/email to staff | ❌ needs the WhatsApp Cloud API / email provider keys |

## Operations organization (`0011_operations_org.sql`)
| Feature | Status |
|---|---|
| Hierarchy: director's office → 5 directorates → sections; managed in Settings as a tree | ✅ (DB tests + live) |
| Directorate managers see all their sections; section heads see only their section | ✅ (DB tests) |
| Department lists grouped by directorate; a directorate filter includes its sections | ✅ |
| Upper management role: enters operating requests, reads the numbers | ✅ (DB tests) |
| Projects shown as operating requests (entity, program type, participants, cohorts, dates, city) | ✅ |
| Finance, clients, contract value and sales hidden from the operations interface (data kept) | ✅ |

## Acceptance tests (spec §14)
Scenarios covered by `tests/db/*.test.sql`:
- Client → project → programs → courses.
- Task generation without duplicates.
- Filtering by department and course.
- Restricted visibility for an unrelated user and for a task owner.
- Blocked tasks need a reason.
- History with reasons; dependency cycles rejected.
- Templates do not silently change existing tasks.
- Course and project closing gates.
- No self-approval; budget restriction; audit with old/new.
- Readiness % calculation (test 9), GO blocked by an open critical item (test 10), the decision recorded with maker, date and reason (test 11), participants and instructors added and linked to a course (test 12).

They were also exercised end to end on the live site with a browser.

Tests 13–25:
- 13 equipment allocation and return, 14 risk + incident + corrective action — `60_logistics_safety`.
- 15 budget, lines, commitment, expense; 16 variance; 17 closing a course while the project stays open; 18 closing the project after its requirements — `20_delivery`, `70_finance`.
- 19 development initiative with linked tasks, 20 recurring task and its next occurrence, 21 meeting with decisions and follow-up tasks — `80_internal`.
- 22 permissions at the API level, 23 sensitive data hidden from unauthorised users — every test file calls the database as different users (RLS); `/api/ops/report` re-checks permissions.
- 24 Excel/CSV export of permitted data only — reports run with the caller's RLS (live check).
- 25 search, filters and paging — server-side paging and indexes; checked live.

## Quality, KPIs and weather (`0012_quality_weather.sql`)
- **Directorate dashboards** (`/ops/dashboards`): one headline KPI per directorate, "needs action now" alerts first, then supporting KPIs and lists. Targets live in `kpi_targets` (editable by `settings.manage`); status is green / amber / red against target. The executive page adds capacity for the next 3 months and the org KPIs (`org_kpis`).
- **Participant forms**: the post-course form (`/f/[token]`) rates the experience, each confirmed instructor (clarity, safety, rapport, group management, motivation), each activity (benefit, enjoyment) and a self-assessment. `/a/[token]?p=pre|followup` collects the pre-course and one-month follow-up self-assessments; the journey engine sends both links.
- **Leader report** (course → «تقرير ما بعد الكورس»): instructor reviews with strengths / improvements, activity success, logistics review (yes/no + supplier) and bus trips (planned / departed / arrived). Participants never rate logistics.
- **Instructor card** (`/ops/instructor`): per-item scores (participants and leader weigh equally), strengths, needs, recent courses, comments. An item under 3.5 in two consecutive courses raises a training need, with a one-click development initiative.
- **Weather**: forecasts are fetched per site from 9 days before a course (every journey tick, cached 3h; «تحديث الآن» forces a fetch). `weather_rules` (editable in Safety → «قواعد الطقس») match forecast values against activity tags (`activities.weather_tags`). A match within 72h adds the critical readiness item «مراجعة الطقس» (blocks GO) and notifies safety and the course lead; safety records proceed / modify / postpone. A morning summary is sent while a course runs. Incidents keep the day's weather.

## Work rhythm (`0013_work_rhythm.sql`)
- Home per directorate (`/ops`): my alerts, my tasks, headline KPI + 3, this week's courses, directorate quick action. The office (OPS) keeps the full operations home. Management can preview each directorate's home (`?as=CODE`).
- Bottom bar: home and tasks first, two tabs of the user's section, then «المزيد».
- Dashboards: headline + 3 supporting KPIs; the rest under «تفاصيل». KPIs with too small a sample show «قيد القياس» (grey) instead of red.
- Alerts (`ops_alerts`): one owner (section head → directorate head → ops director), a deadline per type, «تم» / «تأجيل» with a reason (max 14 days) / «إسناد». Escalated once when overdue.
- Collaborators: instructors with `employment_type = collaborator`. Calls (`/ops/calls`) invite suitable collaborators in waves over WhatsApp with a public answer page (`/i/[token]`). Fair rotation (recent courses lower the rank), one seat per wave for a newcomer, and no lead role before two rated courses.
- Course lead: checklist before / during / after (`my_lead_courses`), reminders on day 2 and 5 after the end if the report is missing.
- Field course page: bus departed/arrived buttons, incident report, link to the post-course report.
- Instructor scorecard shows «قيد القياس» under 10 responses and 2 rated courses.
- Weekly summary to each directorate head on Sunday morning (in-app notification).
- Not yet: collaborator fees are not recorded.
