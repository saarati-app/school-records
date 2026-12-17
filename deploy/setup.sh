#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
[[ $# == 1 && "$1" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*\.[a-zA-Z]{2,}$ ]] || { echo 'Usage: bash deploy/setup.sh acceptance.example.org'; exit 1; }
[[ ! -e .env && ! -e private ]] || { echo 'Existing setup preserved; use docker compose up -d for updates'; exit 1; }
command -v openssl >/dev/null
docker compose version >/dev/null
mkdir -p private/tls
openssl req -x509 -newkey rsa:3072 -nodes -days 365 -subj /CN=central -addext 'subjectAltName=DNS:central' -keyout private/tls/key.pem -out private/tls/cert.pem
# Container runs as UID 1000. Parent private directory remains mode 700 on host.
chmod 755 private/tls
chmod 644 private/tls/cert.pem
sudo chown 1000:1000 private/tls/key.pem
chmod 600 private/tls/key.pem
printf 'HANI_DOMAIN=%s\nHANI_DB_PASSWORD=%s\n' "$1" "$(openssl rand -hex 32)" > .env
for role in MANAGER TEACHER PARENT SUPERVISOR STUDENT; do printf 'HANI_ACCEPTANCE_%s_PASSWORD=%s\n' "$role" "$(openssl rand -hex 18)"; done > private/accounts.env
docker compose up -d --wait --wait-timeout 120 db
docker compose build central
set -a
source private/accounts.env
set +a
docker compose run --rm --no-deps -e HANI_ACCEPTANCE_MANAGER_PASSWORD -e HANI_ACCEPTANCE_TEACHER_PASSWORD -e HANI_ACCEPTANCE_PARENT_PASSWORD -e HANI_ACCEPTANCE_SUPERVISOR_PASSWORD -e HANI_ACCEPTANCE_STUDENT_PASSWORD -e HANI_ACCEPTANCE_CONFIRM=INITIALIZE_EMPTY_ACCEPTANCE_ONLY central node server-development/acceptance-init.cjs
docker compose up -d central edge
echo "Acceptance URL: https://$1"
echo 'Synthetic credentials: deploy/private/accounts.env (keep private)'
