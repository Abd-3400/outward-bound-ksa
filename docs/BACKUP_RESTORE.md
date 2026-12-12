# Backup and restore

## Automatic backups
Supabase takes daily backups of the database (Dashboard → Project → **Database → Backups**). How long they are kept depends on the plan. On the Pro plan, enable **Point-in-time recovery** if you need restores to the minute.

## Manual backup (recommended before every migration)
Requires the Postgres connection string (Dashboard → **Connect** → *Session pooler* URI) and the `pg_dump` tool, version 15 or newer.

```bash
# full backup: schema + data
pg_dump "$DATABASE_URL" --no-owner --no-privileges -Fc -f obksa-$(date +%F).dump
# data of the auth users is in the auth schema; include it when moving to a new project
pg_dump "$DATABASE_URL" --schema=auth --data-only -Fc -f obksa-auth-$(date +%F).dump
```
Store the files somewhere private: they contain personal data.

## Restore
- **To a new, empty Supabase project:**
  1. Run the migrations in order (`supabase/migrations/0001…0004`).
  2. Run `pg_restore --data-only --disable-triggers --no-owner -d "$DATABASE_URL" obksa-YYYY-MM-DD.dump`.
  3. Then update the app's environment variables on Vercel.
- **Same project, to an earlier day:** Dashboard → Database → Backups → *Restore*. This replaces current data, so take a manual backup first.

## Storage (photos)
Damage and loss photos live in Supabase Storage. Download them with the Supabase CLI (`supabase storage cp -r ss:///bucket ./backup`) or from the dashboard.

## Verifying a backup
Restore it into a scratch project, or into a local Postgres with the test stub (`scripts/test-db.sh` shows how), and count rows in `projects`, `tasks` and `courses`.
