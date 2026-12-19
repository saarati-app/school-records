#!/usr/bin/env bash
# Private console only (not a CI/SSH dispatch command). Synthetic staging additive migration.
set -euo pipefail
umask 077
[[ $# == 1 && "$1" =~ ^[0-9a-f]{40}$ && "${HANI_OWNER_PREPARE_CONFIRM:-}" == PREPARE_EXCLUSIVE_SYNTHETIC_OWNER ]] || exit 2
[[ "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
[[ "$(git rev-parse HEAD)" == "$1" && -z "$(git status --porcelain)" ]] || exit 2
state="$HOME/.hani-mrfqy-staging"; app=hani-mrfqy-stage-app; db=hani-mrfqy-stage-db; pod=hani-mrfqy-stage-pod
[[ -d "$state" && ! -L "$state" && -f "$state/release.sha" && -f "$state/db.env" && -f "$state/app.env" && -f "$state/tls.crt" ]] || exit 3
old=$(cat "$state/release.sha")
[[ "$old" =~ ^[0-9a-f]{40}$ && "$(podman inspect --format '{{.ImageName}}' "$app")" == "localhost/hani-mrfqy-stage:$old" ]] || exit 3
podman pod exists "$pod"; podman volume exists hani-mrfqy-stage-db-data
exec 9>"$HOME/.hani-stage-operation-v2.lock"; flock -n 9 || { echo 'Another staging operation is running'; exit 3; }
sql(){ podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$1" -Atqc "$2"; }
probe(){ curl -fsS --max-time 5 --cacert "$state/tls.crt" https://127.0.0.1:18443/readyz >/dev/null; }
probe
[[ "$(sql hani_acceptance "SELECT (count(*)>0 AND bool_and(school='hani-acceptance-synthetic'))::int FROM hani_sign_accounts")" == 1 ]] || exit 4
[[ "$(sql hani_acceptance "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()")" == hani ]] || exit 4
[[ "$(sql hani_acceptance "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" == 23 && -f "$state/reconciliation-migration.sha" ]] || { echo 'Unexpected schema; STOP for review'; exit 4; }
[[ "$(sql hani_acceptance "SELECT count(*) FROM hani_sign_accounts WHERE role='manager' AND id<>'acceptance-manager'")" == 0 ]] || { echo 'An exclusive manager may already exist; STOP for private review'; exit 4; }
[[ "$(sql hani_acceptance "SELECT to_regclass('public.hani_project_owner_grant') IS NULL")" == t ]] || exit 4
[[ ! -e "$state/owner-migration.sha" && ! -L "$state/owner-migration.sha" ]] || exit 4
if grep -q '^HANI_PROJECT_OWNER_' "$state/app.env"; then echo 'Owner config exists; STOP for review'; exit 4; fi
adminpass=$(sed -n 's/^POSTGRES_PASSWORD=//p' "$state/db.env")
[[ "$adminpass" =~ ^[a-f0-9]{64}$ ]] || exit 4
unset adminpass
read -t 600 -r -p 'Choose your exclusive owner account ID (letters/numbers/hyphens): ' account </dev/tty
[[ "$account" =~ ^[a-zA-Z0-9_-]{1,128}$ && "$account" != acceptance-* ]] || exit 4
[[ "$(sql hani_acceptance "SELECT count(*) FROM hani_sign_accounts WHERE id='$account'")" == 0 ]] || exit 4
read -t 600 -r -s -p 'Choose your NEW owner password (16-128 characters, hidden): ' pw </dev/tty; echo
read -t 600 -r -s -p 'Confirm NEW owner password (hidden): ' pw2 </dev/tty; echo
[[ "${#pw}" -ge 16 && "${#pw}" -le 128 && "$pw" == "$pw2" ]] || { echo 'Password mismatch/length; no changes'; exit 4; }
unset pw2
work=$(mktemp -d "$state/owner-prepare.XXXXXX"); mkdir -p -m 700 "$state/backups"
ts=$(date -u +%Y%m%dT%H%M%SZ)-$$; backup="$state/backups/$ts-$old-before-owner.dump"; verify="hani_owner_verify_$(date +%s)_$$"
stopped=false; created=false; applied=false; enrolled=false
recover(){
 rc=$?; trap - EXIT; unset pw adminpass
 if [[ "$created" == true ]]; then podman exec "$db" dropdb -U postgres "$verify" >/dev/null 2>&1 || true; fi
 if [[ "$stopped" == true ]]; then
  podman start "$app" 9>&- >/dev/null || { echo 'Old app restart requires review'; exit 7; }
  for i in $(seq 1 60); do if probe; then break; fi; sleep 2; done
  probe || { echo 'Old app readiness requires review'; exit 7; }
 fi
 if [[ "$rc" != 0 && "$applied" == true ]]; then echo 'Owner preparation incomplete; preserve additive table and backup, do not retry blindly'; fi
 rm -rf -- "$work"; exit "$rc"
}
trap recover EXIT
snapshot(){ local database="$1" table; while IFS= read -r table; do
 [[ "$table" =~ ^[a-z_][a-z0-9_]*$ ]] || exit 4
 printf '%s ' "$table"; sql "$database" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum
 done < "$work/tables"; }
sql hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/tables"
podman stop --time 20 "$app" >/dev/null; stopped=true
snapshot hani_acceptance > "$work/original"
podman exec "$db" pg_dump -U postgres -Fc --no-owner --no-acl hani_acceptance > "$backup.tmp"
test -s "$backup.tmp"; mv "$backup.tmp" "$backup"
sha256sum "$backup" > "$backup.sha256"; sha256sum -c "$backup.sha256" >/dev/null
podman exec "$db" createdb -U postgres -O hani "$verify"; created=true
podman exec -i "$db" pg_restore -U postgres --role=hani --exit-on-error --no-owner --no-acl -d "$verify" < "$backup"
snapshot "$verify" > "$work/restored"; cmp "$work/original" "$work/restored"
migration=server-development/migrations/project-owner-grant.sql
apply(){ podman exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1" < "$migration"; }
check(){ [[ "$(sql "$1" "SELECT (to_regclass('public.hani_project_owner_grant') IS NOT NULL AND has_table_privilege('hani','hani_project_owner_grant','SELECT') AND NOT has_table_privilege('hani','hani_project_owner_grant','INSERT') AND NOT has_table_privilege('hani','hani_project_owner_grant','UPDATE'))::int")" == 1 ]]; }
apply "$verify"; check "$verify"; snapshot "$verify" > "$work/rehearsed"; cmp "$work/original" "$work/rehearsed"
echo HANI_OWNER_BACKUP_RESTORE_REHEARSAL_OK
apply hani_acceptance; applied=true; check hani_acceptance
snapshot hani_acceptance > "$work/migrated"; cmp "$work/original" "$work/migrated"
echo HANI_OWNER_ORIGINAL_ROWS_PRESERVED
# Use already installed app image's node+pg, the reviewed provisioning code, and private DB admin env file.
adminpass=$(sed -n 's/^POSTGRES_PASSWORD=//p' "$state/db.env")
[[ "$adminpass" =~ ^[a-f0-9]{64}$ ]] || exit 4
printf 'HANI_OWNER_ADMIN_DATABASE_URL=postgresql://postgres:%s@127.0.0.1:5432/hani_acceptance\nHANI_PROJECT_OWNER_ACCOUNT=%s\nHANI_OWNER_PROVISION_MODE=create\nHANI_OWNER_PROVISION_CONFIRM=EXCLUSIVE_SYNTHETIC_OWNER\n' "$adminpass" "$account" > "$work/admin.env"
unset adminpass
printf '%s\n' "$pw" | podman run --rm -i --pod "$pod" --env-file "$work/admin.env" -v "$(realpath server-development/project-owner-provision.cjs):/app/server-development/owner-private-prepare.cjs:ro" "localhost/hani-mrfqy-stage:$old" node server-development/owner-private-prepare.cjs
unset pw; enrolled=true
[[ "$(sql hani_acceptance "SELECT count(*) FROM hani_project_owner_grant g JOIN hani_sign_accounts a ON a.id=g.account AND a.school=g.school WHERE g.account='$account' AND g.enabled AND a.active AND a.role='manager'")" == 1 ]] || exit 4
# Only persist non-secret account binding in the already private app env. Preserve old application config.
cp -p "$state/app.env" "$state/backups/$ts-app.env"
{ cat "$state/app.env"; printf 'HANI_PROJECT_OWNER_ACCOUNT=%s\nHANI_PROJECT_OWNER_SCHOOL=hani-acceptance-synthetic\n' "$account"
  if [[ "${HANI_OWNER_TEMPORARY:-}" == 1 ]]; then
    initial_hash=$(sql hani_acceptance "SELECT secret_hash FROM hani_sign_credentials WHERE account='$account'")
    [[ "$initial_hash" =~ ^[a-f0-9]{128}$ ]] || exit 4
    printf 'HANI_PROJECT_OWNER_INITIAL_HASH=%s\n' "$initial_hash"
    unset initial_hash
  fi
} > "$work/app.env"
chmod 600 "$work/app.env"; mv -T "$work/app.env" "$state/app.env"
podman exec "$db" dropdb -U postgres "$verify"; created=false
podman start "$app" 9>&- >/dev/null
for i in $(seq 1 60); do if probe; then break; fi; sleep 2; done
probe; stopped=false
sha256sum "$migration" | cut -d' ' -f1 > "$work/marker"
mv -T "$work/marker" "$state/owner-migration.sha"
echo HANI_OWNER_PRIVATE_PREPARE_OK
