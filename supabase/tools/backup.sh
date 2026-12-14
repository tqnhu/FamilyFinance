#!/usr/bin/env bash
# Nightly backup of the Supabase database (ROADMAP #16). Run by .github/workflows/backup.yml; can also be run by hand.
#
#   BACKUP_DB_URL          connection string of the database to copy (a secret: never print it, never commit it)
#   BACKUP_AGE_PUBLIC_KEY  the public key (age1...) the copy is locked with; only the matching private key can open it
#   RESTORE_DB_URL         a SCRATCH Postgres server used to prove the copy restores (its "ff_restore_check" database is replaced)
#   OUT_DIR                where the locked file is written (default ./backup-out)
#
# What it does: dump public + auth, load the dump into the scratch server, compare row counts table by table,
# and only then lock it with age. The readable dump lives in a temporary folder that is deleted when the script ends.
set -euo pipefail
: "${BACKUP_DB_URL:?BACKUP_DB_URL is not set}" "${BACKUP_AGE_PUBLIC_KEY:?BACKUP_AGE_PUBLIC_KEY is not set}" "${RESTORE_DB_URL:?RESTORE_DB_URL is not set}"
out="${OUT_DIR:-backup-out}"; mkdir -p "$out"
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
stamp="$(date -u +%Y-%m-%d)"

echo "server: $(psql "$BACKUP_DB_URL" -Atc 'show server_version')"
pg_dump --format=custom --no-owner --no-privileges --schema=public --schema=auth --file="$work/dump" "$BACKUP_DB_URL"
echo "dumped $(du -h "$work/dump" | cut -f1)"

# Row counts of every table in public, from the source.
counts='select table_name || '"'"'='"'"' || (xpath('"'"'/row/c/text()'"'"', query_to_xml(format('"'"'select count(*) as c from %I.%I'"'"', table_schema, table_name), false, true, '"'"''"'"')))[1]::text from information_schema.tables where table_schema = '"'"'public'"'"' and table_type = '"'"'BASE TABLE'"'"' order by 1'
psql "$BACKUP_DB_URL" -At -c "$counts" > "$work/counts.source"

# Prove it restores: a scratch database with the stand-in auth layer, the real user ids, then the dump.
admin="${RESTORE_DB_URL%/*}/postgres"; check="${RESTORE_DB_URL%/*}/ff_restore_check"
psql "$admin" -q -c "drop database if exists ff_restore_check" -c "create database ff_restore_check"
psql "$check" -q -v ON_ERROR_STOP=1 -f "$here/../tests/stub.sql" > /dev/null
psql "$BACKUP_DB_URL" -At -F ',' -c "select id from auth.users" | while read -r id; do echo "insert into auth.users(id) values ('$id');"; done | psql "$check" -q -v ON_ERROR_STOP=1
pg_restore --no-owner --no-privileges --schema=public --dbname="$check" "$work/dump" 2> "$work/restore.log" || true
grep -ci "error" "$work/restore.log" | sed 's/^/restore messages with "error": /' || true
psql "$check" -At -c "$counts" > "$work/counts.restored"
if ! diff -u "$work/counts.source" "$work/counts.restored"; then echo "RESTORE CHECK FAILED: row counts differ"; exit 1; fi
echo "restore check passed: $(wc -l < "$work/counts.restored") tables, $(awk -F= '{s+=$2} END {print s+0}' "$work/counts.restored") rows"

age -r "$BACKUP_AGE_PUBLIC_KEY" -o "$out/familyfinance-$stamp.dump.age" "$work/dump"
echo "wrote $out/familyfinance-$stamp.dump.age ($(du -h "$out/familyfinance-$stamp.dump.age" | cut -f1))"
