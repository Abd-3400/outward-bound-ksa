# Permissions

Permissions are `module.action` keys. Roles get default sets, and an admin can change any role except System Administrator in **Settings → Roles & permissions** (the matrix). Changes take effect immediately and are audited.

| Permission | Meaning |
|---|---|
| settings.manage | Organization settings |
| users.manage | Link users to departments, titles, ops roles, managers |
| roles.manage | Edit roles and the permission matrix |
| departments.manage | Departments and job titles |
| audit.view | Full audit log |
| clients.view / create / edit / delete | Clients |
| sites.manage | Sites |
| projects.view_all / create / edit / delete | Projects (edit includes milestones, deliverables, requirements) |
| projects.approve | Approve deliverables, close projects |
| programs.manage, courses.manage | Programs, courses and course lifecycle moves |
| tasks.view_all / view_department | Task visibility beyond your own |
| tasks.create | Create tasks, generate from templates |
| tasks.edit_all / edit_department | Edit any task / your department's tasks |
| tasks.assign | Assign people and roles |
| tasks.delete | Delete tasks |
| tasks.approve | Approve completed tasks that require approval |
| templates.view / manage | Task templates (manage = edit, copy, sync) |
| reports.view / export | Reports; CSV export (exports are audited) |
| finance.view / manage / approve | Budgets (view masks the project budget; manage sets it) |
| safety.view / manage, incidents.view_restricted | Safety, risks, incidents (restricted details need view_restricted) |
| readiness.manage / decide | Readiness items / GO-NO-GO decision; decide also allows marking critical items N/A |
| readiness.override | Record GO despite open critical items, only if org policy allows, with written justification |
| participants.view / manage | Participant profiles, enrolment, groups, attendance |
| participants.view_sensitive | Emergency contact and relevant requirements (separate table, audited) |
| instructors.view / manage | Instructor profiles and course assignments |
| development.view / manage, internal.manage | Initiatives, deliverables approval / internal requests, recurring rules |
| decisions.decide | Decide on decisions (or the decision owner) |
| sops.approve | Approve SOPs (not the author) |

## Default role sets

| Role | Highlights |
|---|---|
| System Administrator | Everything |
| Operations Director | Sees everything; approves projects and tasks; finance view/approve; GO/NO-GO; audit |
| Project Manager | Creates and runs projects, programs, courses and tasks; assigns; exports; finance view (not budget edit) |
| Department Manager | Their department's tasks: view, create, update, assign |
| Task Owner | Only tasks assigned to them; can report status/progress/blockers, comment, tick checklists |
| Finance | Department tasks; finance view, manage and approve |
| Safety Officer | All tasks visible; safety, incidents and readiness |
| Quality / Auditor | Read everything including audit; export |
| Viewer | Read-only |

## Delegation
Anyone with an operations role can delegate, for up to 90 days, the approval and decision permissions (`*.approve`, `*.decide`) their own role has. `users.manage` holders can set one up for someone else. Separation of duties still applies to the delegate.

## Rules that do not depend on the matrix
- Nobody can raise their own permissions or grant a role with permissions they do not hold.
- Nobody approves their own work (deliverables and tasks).
- Legacy field-app admins have every permission.
- GO is never possible while a critical safety item is open, unless an override is allowed by policy (Settings → GO rules, off by default) and documented.
- New in Phase 3: the Operations Director and Project Manager get participants and instructors view/manage (the Director also gets sensitive data). Department Manager, Safety Officer and Quality get view. Nobody gets `readiness.override` except the System Administrator.
