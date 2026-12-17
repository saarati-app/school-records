#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ "${HANI_ACCEPTANCE_UPGRADE_CONFIRM:-}" == UPGRADE_SYNTHETIC_ONLY ]] || { echo 'Acceptance confirmation required'; exit 1; }
test -f .env
test -d private/tls
: "${HANI_BACKUP_KEY_FILE:?Required}"
exec 9>private/upgrade.lock
flock -n 9
bash backup-encrypted.sh
docker compose config --quiet
docker compose build central
docker compose up -d --no-deps central
docker compose exec -T central node -e 'const https=require("node:https"),fs=require("node:fs");let n=0;function check(){const q=https.get({hostname:"central",port:8443,path:"/readyz",ca:fs.readFileSync("/run/hani-tls/cert.pem")},r=>{r.resume();if(r.statusCode===200)return;retry()});q.setTimeout(4000,()=>q.destroy());q.on("error",retry)}function retry(){if(++n>=20){process.exitCode=1;return}setTimeout(check,3000)}check()'
echo 'Acceptance central ready; run external acceptance before approving.'
