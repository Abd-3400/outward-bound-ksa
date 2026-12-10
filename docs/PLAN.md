# Build plan — Outward Bound KSA platform

## Architecture
- **Next.js (App Router) + TypeScript + Tailwind**, deployed on **Vercel**.
- **Supabase**: Postgres (all business rules + Row Level Security), Auth (email/password), Storage (damage/loss photos).
- **Offline-first PWA**
  - `public/sw.js` caches the app shell and every page a user opens. Field pages are fully static and read their id from `?id=` / `?course=`, so one cached page works for any course.
  - `src/lib/offline.ts`: reads are cached in IndexedDB; writes go straight to Supabase when online, otherwise into an IndexedDB **outbox** that replays in order on reconnect. Queued writes are overlaid on cached reads, so users always see their own latest edits. IDs are generated on the device, so dependent inserts (order → lines) replay safely.
  - The daily evaluation form also keeps an unsaved draft on the device.
- **AI reports**: `POST /api/ai-report` (server only) reads the participant's data *as the trainer* (RLS applies), calls Claude with structured JSON output, saves a **draft**. The trainer edits, then approves.
- **Public report**: `/r/<token>`, rendered on the server through the `get_public_report(token)` SQL function. It returns data only for **approved** reports, and anonymous users cannot read any table directly.

## Data model (supabase/migrations/0001_schema.sql)
`profiles` (role) · `items` (category + quantity rule) · `activities` · `courses` · `participants` (report_token) · `course_day_activities` (plan) · `equipment_orders` + `order_lines` · `first_impressions` · `daily_evaluations` (5 criteria, default 3) · `team_days` (activities done + completed flag) · `reports` · `audit_log`.

## Business rules enforced in the database
- RLS per role: admin all; warehouse issues/verifies; the course's trainer receives/returns and evaluates; bus supervisor records first impressions; others see nothing they shouldn't.
- Order workflow guard: only `issued → received → returned → verified`; only the warehouse/admin can verify or change issued/verified quantities.
- On verification, lost + damaged items and the consumables used are subtracted from stock automatically (once).
- An audit trigger records every insert/update/delete on orders, lines, courses, participants, items, reports and evaluation days, with the user and a timestamp.

## Screens
Login · role dashboards · courses (list / create-edit with paste-a-list / hub) · daily evaluation · bus first impressions · equipment orders (issue → receive → return → verify, signatures, photos, audit trail) · stock · final reports (AI draft, edit, approve, WhatsApp/copy) · certificate-style public report · admin: users, items & rules, activities, audit log, course reports (print to PDF).
