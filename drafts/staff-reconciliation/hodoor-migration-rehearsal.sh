#!/usr/bin/env bash
set -euo pipefail
# Disposable database only; this rehearsal never targets the hosted staging database.
: "${HANI_DRAFT_DB:?synthetic database URL required}"
case "$HANI_DRAFT_DB" in postgresql://*127.0.0.1:5432/hani_draft) ;; *) echo 'Refusing non-CI database' >&2; exit 1;; esac
root="$(cd "$(dirname "$0")/../.." && pwd)"
base="${HANI_DRAFT_DB%/*}"
source="$base/hani_rehearsal"
restore="$base/hani_rehearsal_restore"
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
psql "$HANI_DRAFT_DB" -X -v ON_ERROR_STOP=1 -c 'CREATE DATABASE hani_rehearsal' -c 'CREATE DATABASE hani_rehearsal_restore'
for f in schema.sql sessions.sql student-schema.sql; do
 psql "$source" -X -v ON_ERROR_STOP=1 -f "$root/server-development/$f"
done
psql "$source" -X -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO hani_sign_accounts(id,school,role) VALUES ('synthetic-manager','test-school','manager'),('synthetic-teacher','test-school','teacher');
INSERT INTO hani_staff_ledger(school,event_key,teacher,kind,from_day,to_day,note,created_by) VALUES ('test-school','test-event','synthetic-teacher','absence','2026-12-13','2026-12-13','synthetic only','synthetic-manager');
SQL
old_tables="$(psql "$source" -XAt -v ON_ERROR_STOP=1 -c "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")"
test "$(printf '%s\n' "$old_tables" | wc -l)" -eq 18
snapshot(){
 local url="$1" table
 while IFS= read -r table; do
  printf '%s ' "$table"
  psql "$url" -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*)::text || ':' || md5(coalesce(string_agg(row_to_json(t)::text, ',' ORDER BY row_to_json(t)::text),'')) FROM public.$table t"
 done <<< "$old_tables"
}
snapshot "$source" > "$scratch/before.txt"
pg_dump --format=custom --no-owner --no-privileges "$source" > "$scratch/baseline.dump"
test -s "$scratch/baseline.dump"
pg_restore --exit-on-error --no-owner --no-privileges -d "$restore" "$scratch/baseline.dump"
snapshot "$restore" > "$scratch/restored.txt"
cmp "$scratch/before.txt" "$scratch/restored.txt"
# Apply the exact new schema in one transaction, retaining all 18 old tables and data.
psql "$source" -X -1 -v ON_ERROR_STOP=1 -f "$root/drafts/staff-reconciliation/hodoor-schema.sql"
snapshot "$source" > "$scratch/after.txt"
cmp "$scratch/before.txt" "$scratch/after.txt"
test "$(psql "$source" -XAt -c "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" -eq 21
# A deliberately pre-existing final table must cause a failure and roll back the first two new tables.
psql "$restore" -X -v ON_ERROR_STOP=1 -c 'CREATE TABLE hani_hodoor_import_audit (sentinel integer)'
if psql "$restore" -X -1 -v ON_ERROR_STOP=1 -f "$root/drafts/staff-reconciliation/hodoor-schema.sql"; then
 echo 'Expected partial schema to be rejected' >&2; exit 1
fi
test "$(psql "$restore" -XAt -c "SELECT (to_regclass('public.hani_hodoor_observations') IS NULL AND to_regclass('public.hani_hodoor_provenance') IS NULL)::int")" -eq 1
snapshot "$restore" > "$scratch/rollback.txt"
cmp "$scratch/before.txt" "$scratch/rollback.txt"
# This drops only the synthetic sentinel just created in the isolated restored database.
psql "$restore" -X -v ON_ERROR_STOP=1 -c 'DROP TABLE hani_hodoor_import_audit'
psql "$restore" -X -1 -v ON_ERROR_STOP=1 -f "$root/drafts/staff-reconciliation/hodoor-schema.sql"
snapshot "$restore" > "$scratch/retry.txt"
cmp "$scratch/before.txt" "$scratch/retry.txt"
echo 'HODOOR_MIGRATION_REHEARSAL_OK: 18 original tables preserved; backup restored; 3 new tables; partial migration rolled back; retry succeeded.'

# Rehearse the separate evidence extension after Hodoor, preserving all 21 current tables.
for url in "$source" "$restore"; do
 psql "$url" -X -v ON_ERROR_STOP=1 -c "INSERT INTO hani_hodoor_observations(school,id,teacher,day,state,imported_by,imported_at) VALUES ('test-school','hodoor-'||repeat('a',64),'synthetic-teacher','2026-12-13','absent','synthetic-manager','2026-12-13T12:00:00Z')"
done
old_tables="$(psql "$source" -XAt -v ON_ERROR_STOP=1 -c "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")"
test "$(printf '%s\n' "$old_tables" | wc -l)" -eq 21
snapshot "$source" > "$scratch/evidence-before.txt"
snapshot "$restore" > "$scratch/evidence-restore-before.txt"
cmp "$scratch/evidence-before.txt" "$scratch/evidence-restore-before.txt"
psql "$source" -X -1 -v ON_ERROR_STOP=1 -f "$root/drafts/staff-reconciliation/staff-evidence-schema.sql"
snapshot "$source" > "$scratch/evidence-after.txt"
cmp "$scratch/evidence-before.txt" "$scratch/evidence-after.txt"
test "$(psql "$source" -XAt -c "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" -eq 23
psql "$restore" -X -v ON_ERROR_STOP=1 -c 'CREATE TABLE hani_staff_evidence_audit (sentinel integer)'
if psql "$restore" -X -1 -v ON_ERROR_STOP=1 -f "$root/drafts/staff-reconciliation/staff-evidence-schema.sql"; then
 echo 'Expected partial evidence schema to be rejected' >&2; exit 1
fi
test "$(psql "$restore" -XAt -c "SELECT (to_regclass('public.hani_staff_evidence') IS NULL)::int")" -eq 1
snapshot "$restore" > "$scratch/evidence-rollback.txt"
cmp "$scratch/evidence-restore-before.txt" "$scratch/evidence-rollback.txt"
psql "$restore" -X -v ON_ERROR_STOP=1 -c 'DROP TABLE hani_staff_evidence_audit'
psql "$restore" -X -1 -v ON_ERROR_STOP=1 -f "$root/drafts/staff-reconciliation/staff-evidence-schema.sql"
snapshot "$restore" > "$scratch/evidence-retry.txt"
cmp "$scratch/evidence-before.txt" "$scratch/evidence-retry.txt"
echo 'STAFF_EVIDENCE_MIGRATION_REHEARSAL_OK: 21 existing tables preserved; 2 new tables; transaction rollback and retry verified.'
