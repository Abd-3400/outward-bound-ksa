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

## Later phases
| Feature | Phase |
|---|---|
| Logistics, transport, accommodation, site booking, equipment allocation | ⏳ 4 |
| Risks, incidents (restricted), emergency plans | ⏳ 5 |
| Budgets, expenses, approvals, variance | ⏳ 5 |
| Development initiatives, SOPs, internal requests, recurring tasks, meetings, decisions, issues | ⏳ 6 |
| Excel/PDF reports, import with preview, notification rules, English UI, rate limiting, attachments | ⏳ 7 |

## Acceptance tests (spec §14) covered so far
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
