# OBKSA Operations Management System — Implementation Plan

Source of requirements: `OBKSA_Claude_Code_Master_Build_Prompt.md` (the master build prompt).
This system is built **inside the existing Outward Bound KSA field app** (Next.js + Supabase), as the spec asks for an existing project to be extended rather than replaced. The field app (equipment, evaluations, AI final reports, participant journey) keeps working unchanged; the operations system lives under `/ops`.

## Architecture

| Layer | Choice | Notes |
|---|---|---|
| UI | Next.js App Router, React 19, TypeScript, Tailwind | Arabic RTL by default. Pages are static client pages that read `?id=`. |
| Data | Supabase Postgres | All business rules live in the database: RLS, triggers, `security definer` RPCs. |
| Auth | Supabase Auth (email/password) | `profiles` holds the legacy field role and the new ops role. |
| Hosting | Vercel | `outward-bound-ksa.vercel.app` |
| Tests | `npm test` | Real Postgres 16 runs every migration plus SQL acceptance tests; Node unit tests. |

**Why the rules live in the database.** The browser talks to Supabase directly, so every permission check must hold even if someone calls the API by hand. Each rule in §7 of the spec is therefore enforced by RLS, a trigger or an RPC. The UI only hides what the database would refuse anyway.

## Phases

| Phase | Scope (spec §16) | Status |
|---|---|---|
| 1 | Foundation: organization, departments, job titles, roles, permissions, user mapping, membership history, audit, settings UI | **Done** |
| 2 | Delivery core: clients, projects, programs, courses, milestones, deliverables, client requirements, task templates, task generation, task center (list/board/calendar), task detail (checklist, comments, history, dependencies, subtasks, RACI, approval), dashboard, global search, CSV export | **Done** |
| 3 | Readiness & GO/NO-GO, participants, instructors and assignments | **Done** |
| 4 | Logistics, transport, accommodation, sites, equipment allocation (linking to the existing equipment module) | **Done** |
| 5 | Safety (risks, incidents with restricted visibility), finance (budgets, expenses, approvals) | **Done** |
| 6 | Internal operations: development initiatives, SOPs, internal requests, recurring tasks, meetings, decisions, issues | **Done** |
| 7 | Reports (Excel/PDF), notification rules, import with preview, English UI, rate limiting, hardening | **Done** |

Each phase ships only after its tests pass: SQL acceptance tests, a type check, a production build and a live check.

## Phase 1–2 delivery (what exists now)
- Migration: `supabase/migrations/0004_ops_foundation.sql`. It can be re-run safely; the test harness applies it twice.
- Screens:
  - `/ops`: dashboard.
  - `/ops/projects` and `/ops/project?id=`: project list and detail.
  - `/ops/program?id=`: program detail.
  - `/ops/courses` (list and board) and `/ops/course?id=`: courses.
  - `/ops/tasks` and `/ops/task?id=`: Task Center and task detail.
  - `/ops/clients`, `/ops/templates`, `/ops/settings`, `/ops/search`.
- Tests: `tests/db/10_foundation`, `20_delivery`, `30_deliverables`, `40_sensitive`, and `tests/unit/ops-labels`.

See `FEATURE_STATUS.md` for the item-by-item list.

## Phase 3 delivery
- Migration: `supabase/migrations/0005_course_operations.sql`. It can be re-run safely; the test harness applies it twice.
- Course screen tabs: readiness, GO/NO-GO decision, participants (enrolment, groups, attendance), instructors.
- Screens: `/ops/participants`, `/ops/participant?id=`, `/ops/instructors`, `/ops/instructor?id=`. Templates gained a "standard readiness list" tab. Settings gained "GO rules".
- Tests: `tests/db/50_course_ops`.
- The spec's Phase 3 also lists sites, logistics, equipment and safety. Here they remain Phases 4 and 5.

## Phase 4–5 delivery
- Migrations: `0006_logistics_safety.sql`, `0007_finance.sql`.
- Screens: `/ops/logistics`, `/ops/assets`, `/ops/safety`, `/ops/incident?id=`, `/ops/finance`, plus course and project tabs for logistics, equipment, safety and budget.
- Tests: `tests/db/60_logistics_safety`, `70_finance`.

## Phase 6 delivery
- Migration: `0008_internal_ops.sql`.
- Screens: `/ops/development`, `/ops/initiative?id=`, `/ops/internal` (requests, SOPs, recurring tasks, meetings, decisions), `/ops/meeting?id=`; project tab "issues".
- Tests: `tests/db/80_internal`.

## Phase 7 delivery
- Migration: `0009_control.sql`.
- Screens: `/ops/reports`, `/ops/import`; control blocks on `/ops`; Settings tab "notifications"; attachments on task, course, project, incident, initiative and meeting pages; saved views; English toggle in the header and on the login page.
- Server: `/api/ops/report`, `src/lib/ratelimit.ts` on every API route, security headers in `next.config.ts`.
- Tests: `tests/db/90_control`.
