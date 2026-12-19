#!/usr/bin/env bash
# Additive reconciliation migration; dedicated synthetic rootless Mrfqy acceptance only.
set -euo pipefail
umask 077
[[ $# == 1 && "$1" =~ ^[0-9a-f]{40}$ ]] || exit 2
[[ "${HANI_STAGING_CONFIRM:-}" == INITIALIZE_SYNTHETIC_MRFQY_ONLY ]] || exit 2
[[ "${HANI_RECONCILIATION_MIGRATE_CONFIRM:-}" == MIGRATE_SYNTHETIC_RECONCILIATION_ONLY ]] || exit 2
[[ "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
[[ "$(git rev-parse HEAD)" == "$1" && -z "$(git status --porcelain)" ]] || exit 2
state="$HOME/.hani-mrfqy-staging"; app=hani-mrfqy-stage-app; db=hani-mrfqy-stage-db
[[ -d "$state" && ! -L "$state" && -f "$state/release.sha" && -f "$state/tls.crt" ]] || exit 3
old=$(cat "$state/release.sha")
[[ "$old" =~ ^[0-9a-f]{40}$ && "$(podman inspect --format '{{.ImageName}}' "$app")" == "localhost/hani-mrfqy-stage:$old" ]] || exit 3
podman pod exists hani-mrfqy-stage-pod
podman volume exists hani-mrfqy-stage-db-data
exec 9>"$state/reconciliation-migration.lock"
flock -n 9 || exit 3
probe(){ curl -fsS --max-time 5 --cacert "$state/tls.crt" https://127.0.0.1:18443/readyz >/dev/null; }
sql(){ podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$1" -Atqc "$2"; }
probe
# Require exact original schema, synthetic accounts exclusively, and database owner.
expected=$(printf '%s\n' hani_sign_accounts hani_sign_records hani_sign_audit hani_sign_parent_links hani_sign_receipts hani_sign_pdf_archive hani_sign_credentials hani_sign_sessions hani_student_days hani_student_events hani_student_audit hani_student_profiles hani_class_timetable hani_student_messages hani_message_attachments hani_absence_replies hani_absence_reply_files hani_staff_ledger | LC_ALL=C sort)
actual(){ sql "$1" "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename"; }
[[ "$(actual hani_acceptance)" == "$expected" ]] || { echo 'Original schema mismatch; refuse migration'; exit 4; }
[[ "$(sql hani_acceptance "SELECT (count(*)>0 AND bool_and(school='hani-acceptance-synthetic'))::int FROM hani_sign_accounts")" == 1 ]] || { echo 'Non-synthetic account database; refuse migration'; exit 4; }
[[ "$(sql hani_acceptance "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()")" == hani ]] || exit 4
for f in hodoor-schema.sql staff-evidence-schema.sql; do test -s "drafts/staff-reconciliation/$f"; done
work=$(mktemp -d "$state/migrate.XXXXXX")
bakdir="$state/backups"; mkdir -p -m 700 "$bakdir"
ts=$(date -u +%Y%m%dT%H%M%SZ)-$$
backup="$bakdir/$ts-$old-before-reconciliation.dump"
verify="hani_reconciliation_verify_$(date +%s)_$$"
stopped=false; created=false; applied=false
recover(){
 rc=$?; trap - EXIT
 if [[ "$created" == true ]]; then podman exec "$db" dropdb -U postgres "$verify" >/dev/null 2>&1 || true; fi
 if [[ "$stopped" == true ]]; then
   podman start "$app" >/dev/null || { echo 'Old application restart requires review'; exit 7; }
   for i in $(seq 1 60); do if probe; then break; fi; sleep 2; done
   probe || { echo 'Old application readiness requires review'; exit 7; }
 fi
 if [[ "$rc" != 0 && "$applied" == true ]]; then echo 'Additive migration committed; retain tables and verified backup for review; never drop automatically'; fi
 rm -rf -- "$work"; exit "$rc"
}
trap recover EXIT
snapshot(){ local database="$1" table; while IFS= read -r table; do
 [[ "$table" =~ ^[a-z_][a-z0-9_]*$ ]] || exit 4
 printf '%s ' "$table"; sql "$database" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum
 done <<< "$expected"; }
apply_schema(){
 { printf '%s\n' 'SET LOCAL ROLE hani;'; cat drafts/staff-reconciliation/hodoor-schema.sql drafts/staff-reconciliation/staff-evidence-schema.sql; } |
 podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1"
}
added=$(printf '%s\n' hani_hodoor_observations hani_hodoor_provenance hani_hodoor_import_audit hani_staff_evidence hani_staff_evidence_audit | LC_ALL=C sort)
combined=$(printf '%s\n%s\n' "$expected" "$added" | LC_ALL=C sort)
verify_schema(){ local database="$1" table
 [[ "$(actual "$database")" == "$combined" ]] || return 1
 while IFS= read -r table; do
  [[ "$(sql "$database" "SELECT count(*) FROM public.$table")" == 0 ]] || return 1
  [[ "$(sql "$database" "SELECT tableowner FROM pg_tables WHERE schemaname='public' AND tablename='$table'")" == hani ]] || return 1
 done <<< "$added"
}
# Freeze app before snapshot; do not change original DB until independent restore and rehearsal pass.
podman stop --time 20 "$app" >/dev/null; stopped=true
[[ "$(actual hani_acceptance)" == "$expected" ]] || exit 4
[[ "$(sql hani_acceptance "SELECT (count(*)>0 AND bool_and(school='hani-acceptance-synthetic'))::int FROM hani_sign_accounts")" == 1 ]] || exit 4
snapshot hani_acceptance > "$work/original"
podman exec "$db" pg_dump -U postgres -Fc --no-owner --no-acl hani_acceptance > "$backup.tmp"
test -s "$backup.tmp"; mv "$backup.tmp" "$backup"
sha256sum "$backup" > "$backup.sha256"; sha256sum -c "$backup.sha256" >/dev/null
podman exec "$db" createdb -U postgres -O hani "$verify"; created=true
podman exec -i "$db" pg_restore -U postgres --role=hani --exit-on-error --no-owner --no-acl -d "$verify" < "$backup"
[[ "$(actual "$verify")" == "$expected" ]] || exit 5
snapshot "$verify" > "$work/restored"; cmp "$work/original" "$work/restored"
apply_schema "$verify"; verify_schema "$verify"
snapshot "$verify" > "$work/rehearsed"; cmp "$work/original" "$work/rehearsed"
echo HANI_RECONCILIATION_RESTORED_REHEARSAL_OK
# Apply both additive schemas in one transaction to frozen synthetic database.
apply_schema hani_acceptance; applied=true
verify_schema hani_acceptance
snapshot hani_acceptance > "$work/migrated"; cmp "$work/original" "$work/migrated"
echo HANI_RECONCILIATION_ORIGINAL_ROWS_PRESERVED
podman exec "$db" dropdb -U postgres "$verify"; created=false
podman start "$app" >/dev/null
for i in $(seq 1 60); do if probe; then break; fi; sleep 2; done
probe; stopped=false
printf '%s\n' "$1" > "$state/reconciliation-migration.sha.new"
mv -T "$state/reconciliation-migration.sha.new" "$state/reconciliation-migration.sha"
echo HANI_RECONCILIATION_SYNTHETIC_MIGRATION_OK
