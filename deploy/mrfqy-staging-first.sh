#!/usr/bin/env bash
# First installation of synthetic staging only. No production data or remote SSH.
# Execute from a clean, reviewed checkout under the dedicated rootless deploy user.
set -euo pipefail
umask 077
[[ $# == 1 && "$1" =~ ^[0-9a-f]{40}$ ]] || { echo 'Expected reviewed commit SHA'; exit 2; }
[[ "${HANI_STAGING_CONFIRM:-}" == INITIALIZE_SYNTHETIC_MRFQY_ONLY ]] || { echo 'Explicit synthetic staging confirmation required'; exit 2; }
[[ "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || { echo 'Rootless Podman required'; exit 2; }
root="$(git rev-parse --show-toplevel)"
cd "$root"
[[ "$(git rev-parse HEAD)" == "$1" && -z "$(git status --porcelain)" ]] || { echo 'Clean checkout at expected SHA required'; exit 2; }
state="$HOME/.hani-mrfqy-staging"
pod=hani-mrfqy-stage-pod
legacy_net=hani-mrfqy-stage-net
init=hani-mrfqy-stage-init
vol=hani-mrfqy-stage-db-data
db=hani-mrfqy-stage-db
app=hani-mrfqy-stage-app
key=hani-mrfqy-stage-tls-key
image="localhost/hani-mrfqy-stage:$1"
# Never reuse or delete a pre-existing staging state, even after a failed attempt.
[[ ! -e "$state" && ! -L "$state" ]] || { echo 'Existing staging state preserved; review before retry'; exit 3; }
for c in "$db" "$app" "$init"; do
  if podman container exists "$c"; then echo 'Existing container preserved'; exit 3; fi
done
if podman volume exists "$vol" || podman pod exists "$pod" || podman network exists "$legacy_net" || podman secret inspect "$key" >/dev/null 2>&1; then
  echo 'Existing staging resources preserved'; exit 3
fi
[[ ! -f deploy/supervisor-review-release.txt && ! -f deploy/academic-terms-release.txt ]] || { echo 'Bootstrap the reviewed predecessor then use the controlled staging update for additive migrations'; exit 3; }
mkdir -m 700 "$state"
printf '%s\n' "$1" > "$state/release.sha"
openssl req -x509 -newkey rsa:3072 -nodes -days 365 -subj /CN=localhost \
  -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -keyout "$state/tls.key" -out "$state/tls.crt" >/dev/null 2>&1
chmod 644 "$state/tls.crt"
podman secret create "$key" "$state/tls.key" >/dev/null
dbpass="$(openssl rand -hex 32)"
adminpass="$(openssl rand -hex 32)"
printf 'POSTGRES_USER=postgres\nPOSTGRES_DB=postgres\nPOSTGRES_PASSWORD=%s\n' "$adminpass" > "$state/db.env"
printf 'HANI_DATABASE_URL=postgresql://hani:%s@127.0.0.1:5432/hani_acceptance\nHANI_TLS_KEY=/app/.hani-tls/key.pem\nHANI_TLS_CERT=/app/.hani-tls/cert.pem\nHANI_STARTUP_RETRY=1\nPORT=8443\nNODE_ENV=production\n' "$dbpass" > "$state/app.env"
for role in MANAGER TEACHER PARENT SUPERVISOR STUDENT TEACHER_2 TEACHER_3 TEACHER_4; do
  printf 'HANI_ACCEPTANCE_%s_PASSWORD=%s\n' "$role" "$(openssl rand -hex 24)"
done > "$state/accounts.env"
podman pod create --name "$pod" -p 127.0.0.1:18443:8443 >/dev/null
podman volume create "$vol" >/dev/null
podman run -d --name "$db" --restart=unless-stopped --pod "$pod" --env-file "$state/db.env" \
  -v "$vol:/var/lib/postgresql/data" docker.io/library/postgres:16 >/dev/null
ready=false
for i in $(seq 1 90); do
  if podman exec "$db" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1; then ready=true; break; fi
  sleep 2
done
[[ "$ready" == true ]] || { echo 'PostgreSQL not ready; resources retained'; exit 4; }
# The application owns its isolated database but is not a cluster superuser.
printf "CREATE ROLE hani LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '%s';\nCREATE DATABASE hani_acceptance OWNER hani;\n" "$dbpass" |
  podman exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres >/dev/null
unset dbpass adminpass
# Match the successful VPS probe: precreate mountpoints for older read-only OCI runtimes.
# The generated build file contains no credentials and does not modify the checkout.
cat Dockerfile > "$state/Containerfile"
cat >> "$state/Containerfile" <<'DOCKERFILE'
USER root
RUN mkdir -p /app/.hani-tls && touch /app/.hani-tls/key.pem /app/.hani-tls/cert.pem && chmod 0400 /app/.hani-tls/key.pem
USER node
DOCKERFILE
podman build --file "$state/Containerfile" --tag "$image" .
podman run --rm --name "$init" --pod "$pod" --env-file "$state/app.env" --env-file "$state/accounts.env" \
  -e HANI_ACCEPTANCE_CONFIRM=INITIALIZE_EMPTY_ACCEPTANCE_ONLY -e HANI_ACCEPTANCE_EXPANDED=1 \
  "$image" node server-development/acceptance-init.cjs
podman run -d --init --name "$app" --restart=unless-stopped --pod "$pod" \
  --env-file "$state/app.env" --secret "$key,type=mount,target=/app/.hani-tls/key.pem,uid=1000,gid=1000,mode=0400" \
  -v "$state/tls.crt:/app/.hani-tls/cert.pem:ro" --read-only --tmpfs /tmp:rw,size=64m \
  --cap-drop=ALL --security-opt=no-new-privileges "$image" >/dev/null
probe() {
  curl --fail --silent --show-error --max-time 4 --cacert "$state/tls.crt" "https://127.0.0.1:18443/$1"
}
ready=false
for i in $(seq 1 60); do
  if probe readyz >/dev/null 2>&1; then ready=true; break; fi
  sleep 2
done
[[ "$ready" == true ]] || { echo 'Application not ready; resources retained'; exit 5; }
for endpoint in healthz readyz hani-portal.html hani-attendance-ui.html hani-sequential-ui.html; do
  probe "$endpoint" >/dev/null
done
test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' https://127.0.0.1:18443/api/signing/me)" = 401
test "$(podman exec "$db" psql -X -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM hani_student_profiles")" = 13
test "$(podman exec "$db" psql -X -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM hani_sign_accounts WHERE role='teacher'")" = 4
podman restart "$app" >/dev/null
ready=false
for i in $(seq 1 60); do
  if probe readyz >/dev/null 2>&1; then ready=true; break; fi
  sleep 2
done
[[ "$ready" == true ]]
printf '%s\n' 'HANI_MRFQY_SYNTHETIC_LOOPBACK_READY'
# No credentials are printed. TLS here is local only, not publicly trusted.
