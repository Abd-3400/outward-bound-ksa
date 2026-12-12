#!/usr/bin/env bash
# Integration tests for the database: starts a throw-away PostgreSQL, applies a Supabase stub and
# every migration, then runs tests/db/*.test.sql (each test raises an exception on failure).
# Needs PostgreSQL 15+ binaries (pg_ctl, initdb, psql). Usage: npm run test:db
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
TMP=$(mktemp -d); PORT=${PG_TEST_PORT:-5499}
trap '$RUN "$BIN/pg_ctl" -D "$TMP/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
if [ "$(id -u)" = 0 ]; then RUN="runuser -u postgres --"; chown postgres "$TMP"; else RUN=""; fi
$RUN "$BIN/initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
$RUN "$BIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP" -l "$TMP/log" start -w >/dev/null
PSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -f tests/db/supabase_stub.sql >/dev/null
for m in supabase/migrations/0*.sql; do
  case "$m" in *0002_*) ;; esac
  "${PSQL[@]}" -f "$m" >/dev/null 2>"$TMP/err" || { echo "✗ migration $m"; cat "$TMP/err"; exit 1; }
done
# re-running migrations must be safe
for m in supabase/migrations/00{0[4-9],1[0-9]}_*.sql; do "${PSQL[@]}" -f "$m" >/dev/null 2>"$TMP/err" || { echo "✗ re-run $m"; cat "$TMP/err"; exit 1; }; done
pass=0; fail=0
for t in tests/db/*.test.sql; do
  if "${PSQL[@]}" -f tests/db/helpers.sql -f "$t" >"$TMP/out" 2>&1; then echo "✓ $(basename "$t")"; pass=$((pass+1))
  else echo "✗ $(basename "$t")"; sed 's/^/    /' "$TMP/out" | tail -15; fail=$((fail+1)); fi
done
echo "$pass passed, $fail failed"; [ "$fail" = 0 ]
