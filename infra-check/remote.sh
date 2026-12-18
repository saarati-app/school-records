#!/bin/bash
set -euo pipefail
test "$(id -u)" != 0
test "$(podman info --format '{{.Host.Security.Rootless}}')" = true
echo HANI_ROOTLESS_OK
id="hani-probe-$(date +%s)-$$"
pg="$id-pg"
web="$id-web"
cleanup(){ podman rm -f -v "$web" "$pg" >/dev/null 2>&1 || true; }
trap cleanup EXIT
podman pull docker.io/library/node:22-bookworm-slim
podman pull docker.io/library/postgres:16
podman run -d --name "$pg" -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" -e POSTGRES_DB=hani_probe docker.io/library/postgres:16 >/dev/null
ready=false
for i in $(seq 1 60); do
  if test "$(podman exec "$pg" psql -U postgres -d hani_probe -Atqc 'SELECT 42' 2>/dev/null || true)" = 42; then ready=true; break; fi
  sleep 2
done
test "$ready" = true
echo HANI_POSTGRES_QUERY_OK
deploy(){
  podman run -d --init --name "$web" -e VERSION="$1" -p 127.0.0.1::8080 docker.io/library/node:22-bookworm-slim node -e 'const server=require("http").createServer((req,res)=>res.end(process.env.VERSION)).listen(8080,"0.0.0.0");process.on("SIGTERM",()=>server.close(()=>process.exit(0)))' >/dev/null
  local endpoint
  endpoint=$(podman port "$web" 8080/tcp)
  for i in $(seq 1 30); do
    if test "$(curl -fsS --max-time 2 "http://$endpoint" 2>/dev/null || true)" = "$1"; then return 0; fi
    sleep 1
  done
  return 1
}
deploy version-A
echo HANI_WEB_DEPLOY_OK
podman stop --time 10 "$web" >/dev/null
podman rm "$web" >/dev/null
deploy version-B
echo HANI_WEB_UPDATE_OK
podman stop --time 10 "$web" >/dev/null
podman rm "$web" >/dev/null
deploy version-A
echo HANI_WEB_ROLLBACK_OK
podman stop --time 10 "$web" >/dev/null
podman stop --time 15 "$pg" >/dev/null
cleanup
trap - EXIT
echo HANI_AUTOMATIC_DEPLOY_PROBE_OK

# Actual application compatibility probe — synthetic, temporary, no public port or retained data.
# This stays within the infrastructure probe's existing temporary-resource scope.
release=bd2f37efbb50bf0fe182c2fb5fe87ad62ce6c5df
work=$(mktemp -d)
chmod 700 "$work"
app="$id-real-app"
init="$id-real-init"
db="$id-real-db"
pod="$id-real-pod"
vol="$id-real-data"
key="$id-real-key"
image="localhost/$id-real:$release"
cleanup_real(){
  podman rm -f "$app" "$db" "$init" >/dev/null 2>&1 || true
  podman pod rm -f "$pod" >/dev/null 2>&1 || true
  podman volume rm "$vol" >/dev/null 2>&1 || true
  podman secret rm "$key" >/dev/null 2>&1 || true
  podman rmi "$image" >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup_real EXIT
trap 'echo "Real application probe failed at line $LINENO" >&2' ERR
umask 077
curl --fail --silent --show-error --location --max-time 180 "https://codeload.github.com/saarati-app/school-records/tar.gz/$release" -o "$work/source.tgz"
echo HANI_REAL_SOURCE_DOWNLOAD_OK
mkdir "$work/source"
tar -xzf "$work/source.tgz" -C "$work/source" --strip-components=1
rm "$work/source.tgz"
openssl req -x509 -newkey rsa:3072 -nodes -days 1 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -keyout "$work/tls.key" -out "$work/tls.crt" >/dev/null 2>&1
chmod 644 "$work/tls.crt"
podman secret create "$key" "$work/tls.key" >/dev/null
echo HANI_REAL_TLS_SECRET_OK
dbpass=$(openssl rand -hex 32)
adminpass=$(openssl rand -hex 32)
printf 'POSTGRES_USER=postgres\nPOSTGRES_DB=postgres\nPOSTGRES_PASSWORD=%s\n' "$adminpass" > "$work/db.env"
printf 'HANI_DATABASE_URL=postgresql://hani:%s@127.0.0.1:5432/hani_acceptance\nHANI_TLS_KEY=/app/.hani-tls/key.pem\nHANI_TLS_CERT=/app/.hani-tls/cert.pem\nHANI_STARTUP_RETRY=1\nPORT=8443\nNODE_ENV=production\n' "$dbpass" > "$work/app.env"
for role in MANAGER TEACHER PARENT SUPERVISOR STUDENT TEACHER_2 TEACHER_3 TEACHER_4; do
  printf 'HANI_ACCEPTANCE_%s_PASSWORD=%s\n' "$role" "$(openssl rand -hex 24)"
done > "$work/accounts.env"
podman pod create --name "$pod" -p 127.0.0.1::8443 >/dev/null
infra=$(podman pod inspect --format '{{.InfraContainerID}}' "$pod")
echo HANI_REAL_POD_CREATED
podman volume create "$vol" >/dev/null
podman run -d --name "$db" --pod "$pod" --env-file "$work/db.env" \
  -v "$vol:/var/lib/postgresql/data" docker.io/library/postgres:16 >/dev/null
ready=false
for i in $(seq 1 60); do
  if podman exec "$db" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1; then ready=true; break; fi
  sleep 2
done
test "$ready" = true
printf "CREATE ROLE hani LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '%s';\nCREATE DATABASE hani_acceptance OWNER hani;\n" "$dbpass" |
  podman exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres >/dev/null
unset dbpass adminpass
echo HANI_REAL_DB_CREATED
# Older OCI runtimes cannot create secret mountpoints on a read-only root.
# Create empty mount targets in this temporary image only; credentials remain external.
cat >> "$work/source/Dockerfile" <<'DOCKERFILE'
USER root
RUN mkdir -p /app/.hani-tls && touch /app/.hani-tls/key.pem /app/.hani-tls/cert.pem && chmod 0400 /app/.hani-tls/key.pem
USER node
DOCKERFILE
podman build --tag "$image" "$work/source"
echo HANI_REAL_IMAGE_BUILT
podman run --rm --name "$init" --pod "$pod" --env-file "$work/app.env" --env-file "$work/accounts.env" \
  -e HANI_ACCEPTANCE_CONFIRM=INITIALIZE_EMPTY_ACCEPTANCE_ONLY -e HANI_ACCEPTANCE_EXPANDED=1 \
  "$image" node server-development/acceptance-init.cjs
podman run -d --init --name "$app" --pod "$pod" \
  --env-file "$work/app.env" --secret "$key,type=mount,target=/app/.hani-tls/key.pem,uid=1000,gid=1000,mode=0400" \
  -v "$work/tls.crt:/app/.hani-tls/cert.pem:ro" --read-only --tmpfs /tmp:rw,size=64m \
  --cap-drop=ALL --security-opt=no-new-privileges "$image" >/dev/null
endpoint=$(podman port "$infra" 8443/tcp)
[[ "$endpoint" =~ ^127\.0\.0\.1:[0-9]+$ ]]
probe_real(){ curl -fsS --max-time 4 --cacert "$work/tls.crt" "https://$endpoint/$1"; }
wait_real(){
  for i in $(seq 1 60); do
    if probe_real readyz >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}
wait_real
for e in healthz readyz hani-portal.html hani-attendance-ui.html hani-sequential-ui.html; do
  probe_real "$e" >/dev/null
done
test "$(curl -sS --max-time 4 --cacert "$work/tls.crt" -o /dev/null -w '%{http_code}' "https://$endpoint/api/signing/me")" = 401
echo HANI_REAL_APP_TLS_AND_AUTH_OK
counts(){
  test "$(podman exec "$db" psql -X -U postgres -d hani_acceptance -Atqc 'SELECT count(*) FROM hani_student_profiles')" = 13
  test "$(podman exec "$db" psql -X -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM hani_sign_accounts WHERE role='teacher'")" = 4
}
counts
podman restart "$db" >/dev/null
for i in $(seq 1 60); do
  if podman exec "$db" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1; then break; fi
  sleep 2
done
podman restart "$app" >/dev/null
endpoint=$(podman port "$infra" 8443/tcp)
wait_real
counts
echo HANI_REAL_APP_RESTART_PERSISTENCE_OK
cleanup_real
trap - EXIT ERR
# Verify that probe-specific resources are absent; no persistent deployment is claimed.
for c in "$app" "$db" "$init"; do
  if podman container exists "$c"; then echo "Temporary container cleanup failed"; exit 6; fi
done
if podman volume exists "$vol" || podman pod exists "$pod" || podman secret inspect "$key" >/dev/null 2>&1; then
  echo "Temporary resource cleanup failed"; exit 6
fi
test ! -e "$work"
echo HANI_REAL_APP_TEMPORARY_PROBE_OK
