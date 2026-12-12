# Assumptions and design decisions

Decisions taken where the master prompt left a choice open or where it conflicted with the existing project.

1. **Stack.**
   - The spec suggests Prisma or an ORM. The existing project already uses Supabase with SQL migrations and RLS, and the spec says to keep an existing stack.
   - So there is no ORM: the schema is SQL migrations, and the database enforces the rules (RLS, triggers, RPCs).
2. **Two kinds of "role".**
   - *Permission roles* (`roles`: system_admin, ops_director, project_manager, …) control what a user may do.
   - *Functional positions* (`job_titles`, belonging to a department) say who is responsible for a piece of work.
   - Every `*_role_id` column that means "responsible party" (for example `tasks.responsible_role_id`, `projects.project_manager_role_id`) references `job_titles`.
   - A user's permission role is `profiles.ops_role_id`.
3. **Legacy admin.**
   - `profiles.role = 'admin'` (from the field app) keeps full access: `has_perm()` returns true.
   - The migration also gives existing admins the `system_admin` ops role.
4. **Ops access.**
   - Only users with an ops role (or legacy admins) see `/ops`.
   - Field-only users (trainers, warehouse, bus supervisors) are unaffected until an admin gives them an ops role in Settings → Users.
5. **Courses are shared.**
   - The existing `courses` table is extended rather than duplicated, so a delivery course and the field course (equipment, evaluations, reports) are the same record. "صفحة الميدان" links to it.
   - `lifecycle_status` is separate from the field app's `status`.
   - The allowed `days` range was relaxed to 1–60.
   - Field courses created before this module have no project. They show as "غير مرتبط" and can be linked to a program from the course page.
6. **Overdue is derived, never stored.** `tasks_v.is_overdue` = due date before today in Asia/Riyadh and status not completed/cancelled. Nothing can drift.
7. **Progress** (spec §11).
   - Weighted: Σ(weight × progress) ÷ Σ weight, over non-cancelled top-level tasks.
   - A project can switch to manual progress.
   - Completing a task forces 100%.
8. **Task history** is one generic table (`field`, `old_value`, `new_value`, `reason`) rather than a status-only table. It covers status, due date, assignee, role, department, priority, progress and approval.
9. **Templates.**
   - Generating tasks from templates never creates duplicates: there are unique indexes per template per course/program/project.
   - Editing a template bumps its version and **does not** change tasks already generated. A user with `templates.manage` may push the new version to tasks that have not started ("مزامنة").
   - Template *sets* (for example `standard`, or a copy adapted for a course type) can be copied and chosen when generating.
10. **Lifecycle gates (database-enforced).**
    - A course reaches `go` only with a GO decision.
    - It reaches `in_progress` only from `go`, and `completed` only from `in_progress`.
    - It reaches `closed` only from completed/cancelled with no open tasks.
    - A project is completed only by `projects.approve` holders, and only when every course is closed/cancelled, every task is done and every deliverable is approved or cancelled.
11. **No self-approval.**
    - A deliverable cannot be approved by whoever submitted it.
    - A task cannot be approved by its assignee.
    - A rejected task returns to "in progress".
12. **Sensitive data.**
    - The project budget is readable only by `finance.view` holders and editable only by `finance.manage` holders. The column itself is not granted to app users; `projects_v` masks it.
    - Participant emergency/requirement data follows the same pattern (Phase 3). Incident details do too (`incidents.view_restricted`).
13. **Soft delete.**
    - Clients, projects, programs, courses and tasks use `deleted_at`.
    - Soft-deleting a task requires `tasks.delete`.
    - A client with projects cannot be deleted; it should be made inactive.
14. **Online-only.** The ops module needs a connection. Only the field app is offline-first, because ops work happens in the office.
15. **Language.** Arabic is complete. Every reference table has `name_en`, The English switch (header and login page) translates the interface in the browser from `src/lib/i18n/en.json`; data entered in Arabic stays Arabic, and a few composite strings may not translate.
16. **Statuses and priorities** are fixed lists (check constraints). Changing them is a migration, not a setting. This keeps the lifecycle gates trustworthy.
17. **Seed data.**
    - Only reference data is seeded: 14 departments, 30 job titles, 9 roles, 41 permissions, about 80 standard task templates and one organization row.
    - There are no clients, projects, people or metrics (spec §13).
18. **Codes** (P-0001, PG-0001, C-0001, T-000001, CL-0001) come from a counter table under a row lock, so they are gap-free per prefix in normal use and never reused.
19. **Readiness %** counts only ready items over applicable items. "Partial" counts as not ready, and N/A is excluded. GO is not 100%: the decision is a separate, recorded act.
20. **Critical = safety-critical.** Any open critical item blocks GO. An override exists only if the organization enables it in settings (off by default), the user holds `readiness.override`, and they write a justification of at least 20 characters. It is audited.
21. **GO is withdrawn automatically** (back to readiness review, with a recorded automatic decision and notifications) if a critical item stops being ready after GO.
22. **Enrolment** reuses the field app's `participants` table, linked to a reusable `participant_profiles` record. Groups map to the field app's team number.
23. **Sensitive participant data** lives in its own table and is visible only with `participants.view_sensitive`. The audit records which fields changed, never the values.
24. **Instructor conflicts.** Overlapping proposed assignments are shown as warnings. Confirming an overlapping assignment, or assigning an inactive or unavailable instructor, is rejected.
25. **Scope split.** The spec's Phase 3 also lists sites, logistics, equipment and safety registers. They are delivered in Phases 4 and 5.
26. **Notifications.** Notification rules send in-app notifications only. Email/SMS needs a provider (not configured). The daily scan runs at 04:10 UTC (07:10 KSA).
27. **Attachments.** Max 10 MB; PDF, images, Office documents, CSV and text. Files are private and opened through short-lived signed links.
28. **Import.** Supported for reference data (clients, suppliers, sites, assets, items). Projects, courses and people are created in the app so that their rules and links are applied.
