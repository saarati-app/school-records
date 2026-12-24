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
# The dedicated hosted V5 deployment must use the controlled Mrfqy backup/restore
# migration gate. Do not silently enable daily archive on an unverified schema.
if [[ -f student-day-closure-release.txt ]] && [[ "$(docker compose exec -T db psql -X -U hani -d hani_acceptance -Atqc "SELECT to_regclass('public.hani_student_period_work') IS NOT NULL AND to_regclass('public.hani_student_day_archive') IS NULL")" == t ]]; then
  echo 'Daily archive schema requires the controlled backup/restore migration; upgrade refused'; exit 8
fi
if [[ -f academic-terms-release.txt ]]; then
  academic_schema_pending="$(docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U hani -d hani_acceptance -Atqc "SELECT to_regclass('public.hani_student_day_archive') IS NOT NULL AND (to_regclass('public.hani_academic_terms') IS NULL OR to_regclass('public.hani_academic_object_scope') IS NULL)")" || exit 8
  [[ "$academic_schema_pending" == f ]] || { echo 'Academic-term schema requires the controlled backup/restore migration; upgrade refused'; exit 8; }
fi
docker compose build central
docker compose up -d --no-deps central
docker compose exec -T central node -e 'const https=require("node:https"),fs=require("node:fs");let n=0;function check(){const q=https.get({hostname:"central",port:8443,path:"/readyz",ca:fs.readFileSync("/run/hani-tls/cert.pem")},r=>{r.resume();if(r.statusCode===200)return;retry()});q.setTimeout(4000,()=>q.destroy());q.on("error",retry)}function retry(){if(++n>=20){process.exitCode=1;return}setTimeout(check,3000)}check()'
echo 'Acceptance central ready; run external acceptance before approving.'
