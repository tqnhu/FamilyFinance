#!/usr/bin/env bash
# Tests supabase/tools/backup.sh on a scratch Postgres (PG* variables as for run-all.sh): builds a small source database,
# runs the backup, opens the locked file with a throwaway private key, restores it again, and checks the rows are the same.
set -euo pipefail
tests="$(cd "$(dirname "$0")" && pwd)"
base="postgres://${PGUSER:-postgres}:${PGPASSWORD:-postgres}@${PGHOST:-localhost}:${PGPORT:-5432}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
psql -q -d postgres -c "drop database if exists ff_backup_src" -c "create database ff_backup_src"
psql -q -v ON_ERROR_STOP=1 -d ff_backup_src -f "$tests/stub.sql" > /dev/null
psql -q -v ON_ERROR_STOP=1 -d ff_backup_src -f "$tests/../schema.sql" > /dev/null
psql -q -v ON_ERROR_STOP=1 -d ff_backup_src <<'SQL'
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@example.test'), ('00000000-0000-0000-0000-0000000000a2', 'b@example.test');
insert into families(id, name) values ('00000000-0000-0000-0000-0000000000f1', 'Backup test family');
SQL
age-keygen -o "$work/key.txt" 2> /dev/null
pub="$(grep -o 'age1[a-z0-9]*' "$work/key.txt" | head -1)"
BACKUP_DB_URL="$base/ff_backup_src" BACKUP_AGE_PUBLIC_KEY="$pub" RESTORE_DB_URL="$base/ff_restore_check" OUT_DIR="$work/out" "$tests/../tools/backup.sh" | tee "$work/log.txt"
grep -q "restore check passed" "$work/log.txt"
file="$(ls "$work"/out/*.dump.age)"
# a wrong key must not open it, the right one must
age-keygen -o "$work/other.txt" 2> /dev/null
if age -d -i "$work/other.txt" -o "$work/nope" "$file" 2> /dev/null; then echo "FAIL: opened with the wrong key"; exit 1; fi
age -d -i "$work/key.txt" -o "$work/opened" "$file"
psql -q -d postgres -c "drop database if exists ff_backup_again" -c "create database ff_backup_again"
psql -q -v ON_ERROR_STOP=1 -d ff_backup_again -f "$tests/stub.sql" > /dev/null
psql -q -d ff_backup_again -c "insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a2')"
pg_restore --no-owner --no-privileges --schema=public --dbname=ff_backup_again "$work/opened" 2> /dev/null || true
[ "$(psql -At -d ff_backup_again -c "select name from families")" = "Backup test family" ] || { echo "FAIL: the family is not in the restored copy"; exit 1; }
# a missing key is refused up front
if BACKUP_DB_URL=x BACKUP_AGE_PUBLIC_KEY= RESTORE_DB_URL=x "$tests/../tools/backup.sh" > /dev/null 2>&1; then echo "FAIL: ran without a key"; exit 1; fi
echo "backup test passed"
