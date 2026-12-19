#!/usr/bin/env bash
# Synthetic staging only. No schema-changing upgrade supported by this version.
set -euo pipefail
umask 077
[[ $# == 1 && "$1" =~ ^[0-9a-f]{40}$ ]] || exit 2
[[ "${HANI_STAGING_CONFIRM:-}" == INITIALIZE_SYNTHETIC_MRFQY_ONLY ]] || exit 2
[[ "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
[[ "$(git rev-parse HEAD)" == "$1" && -z "$(git status --porcelain)" ]] || exit 2
state="$HOME/.hani-mrfqy-staging"
app=hani-mrfqy-stage-app
db=hani-mrfqy-stage-db
pod=hani-mrfqy-stage-pod
key=hani-mrfqy-stage-tls-key
[[ -d "$state" && -f "$state/release.sha" && -f "$state/app.env" && -f "$state/tls.crt" ]] || exit 3
old=$(cat "$state/release.sha")
[[ "$old" =~ ^[0-9a-f]{40}$ && "$old" != "$1" ]] || exit 3
oldimage="localhost/hani-mrfqy-stage:$old"
newimage="localhost/hani-mrfqy-stage:$1"
# Ensure this is exactly the isolated staging instance; never update another application.
[[ "$(podman inspect --format '{{.ImageName}}' "$app")" == "$oldimage" ]] || exit 3
podman pod exists "$pod"
podman volume exists hani-mrfqy-stage-db-data
podman secret inspect "$key" >/dev/null
probe(){ curl -fsS --max-time 4 --cacert "$state/tls.crt" "https://127.0.0.1:18443/$1" >/dev/null; }
probe readyz
db_ready(){
  for i in $(seq 1 60); do
    if podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc 'SELECT 1' 2>/dev/null | grep -qx 1; then return 0; fi
    sleep 2
  done
  return 1
}
work=$(mktemp -d "$state/update.XXXXXX")
bakdir="$state/backups"
mkdir -p -m 700 "$bakdir"
ts=$(date -u +%Y%m%dT%H%M%SZ)-$$
backup="$bakdir/$ts-$old.dump"
verify="hani_verify_$(date +%s)_$$"
rollback="hani-mrfqy-stage-previous-$ts"
stopped=false
renamed=false
new_attempted=false
verify_created=false
committed=false
recover(){
  rc=$?
  trap - EXIT
  if [[ "$verify_created" == true ]]; then podman exec "$db" dropdb -U postgres "$verify" >/dev/null 2>&1 || true; fi
  if [[ "$committed" != true && "$stopped" == true ]]; then
    if [[ "$new_attempted" == true ]]; then podman rm -f "$app" >/dev/null 2>&1 || true; fi
    if [[ "$renamed" == true ]]; then podman rename "$rollback" "$app" || { echo 'Rollback requires review'; exit 7; }; fi
    if ! db_ready; then
      podman start "$db" >/dev/null || { echo 'Database restart needs review'; exit 7; }
      db_ready || { echo 'Database readiness failed'; exit 7; }
    fi
    podman start "$app" >/dev/null || { echo 'Rollback restart failed'; exit 7; }
    for i in $(seq 1 60); do
      if probe readyz; then echo HANI_STAGE_APP_ROLLBACK_OK; break; fi
      sleep 2
    done
    probe readyz || { echo 'Rollback readiness failed'; exit 7; }
  fi
  rm -rf -- "$work"
  exit "$rc"
}
trap recover EXIT
cat Dockerfile > "$work/Containerfile"
cat >> "$work/Containerfile" <<'DOCKERFILE'
USER root
RUN mkdir -p /app/.hani-tls && touch /app/.hani-tls/key.pem /app/.hani-tls/cert.pem && chmod 0400 /app/.hani-tls/key.pem
USER node
DOCKERFILE
podman build --file "$work/Containerfile" --tag "$newimage" .
schema_digest(){
  podman run --rm --network none --entrypoint sh "$1" -c 'cd /app/server-development && find . -type f -name "*.sql" -print | LC_ALL=C sort | xargs sha256sum'
}
schema_digest "$oldimage" > "$work/old.schema"
schema_digest "$newimage" > "$work/new.schema"
test -s "$work/old.schema"
cmp -s "$work/old.schema" "$work/new.schema" || { echo 'Schema change requires a separately tested migration and rollback'; exit 8; }
# Separate, tested synthetic-only additive migration explicitly requested by release manifest.
reconciliation_env=()
if [[ -f deploy/reconciliation-preview-release.txt ]]; then
  [[ "$(cat deploy/reconciliation-preview-release.txt)" == SYNTHETIC_RECONCILIATION_PREVIEW_V1 ]] || exit 8
  table_count="$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM pg_tables WHERE schemaname='public'")"
  if [[ "$table_count" == 18 ]]; then
    [[ "$old" == 60949786a8c7a8827c86985c142b4f39e11478d6 ]] || { echo 'Unsupported original staging release'; exit 8; }
    HANI_RECONCILIATION_MIGRATE_CONFIRM=MIGRATE_SYNTHETIC_RECONCILIATION_ONLY bash deploy/mrfqy-reconciliation-migration.sh "$1"
  elif [[ "$table_count" != 23 || ! -f "$state/reconciliation-migration.sha" ]]; then
    echo 'Unexpected reconciliation migration state; refusal'; exit 8
  fi
  reconciliation_env=(-e HANI_STAFF_RECONCILIATION_SYNTHETIC=ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW)
fi
# Freeze application writes before dumping and comparing the restored verification database.
podman stop --time 20 "$app" >/dev/null
stopped=true
podman exec "$db" pg_dump -U postgres -Fc --no-owner --no-acl hani_acceptance > "$backup.tmp"
test -s "$backup.tmp"
mv "$backup.tmp" "$backup"
sha256sum "$backup" > "$backup.sha256"
sha256sum -c "$backup.sha256" >/dev/null
podman exec "$db" createdb -U postgres "$verify"
verify_created=true
podman exec -i "$db" pg_restore -U postgres --exit-on-error --no-owner --no-acl -d "$verify" < "$backup"
for database in hani_acceptance "$verify"; do
  podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$database" -Atc "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/$database.tables"
done
cmp "$work/hani_acceptance.tables" "$work/$verify.tables"
mapfile -t tables < "$work/hani_acceptance.tables"
test "${#tables[@]}" -ge 18
for table in "${tables[@]}"; do
  [[ "$table" =~ ^[a-z_][a-z0-9_]*$ ]] || exit 8
  for database in hani_acceptance "$verify"; do
    podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$database" -Atc "SELECT row_to_json(t)::text FROM $table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/$database.$table"
  done
  cmp "$work/hani_acceptance.$table" "$work/$verify.$table"
done
podman exec "$db" dropdb -U postgres "$verify"
verify_created=false
echo HANI_STAGE_BACKUP_RESTORE_VERIFIED
# Actual durable volume check: restart the existing DB only after the independent
# restore has matched every table. The old application is still paused.
podman restart --time 20 "$db" >/dev/null
db_ready
podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atc "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/postrestart.tables"
cmp "$work/hani_acceptance.tables" "$work/postrestart.tables"
for table in "${tables[@]}"; do
  podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atc "SELECT row_to_json(t)::text FROM $table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/postrestart.$table"
  cmp "$work/hani_acceptance.$table" "$work/postrestart.$table"
done
echo HANI_STAGE_DATABASE_RESTART_PERSISTENCE_OK
podman rename "$app" "$rollback"
renamed=true
new_attempted=true
published_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
podman run -d --init --name "$app" --restart=unless-stopped --pod "$pod" \
  --env-file "$state/app.env" "${reconciliation_env[@]}" -e "HANI_PILOT_RELEASE_SHA=$1" -e "HANI_PILOT_DEPLOYED_AT=$published_at" --secret "$key,type=mount,target=/app/.hani-tls/key.pem,uid=1000,gid=1000,mode=0400" \
  -v "$state/tls.crt:/app/.hani-tls/cert.pem:ro" --read-only --tmpfs /tmp:rw,size=64m \
  --cap-drop=ALL --security-opt=no-new-privileges "$newimage" >/dev/null
for i in $(seq 1 60); do
  if probe readyz; then break; fi
  sleep 2
done
for endpoint in healthz readyz hani-portal.html hani-attendance-ui.html hani-sequential-ui.html; do probe "$endpoint"; done
test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' https://127.0.0.1:18443/api/signing/me)" = 401
if (( ${#reconciliation_env[@]} )); then
  probe staff-reconciliation.html
  probe hani-reconciliation-runtime.json
  curl -fsS --max-time 4 --cacert "$state/tls.crt" https://127.0.0.1:18443/hani-portal.html -o "$work/published-portal.html"
  grep -Fq "data-release=\"$1\"" "$work/published-portal.html"
  grep -Fq "datetime=\"$published_at\"" "$work/published-portal.html"
  echo HANI_PILOT_RELEASE_VISIBLE_OK
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' 'https://127.0.0.1:18443/api/signing/staff-reconciliation/summary?from=2026-12-13&to=2026-12-13')" = 401
fi
printf '%s\n' "$1" > "$state/release.sha.new"
mv -T "$state/release.sha.new" "$state/release.sha"
committed=true
podman rm "$rollback" >/dev/null || echo 'Previous stopped container retained for review'
echo HANI_STAGE_UPDATE_OK
