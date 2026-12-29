#!/usr/bin/env bash
# Synthetic staging only. Additive migrations require explicit private preparation and verification.
set -euo pipefail
umask 077
[[ $# == 1 && "$1" =~ ^[0-9a-f]{40}$ ]] || exit 2
readonly release_sha="$1"
[[ "${HANI_STAGING_CONFIRM:-}" == INITIALIZE_SYNTHETIC_MRFQY_ONLY ]] || exit 2
[[ "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
[[ "$(git rev-parse HEAD)" == "$1" && -z "$(git status --porcelain)" ]] || exit 2
state="$HOME/.hani-mrfqy-staging"
app=hani-mrfqy-stage-app
db=hani-mrfqy-stage-db
pod=hani-mrfqy-stage-pod
key=hani-mrfqy-stage-tls-key
maintenance=hani-mrfqy-stage-maintenance
[[ -d "$state" && -f "$state/release.sha" && -f "$state/app.env" && -f "$state/tls.crt" ]] || exit 3
old=$(cat "$state/release.sha")
[[ "$old" =~ ^[0-9a-f]{40}$ && "$old" != "$1" ]] || exit 3
oldimage="localhost/hani-mrfqy-stage:$old"
newimage="localhost/hani-mrfqy-stage:$1"
# Ensure this is exactly the isolated staging instance; never update another application.
[[ "$(podman inspect --format '{{.ImageName}}' "$app")" == "$oldimage" ]] || exit 3
# The last successfully published container is the sequence authority. A failed
# update restores that exact container and therefore does not consume a number.
previous_number="$(podman inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$app" | sed -n 's/^HANI_PILOT_RELEASE_NUMBER=//p')"
if [[ -z "$previous_number" ]]; then previous_number=0; fi
[[ "$previous_number" =~ ^(0|[1-9][0-9]{0,5})$ && "$previous_number" -lt 999999 ]] || exit 3
release_number=$((previous_number+1))
podman pod exists "$pod"
podman volume exists hani-mrfqy-stage-db-data
podman secret inspect "$key" >/dev/null
# Preserve an unexpected existing maintenance process instead of deleting it.
if podman container exists "$maintenance"; then echo "Maintenance process needs review"; exit 3; fi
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
maintenance_started=false
clean_mode=false
clean_reset_now=false
clean_reset_prepared=false
clean_env=()
full_feature_lane=false
full_feature_apply_attempted=false
full_feature_env=()
if [[ -e deploy/school-full-feature-hosted-release.txt || -L deploy/school-full-feature-hosted-release.txt ]]; then
  source deploy/mrfqy-full-feature-lane-functions.sh
  full_feature_lane=true
fi
if [[ -e deploy/clean-application-release.txt || -L deploy/clean-application-release.txt ]]; then
  [[ -f deploy/clean-application-release.txt && ! -L deploy/clean-application-release.txt && "$(cat deploy/clean-application-release.txt)" == CLEAN_APPLICATION_RESET_V1 ]] || exit 8
  source deploy/clean-reset-functions.sh
  export HANI_CLEAN_RESET_CONFIRM=RESET_EXCLUSIVE_SYNTHETIC_OWNER_ONLY
  clean_mode=true
  clean_env=(-e HANI_CLEAN_APPLICATION=1)
  clean_rc=0
  clean_reset_needed "$db" "$state" "$1" || clean_rc=$?
  case "$clean_rc" in
    0) clean_reset_now=true; clean_generation="$1" ;;
    1) clean_generation="$(sed -n '2p' "$state/clean-reset-applied")"; echo HANI_CLEAN_RESET_ALREADY_APPLIED ;;
    *) echo 'Clean reset journal requires review'; exit 8 ;;
  esac
  [[ "$clean_generation" =~ ^[a-f0-9]{40}$ ]] || exit 8
  clean_env+=(-e "HANI_CLEAN_GENERATION=$clean_generation")
fi
stop_maintenance(){
  if [[ "$maintenance_started" == true ]]; then
    podman rm --force "$maintenance" >/dev/null
    maintenance_started=false
  fi
}
candidate_repair_failure_report(){
  # Candidate logs may contain sensitive data. Never print raw output. Parse
  # only the two explicitly structured repair markers, retaining allowlisted
  # aggregate counts, booleans and a fixed error category.
  podman logs "$app" 2>&1 | python3 -c '
import json,sys
numeric={"scopes","before","reconciled","waitingRemoved","remaining","legacyFormalReconciled","legacyDocumentReconciled","legacyBlocked409","legacyBlocked404"}
automatic={"active","orphan","proven","unproven"}
coverage={"ledgerOccurrences","activeAccountability","missingAccountability","mismatchedAccountability","documentCancelled","simpleConfirmed","legacyDocumentConfirmed","legacyFormalConfirmed","formalMismatchOrOtherActor","unverifiedCancelled","waitingActive","waitingCoveringActive","waitingCoveringMissing","waitingCoveringCancelled","waitingCoveringFormal","waitingCoveringAmbiguous","waitingNoCover","waitingProvenTyped","waitingProvenAudit","waitingUnprovenOnConfirmed"}
phases={"begin","owner-authorization","reviewed-scopes","coverage-before","simple-repair","legacy-repair","coverage-after","final-owner-authorization","unresolved","commit"}
codes={"42501","42P01","42703","23505","23503","23514","40001","40P01","57014"}
def counts(x,keys):
 return {k:v for k,v in x.items() if k in keys and type(v) is int and 0<=v<=10000000} if isinstance(x,dict) else {}
found=False
for line in sys.stdin:
 for prefix in ("HANI_CONFIRMED_ABSENCE_REPAIR ","HANI_CONFIRMED_ABSENCE_REPAIR_FAILURE "):
  if not line.startswith(prefix): continue
  try: x=json.loads(line[len(prefix):])
  except (ValueError,TypeError): continue
  if not isinstance(x,dict): continue
  if prefix.endswith("FAILURE "):
   v={"phase":x.get("phase") if x.get("phase") in phases else "unknown","code":x.get("code") if x.get("code") in codes else None,"status":x.get("status") if x.get("status") in (400,403,404,409,503) else None}
  else:
   v=counts(x,numeric)
   for k in ("authorized","committed"):
    if type(x.get(k)) is bool: v[k]=x[k]
   for k in ("automaticBefore","automaticAfter"): v[k]=counts(x.get(k),automatic)
   for k in ("coverageBefore","coverageAfter"): v[k]=counts(x.get(k),coverage)
  found=True
  print("HANI_STAGE_CANDIDATE_REPAIR_DIAGNOSTIC "+json.dumps(v,separators=(",",":")))
 if line.strip()=="Hani startup failed; check configuration and database schema": print("HANI_STAGE_CANDIDATE_STARTUP_FAILED")
if not found: print("HANI_STAGE_CANDIDATE_REPAIR_DIAGNOSTIC_UNAVAILABLE")
' || true
}
recover(){
  rc=$?
  trap - EXIT
  stop_maintenance || true
  if [[ "$verify_created" == true ]]; then podman exec "$db" dropdb -U postgres "$verify" >/dev/null 2>&1 || true; fi
  if [[ "$committed" != true && "$stopped" == true ]]; then
    if [[ "$full_feature_lane" == true ]]; then
      full_feature_rollback_safe || { if [[ "$new_attempted" == true ]]; then podman stop --time 20 "$app" >/dev/null 2>&1 || true; fi; echo 'Staging retained for private recovery; no automatic data rollback'; exit 7; }
    fi
    if [[ "$new_attempted" == true ]]; then candidate_repair_failure_report; podman rm -f "$app" >/dev/null 2>&1 || true; fi
    if [[ "$clean_reset_prepared" == true ]]; then
      clean_reset_rollback "$db" "$state" "$release_sha" || { echo 'Clean database rollback requires review'; exit 7; }
    fi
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
if [[ "$full_feature_lane" == true ]]; then full_feature_gate || { echo "Reviewed full-feature preparation gate refused"; exit 8; }; fi
if [[ "$clean_mode" == true ]]; then
  [[ -f Dockerfile.clean && ! -L Dockerfile.clean ]] || exit 8
  cat Dockerfile.clean > "$work/Containerfile"
else cat Dockerfile > "$work/Containerfile"; fi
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
if [[ "$full_feature_lane" == true ]]; then full_feature_filter_schema || exit 8; fi
# Only the three exact account SQL additions may differ; require a reviewed manifest.
account_env=()
account_migrate=false
account_prepared=false
account_marker="$state/account-recovery-stage.sha"
if [[ -f deploy/account-recovery-release.txt ]]; then
  [[ "$(cat deploy/account-recovery-release.txt)" == SYNTHETIC_ACCOUNT_RECOVERY_V1 ]] || exit 8
  source deploy/mrfqy-account-migration-functions.sh
  account_hash=$(sha256sum server-development/account-recovery.sql server-development/account-login-name.sql server-development/account-recovery-rate.sql | sha256sum | cut -d' ' -f1)
  for f in account-recovery account-login-name account-recovery-rate; do
    h=$(sha256sum "server-development/$f.sql" | cut -d' ' -f1)
    grep -Fxq "$h  ./$f.sql" "$work/new.schema" || exit 8
    if grep -Fq "  ./$f.sql" "$work/old.schema"; then grep -Fxq "$h  ./$f.sql" "$work/old.schema" || exit 8; fi
  done
  if [[ -e "$account_marker" ]]; then
    [[ -f "$account_marker" && ! -L "$account_marker" && "$(cat "$account_marker")" == "$account_hash" ]] || exit 8
    account_schema_ready hani_acceptance || exit 8
    account_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_account_recovery_codes') IS NULL AND to_regclass('public.hani_account_recovery_rate') IS NULL AND NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hani_sign_accounts' AND column_name='login_name')")" == t ]] || exit 8
    account_migrate=true
  fi
  # Existing core digest comparison must not accidentally permit a changed SQL file.
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Ev '  \./account-(recovery|login-name|recovery-rate)\.sql$' "$file" > "$file.core"
    mv "$file.core" "$file"
  done
  account_env=(-e HANI_ACCOUNT_RECOVERY_SYNTHETIC=ENABLE_SYNTHETIC_ACCOUNT_RECOVERY_V1)
fi

# Reviewed, additive binding table only. Its mapping cannot be changed by the app role.
binding_env=()
binding_migrate=false
binding_prepared=false
binding_marker="$state/staff-binding-stage.sha"
if [[ -f deploy/staff-binding-release.txt ]]; then
  [[ "$(cat deploy/staff-binding-release.txt)" == SYNTHETIC_STAFF_BINDING_V1 ]] || exit 8
  binding_env=(-e HANI_STAFF_BINDING_SYNTHETIC=ENABLE_SYNTHETIC_STAFF_BINDING_V1)
  binding_sql=server-development/staff-account-binding.sql
  binding_hash=$(sha256sum "$binding_sql" | cut -d' ' -f1)
  grep -Fxq "$binding_hash  ./staff-account-binding.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./staff-account-binding.sql' "$work/old.schema"; then grep -Fxq "$binding_hash  ./staff-account-binding.sql" "$work/old.schema" || exit 8; fi
  binding_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_staff_account_bindings') IS NOT NULL AND has_table_privilege('hani','hani_staff_account_bindings','SELECT') AND has_table_privilege('hani','hani_staff_account_bindings','INSERT') AND NOT has_table_privilege('hani','hani_staff_account_bindings','UPDATE') AND NOT has_table_privilege('hani','hani_staff_account_bindings','DELETE')")" == t ]]
  }
  if [[ -e "$binding_marker" ]]; then
    [[ -f "$binding_marker" && ! -L "$binding_marker" && "$(cat "$binding_marker")" == "$binding_hash" ]] || exit 8
    binding_ready hani_acceptance || exit 8
    binding_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_staff_account_bindings') IS NULL")" == t ]] || exit 8
    binding_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Ev '  \./staff-account-binding\.sql$' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

device_env=()
device_migrate=false
device_prepared=false
device_marker="$state/daily-device-stage.sha"
if [[ -f deploy/daily-device-release.txt ]]; then
  [[ "$(cat deploy/daily-device-release.txt)" == SYNTHETIC_DAILY_DEVICE_V1 && -f deploy/staff-binding-release.txt ]] || exit 8
  device_env=(-e HANI_DAILY_DEVICE_SYNTHETIC=ENABLE_SYNTHETIC_DAILY_DEVICE_V1)
  device_sql=server-development/daily-device.sql
  device_hash=$(sha256sum "$device_sql" | cut -d' ' -f1)
  grep -Fxq "$device_hash  ./daily-device.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./daily-device.sql' "$work/old.schema"; then grep -Fxq "$device_hash  ./daily-device.sql" "$work/old.schema" || exit 8; fi
  device_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_document_numbers') IS NOT NULL AND to_regclass('public.hani_push_keys') IS NOT NULL AND to_regclass('public.hani_push_devices') IS NOT NULL AND has_table_privilege('hani','hani_document_numbers','SELECT') AND has_table_privilege('hani','hani_document_numbers','INSERT') AND NOT has_table_privilege('hani','hani_document_numbers','UPDATE') AND NOT has_table_privilege('hani','hani_document_numbers','DELETE') AND has_table_privilege('hani','hani_push_keys','SELECT') AND has_table_privilege('hani','hani_push_keys','INSERT') AND NOT has_table_privilege('hani','hani_push_keys','UPDATE') AND NOT has_table_privilege('hani','hani_push_keys','DELETE') AND has_table_privilege('hani','hani_push_devices','SELECT,INSERT,UPDATE,DELETE')")" == t ]]
  }
  if [[ -e "$device_marker" ]]; then
    [[ -f "$device_marker" && ! -L "$device_marker" && "$(cat "$device_marker")" == "$device_hash" ]] || exit 8
    device_ready hani_acceptance || exit 8
    device_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_document_numbers') IS NULL AND to_regclass('public.hani_push_keys') IS NULL AND to_regclass('public.hani_push_devices') IS NULL")" == t ]] || exit 8
    device_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Ev '  \./daily-device\.sql$' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Reviewed additive student period workflow, on synthetic staging only.
period_env=()
period_migrate=false
period_prepared=false
period_marker="$state/student-period-workflow-stage.sha"
if [[ -f deploy/student-period-workflow-release.txt ]]; then
  [[ -f deploy/daily-device-release.txt && -f deploy/account-recovery-release.txt ]] || exit 8
  period_env=(-e HANI_STUDENT_PERIOD_WORKFLOW_SYNTHETIC=ENABLE_STUDENT_PERIOD_WORKFLOW_V1)
  period_sql=server-development/student-period-workflow.sql
  period_hash=$(sha256sum "$period_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/student-period-workflow-release.txt)" == "SYNTHETIC_STUDENT_PERIOD_WORKFLOW_V1 $period_hash" ]] || exit 8
  grep -Fxq "$period_hash  ./student-period-workflow.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./student-period-workflow.sql' "$work/old.schema"; then grep -Fxq "$period_hash  ./student-period-workflow.sql" "$work/old.schema" || exit 8; fi
  period_ready(){
    for t in hani_student_period_work hani_student_period_alerts; do
      [[ "$(account_query "$1" "SELECT to_regclass('public.$t') IS NOT NULL AND has_table_privilege('hani','public.$t','SELECT') AND has_table_privilege('hani','public.$t','INSERT') AND has_table_privilege('hani','public.$t','UPDATE') AND NOT has_table_privilege('hani','public.$t','DELETE') AND NOT has_table_privilege('hani','public.$t','TRUNCATE')")" == t ]] || return 1
    done
  }
  if [[ -e "$period_marker" ]]; then
    [[ -f "$period_marker" && ! -L "$period_marker" && "$(cat "$period_marker")" == "$period_hash" ]] || exit 8
    period_ready hani_acceptance || exit 8
    period_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_student_period_work') IS NULL AND to_regclass('public.hani_student_period_alerts') IS NULL")" == t ]] || exit 8
    period_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Ev '  \./student-period-workflow\.sql$' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Offline replay ledger: separate exact additive table with insert-only writes.
replay_env=()
replay_migrate=false
replay_prepared=false
replay_marker="$state/student-period-replay-stage.sha"
if [[ -f deploy/student-period-replay-release.txt ]]; then
  [[ -f deploy/student-period-workflow-release.txt ]] || exit 8
  replay_env=(-e HANI_STUDENT_PERIOD_REPLAY_SYNTHETIC=ENABLE_STUDENT_PERIOD_REPLAY_V1)
  replay_sql=server-development/student-period-replay.sql
  replay_hash=$(sha256sum "$replay_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/student-period-replay-release.txt)" == "SYNTHETIC_STUDENT_PERIOD_REPLAY_V1 $replay_hash" ]] || exit 8
  grep -Fxq "$replay_hash  ./student-period-replay.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./student-period-replay.sql' "$work/old.schema"; then grep -Fxq "$replay_hash  ./student-period-replay.sql" "$work/old.schema" || exit 8; fi
  replay_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_student_period_replay') IS NOT NULL AND has_table_privilege('hani','public.hani_student_period_replay','SELECT') AND has_table_privilege('hani','public.hani_student_period_replay','INSERT') AND NOT has_table_privilege('hani','public.hani_student_period_replay','UPDATE') AND NOT has_table_privilege('hani','public.hani_student_period_replay','DELETE') AND NOT has_table_privilege('hani','public.hani_student_period_replay','TRUNCATE')")" == t ]]
  }
  if [[ -e "$replay_marker" ]]; then
    [[ -f "$replay_marker" && ! -L "$replay_marker" && "$(cat "$replay_marker")" == "$replay_hash" ]] || exit 8
    replay_ready hani_acceptance || exit 8
    replay_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_student_period_replay') IS NULL")" == t ]] || exit 8
    replay_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Ev '  \./student-period-replay\.sql$' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Atomic, explicitly requested school notices and portfolio additions.
school_features_env=()
school_features_migrate=false
school_features_prepared=false
school_features_marker="$state/school-features-stage.sha"
if [[ -f deploy/school-features-release.txt ]]; then
  [[ -f deploy/student-period-replay-release.txt ]] || exit 8
  school_features_env=(-e HANI_SCHOOL_FEATURES=ENABLE_SCHOOL_NOTICES_PORTFOLIO_V1)
  notices_sql=server-development/school-notices.sql
  portfolio_sql=server-development/teacher-portfolio.sql
  notices_hash=$(sha256sum "$notices_sql" | cut -d' ' -f1)
  portfolio_hash=$(sha256sum "$portfolio_sql" | cut -d' ' -f1)
  school_features_hash="$notices_hash $portfolio_hash"
  [[ "$(cat deploy/school-features-release.txt)" == "SYNTHETIC_SCHOOL_FEATURES_V1 $school_features_hash" ]] || exit 8
  for tuple in "$notices_hash  ./school-notices.sql" "$portfolio_hash  ./teacher-portfolio.sql"; do
    grep -Fxq "$tuple" "$work/new.schema" || exit 8
    if grep -Fq "  ${tuple#*  }" "$work/old.schema"; then grep -Fxq "$tuple" "$work/old.schema" || exit 8; fi
  done
  school_features_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_school_notices') IS NOT NULL AND to_regclass('public.hani_teacher_portfolio_evidence') IS NOT NULL AND has_table_privilege('hani','public.hani_school_notices','SELECT') AND has_table_privilege('hani','public.hani_school_notices','INSERT') AND has_table_privilege('hani','public.hani_school_notices','UPDATE') AND NOT has_table_privilege('hani','public.hani_school_notices','DELETE') AND NOT has_table_privilege('hani','public.hani_school_notices','TRUNCATE') AND has_table_privilege('hani','public.hani_teacher_portfolio_evidence','SELECT') AND has_table_privilege('hani','public.hani_teacher_portfolio_evidence','INSERT') AND NOT has_table_privilege('hani','public.hani_teacher_portfolio_evidence','UPDATE') AND NOT has_table_privilege('hani','public.hani_teacher_portfolio_evidence','DELETE') AND NOT has_table_privilege('hani','public.hani_teacher_portfolio_evidence','TRUNCATE')")" == t ]]
  }
  if [[ -e "$school_features_marker" ]]; then
    [[ -f "$school_features_marker" && ! -L "$school_features_marker" && "$(cat "$school_features_marker")" == "$school_features_hash" ]] || exit 8
    school_features_ready hani_acceptance || exit 8
    school_features_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_school_notices') IS NULL AND to_regclass('public.hani_teacher_portfolio_evidence') IS NULL")" == t ]] || exit 8
    school_features_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Ev '  \./(school-notices|teacher-portfolio)\.sql$' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Explicit isolated supervisor review sidecar migration; never alters original signature archives.
supervisor_review_migrate=false
supervisor_review_prepared=false
supervisor_review_marker="$state/supervisor-review-stage.sha"
if [[ -f deploy/supervisor-review-release.txt ]]; then
  [[ -f deploy/school-features-release.txt ]] || exit 8
  supervisor_review_sql=server-development/supervisor-reviews.sql
  supervisor_review_hash=$(sha256sum "$supervisor_review_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/supervisor-review-release.txt)" == "SYNTHETIC_SUPERVISOR_REVIEW_V1 $supervisor_review_hash" ]] || exit 8
  grep -Fxq "$supervisor_review_hash  ./supervisor-reviews.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./supervisor-reviews.sql' "$work/old.schema"; then grep -Fxq "$supervisor_review_hash  ./supervisor-reviews.sql" "$work/old.schema" || exit 8; fi
  supervisor_review_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_sign_supervisor_reviews') IS NOT NULL AND has_table_privilege('hani','public.hani_sign_supervisor_reviews','SELECT') AND has_table_privilege('hani','public.hani_sign_supervisor_reviews','INSERT') AND NOT has_table_privilege('hani','public.hani_sign_supervisor_reviews','UPDATE') AND NOT has_table_privilege('hani','public.hani_sign_supervisor_reviews','DELETE') AND NOT has_table_privilege('hani','public.hani_sign_supervisor_reviews','TRUNCATE')")" == t ]]
  }
  if [[ -e "$supervisor_review_marker" ]]; then
    [[ -f "$supervisor_review_marker" && ! -L "$supervisor_review_marker" && "$(cat "$supervisor_review_marker")" == "$supervisor_review_hash" ]] || exit 8
    supervisor_review_ready hani_acceptance || exit 8
    supervisor_review_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_sign_supervisor_reviews') IS NULL")" == t ]] || exit 8
    supervisor_review_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./supervisor-reviews.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Additive supervisor review title v2. The previously pinned V1 SQL and
# every signed archive/evidence digest stay unchanged. Never infer a migration
# from schema drift: require the explicit release marker and private rehearsal.
supervisor_title_migrate=false
supervisor_title_prepared=false
supervisor_title_marker="$state/supervisor-review-title-v2.sha"
if [[ -e deploy/supervisor-review-title-release.txt || -L deploy/supervisor-review-title-release.txt ]]; then
  [[ -f deploy/supervisor-review-title-release.txt && ! -L deploy/supervisor-review-title-release.txt && -f deploy/supervisor-review-release.txt ]] || exit 8
  [[ "$supervisor_review_prepared" == true || "$supervisor_review_migrate" == true ]] || exit 8
  supervisor_title_sql=server-development/migrations/supervisor-review-title-v2.sql
  supervisor_title_hash=$(sha256sum "$supervisor_title_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/supervisor-review-title-release.txt)" == "SYNTHETIC_SUPERVISOR_REVIEW_TITLE_V2 $supervisor_title_hash" ]] || exit 8
  grep -Fxq "$supervisor_title_hash  ./migrations/supervisor-review-title-v2.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./migrations/supervisor-review-title-v2.sql' "$work/old.schema"; then grep -Fxq "$supervisor_title_hash  ./migrations/supervisor-review-title-v2.sql" "$work/old.schema" || exit 8; fi
  supervisor_title_ready(){
    [[ "$(account_query "$1" "SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.hani_sign_supervisor_reviews') AND attname='declared_title' AND atttypid='text'::regtype AND NOT attnotnull AND NOT attisdropped) AND EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.hani_sign_supervisor_reviews') AND conname='hani_sign_supervisor_reviews_declared_title_check' AND contype='c' AND convalidated)")" == t ]]
  }
  if [[ -e "$supervisor_title_marker" || -L "$supervisor_title_marker" ]]; then
    [[ -f "$supervisor_title_marker" && ! -L "$supervisor_title_marker" && "$(cat "$supervisor_title_marker")" == "$supervisor_title_hash" ]] || exit 8
    supervisor_title_ready hani_acceptance && supervisor_review_ready hani_acceptance || exit 8
    supervisor_title_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.hani_sign_supervisor_reviews') AND attname='declared_title' AND NOT attisdropped)")" == t ]] || exit 8
    supervisor_title_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./migrations/supervisor-review-title-v2.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Explicit isolated notification receipts migration; preserves existing data.
notification_receipts_migrate=false
notification_receipts_prepared=false
notification_receipts_marker="$state/notification-receipts-stage.sha"
if [[ -f deploy/notification-receipts-release.txt ]]; then
  [[ -f deploy/supervisor-review-release.txt ]] || exit 8
  notification_receipts_sql=server-development/notification-receipts.sql
  notification_receipts_hash=$(sha256sum "$notification_receipts_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/notification-receipts-release.txt)" == "SYNTHETIC_NOTIFICATION_RECEIPTS_V1" ]] || exit 8
  grep -Fxq "$notification_receipts_hash  ./notification-receipts.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./notification-receipts.sql' "$work/old.schema"; then grep -Fxq "$notification_receipts_hash  ./notification-receipts.sql" "$work/old.schema" || exit 8; fi
  notification_receipts_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_notification_receipts') IS NOT NULL AND has_table_privilege('hani','public.hani_notification_receipts','SELECT') AND has_table_privilege('hani','public.hani_notification_receipts','INSERT') AND NOT has_table_privilege('hani','public.hani_notification_receipts','UPDATE') AND has_column_privilege('hani','public.hani_notification_receipts','opened_at','UPDATE') AND has_column_privilege('hani','public.hani_notification_receipts','completed_at','UPDATE') AND NOT has_column_privilege('hani','public.hani_notification_receipts','item','UPDATE') AND NOT has_table_privilege('hani','public.hani_notification_receipts','DELETE') AND NOT has_table_privilege('hani','public.hani_notification_receipts','TRUNCATE')")" == t ]]
  }
  if [[ -e "$notification_receipts_marker" ]]; then
    [[ -f "$notification_receipts_marker" && ! -L "$notification_receipts_marker" && "$(cat "$notification_receipts_marker")" == "$notification_receipts_hash" ]] || exit 8
    notification_receipts_ready hani_acceptance || exit 8
    notification_receipts_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_notification_receipts') IS NULL")" == t ]] || exit 8
    notification_receipts_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./notification-receipts.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Explicit isolated daily student archive migration; preserves existing data.
student_day_archive_migrate=false
student_day_archive_prepared=false
student_day_archive_marker="$state/student-day-closure-stage.sha"
if [[ -f deploy/student-day-closure-release.txt ]]; then
  [[ -f deploy/notification-receipts-release.txt ]] || exit 8
  student_day_archive_sql=server-development/student-day-closure.sql
  student_day_archive_hash=$(sha256sum "$student_day_archive_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/student-day-closure-release.txt)" == "SYNTHETIC_STUDENT_DAY_ARCHIVE_V1" ]] || exit 8
  grep -Fxq "$student_day_archive_hash  ./student-day-closure.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./student-day-closure.sql' "$work/old.schema"; then grep -Fxq "$student_day_archive_hash  ./student-day-closure.sql" "$work/old.schema" || exit 8; fi
  student_day_archive_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_student_day_archive') IS NOT NULL AND has_table_privilege('hani','public.hani_student_day_archive','SELECT') AND has_table_privilege('hani','public.hani_student_day_archive','INSERT') AND NOT has_table_privilege('hani','public.hani_student_day_archive','UPDATE') AND has_column_privilege('hani','public.hani_student_day_archive','reopened_at','UPDATE') AND has_column_privilege('hani','public.hani_student_day_archive','reopened_by','UPDATE') AND NOT has_column_privilege('hani','public.hani_student_day_archive','pdf','UPDATE') AND NOT has_column_privilege('hani','public.hani_student_day_archive','snapshot','UPDATE') AND NOT has_column_privilege('hani','public.hani_student_day_archive','byte_digest','UPDATE') AND NOT has_table_privilege('hani','public.hani_student_day_archive','DELETE') AND NOT has_table_privilege('hani','public.hani_student_day_archive','TRUNCATE')")" == t ]]
  }
  if [[ -e "$student_day_archive_marker" ]]; then
    [[ -f "$student_day_archive_marker" && ! -L "$student_day_archive_marker" && "$(cat "$student_day_archive_marker")" == "$student_day_archive_hash" ]] || exit 8
    student_day_archive_ready hani_acceptance || exit 8
    student_day_archive_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_student_day_archive') IS NULL")" == t ]] || exit 8
    student_day_archive_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./student-day-closure.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Explicit isolated academic-term configuration and immutable object-scope sidecars.
academic_terms_env=()
academic_terms_migrate=false
academic_terms_prepared=false
academic_terms_marker="$state/academic-terms-stage.sha"
if [[ -f deploy/academic-terms-release.txt ]]; then
  [[ -f deploy/student-day-closure-release.txt ]] || exit 8
  academic_terms_sql=server-development/academic-terms.sql
  academic_terms_hash=$(sha256sum "$academic_terms_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/academic-terms-release.txt)" == "SYNTHETIC_ACADEMIC_TERMS_V1 $academic_terms_hash" ]] || exit 8
  grep -Fxq "$academic_terms_hash  ./academic-terms.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./academic-terms.sql' "$work/old.schema"; then grep -Fxq "$academic_terms_hash  ./academic-terms.sql" "$work/old.schema" || exit 8; fi
  academic_terms_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_academic_terms') IS NOT NULL AND to_regclass('public.hani_academic_object_scope') IS NOT NULL AND has_table_privilege('hani','public.hani_academic_terms','SELECT') AND has_table_privilege('hani','public.hani_academic_terms','INSERT') AND has_table_privilege('hani','public.hani_academic_terms','UPDATE') AND NOT has_table_privilege('hani','public.hani_academic_terms','DELETE') AND NOT has_table_privilege('hani','public.hani_academic_terms','TRUNCATE') AND has_table_privilege('hani','public.hani_academic_object_scope','SELECT') AND has_table_privilege('hani','public.hani_academic_object_scope','INSERT') AND NOT has_table_privilege('hani','public.hani_academic_object_scope','UPDATE') AND NOT has_table_privilege('hani','public.hani_academic_object_scope','DELETE') AND NOT has_table_privilege('hani','public.hani_academic_object_scope','TRUNCATE')")" == t ]]
  }
  if [[ -e "$academic_terms_marker" || -L "$academic_terms_marker" ]]; then
    [[ -f "$academic_terms_marker" && ! -L "$academic_terms_marker" && "$(cat "$academic_terms_marker")" == "$academic_terms_hash" ]] || exit 8
    academic_terms_ready hani_acceptance || exit 8
    academic_terms_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_academic_terms') IS NULL AND to_regclass('public.hani_academic_object_scope') IS NULL")" == t ]] || exit 8
    academic_terms_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./academic-terms.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
  academic_terms_env=(-e HANI_ACADEMIC_TERMS=ENABLE_ACADEMIC_TERMS_V1)
fi

# Dedicated manager identity preference table, scoped to the authenticated manager.
manager_identity_env=()
manager_identity_migrate=false
manager_identity_prepared=false
manager_identity_marker="$state/manager-identity-stage.sha"
if [[ -f deploy/manager-identity-release.txt ]]; then
  [[ -f deploy/academic-terms-release.txt && -f deploy/clean-application-release.txt ]] || exit 8
  manager_identity_sql=server-development/manager-identity.sql
  manager_identity_hash=$(sha256sum "$manager_identity_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/manager-identity-release.txt)" == "SYNTHETIC_MANAGER_IDENTITY_V1 $manager_identity_hash" ]] || exit 8
  grep -Fxq "$manager_identity_hash  ./manager-identity.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./manager-identity.sql' "$work/old.schema"; then grep -Fxq "$manager_identity_hash  ./manager-identity.sql" "$work/old.schema" || exit 8; fi
  manager_identity_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_manager_identity') IS NOT NULL AND has_table_privilege('hani','public.hani_manager_identity','SELECT') AND has_table_privilege('hani','public.hani_manager_identity','INSERT') AND NOT has_table_privilege('hani','public.hani_manager_identity','UPDATE') AND has_column_privilege('hani','public.hani_manager_identity','signature','UPDATE') AND has_column_privilege('hani','public.hani_manager_identity','stamp_png','UPDATE') AND has_column_privilege('hani','public.hani_manager_identity','revision','UPDATE') AND has_column_privilege('hani','public.hani_manager_identity','updated_at','UPDATE') AND NOT has_column_privilege('hani','public.hani_manager_identity','account','UPDATE') AND NOT has_column_privilege('hani','public.hani_manager_identity','school','UPDATE') AND NOT has_table_privilege('hani','public.hani_manager_identity','DELETE') AND NOT has_table_privilege('hani','public.hani_manager_identity','TRUNCATE')")" == t ]]
  }
  if [[ -e "$manager_identity_marker" || -L "$manager_identity_marker" ]]; then
    [[ -f "$manager_identity_marker" && ! -L "$manager_identity_marker" && "$(cat "$manager_identity_marker")" == "$manager_identity_hash" ]] || exit 8
    manager_identity_ready hani_acceptance || exit 8
    manager_identity_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_manager_identity') IS NULL")" == t ]] || exit 8
    manager_identity_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./manager-identity.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
  manager_identity_env=(-e HANI_MANAGER_IDENTITY=ENABLE_MANAGER_IDENTITY_V1)
fi

# Dedicated director portfolio evidence table, scoped to the authenticated manager.
director_portfolio_env=()
director_portfolio_migrate=false
director_portfolio_prepared=false
director_portfolio_marker="$state/director-portfolio-stage.sha"
if [[ -f deploy/director-portfolio-release.txt ]]; then
  [[ -f deploy/academic-terms-release.txt && -f deploy/clean-application-release.txt && -f deploy/manager-identity-release.txt && -f deploy/school-features-release.txt ]] || exit 8
  director_portfolio_sql=server-development/director-portfolio.sql
  director_portfolio_hash=$(sha256sum "$director_portfolio_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/director-portfolio-release.txt)" == "SYNTHETIC_DIRECTOR_PORTFOLIO_V1 $director_portfolio_hash" ]] || exit 8
  grep -Fxq "$director_portfolio_hash  ./director-portfolio.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./director-portfolio.sql' "$work/old.schema"; then grep -Fxq "$director_portfolio_hash  ./director-portfolio.sql" "$work/old.schema" || exit 8; fi
  director_portfolio_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_director_portfolio_evidence') IS NOT NULL AND has_table_privilege('hani','public.hani_director_portfolio_evidence','SELECT') AND has_table_privilege('hani','public.hani_director_portfolio_evidence','INSERT') AND NOT has_table_privilege('hani','public.hani_director_portfolio_evidence','UPDATE') AND NOT has_table_privilege('hani','public.hani_director_portfolio_evidence','DELETE') AND NOT has_table_privilege('hani','public.hani_director_portfolio_evidence','TRUNCATE')")" == t ]]
  }
  if [[ -e "$director_portfolio_marker" || -L "$director_portfolio_marker" ]]; then
    [[ -f "$director_portfolio_marker" && ! -L "$director_portfolio_marker" && "$(cat "$director_portfolio_marker")" == "$director_portfolio_hash" ]] || exit 8
    director_portfolio_ready hani_acceptance || exit 8
    director_portfolio_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_director_portfolio_evidence') IS NULL")" == t ]] || exit 8
    director_portfolio_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./director-portfolio.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
  director_portfolio_env=(-e HANI_DIRECTOR_PORTFOLIO=ENABLE_DIRECTOR_PORTFOLIO_V1)
fi

# Private official identities: dedicated export-only service, never general JSON.
official_identity_env=()
official_identity_migrate=false
official_identity_prepared=false
official_identity_marker="$state/official-identity-stage.sha"
if [[ -f deploy/official-identity-release.txt ]]; then
  [[ -f deploy/director-portfolio-release.txt && -f deploy/clean-application-release.txt ]] || exit 8
  official_identity_sql=server-development/student-official-identity.sql
  official_identity_hash=$(sha256sum "$official_identity_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/official-identity-release.txt)" == "SYNTHETIC_OFFICIAL_IDENTITY_V1 $official_identity_hash" ]] || exit 8
  grep -Fxq "$official_identity_hash  ./student-official-identity.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./student-official-identity.sql' "$work/old.schema"; then grep -Fxq "$official_identity_hash  ./student-official-identity.sql" "$work/old.schema" || exit 8; fi
  official_identity_ready(){
    [[ "$(account_query "$1" "SELECT (SELECT count(*) FROM public.hani_official_identity_migration WHERE version=1)=1 AND (SELECT bool_and(has_table_privilege('hani',t,'SELECT') AND has_table_privilege('hani',t,'INSERT') AND NOT has_table_privilege('hani',t,'UPDATE') AND NOT has_table_privilege('hani',t,'DELETE') AND has_column_privilege('hani',t,'civil_id','UPDATE') AND has_column_privilege('hani',t,'revision','UPDATE') AND has_column_privilege('hani',t,'updated_by','UPDATE') AND has_column_privilege('hani',t,'updated_at','UPDATE') AND NOT has_table_privilege('hani',t,'TRUNCATE')) FROM unnest(ARRAY['public.hani_teacher_official_identity','public.hani_student_official_identity']) t) AND (SELECT bool_and(has_table_privilege('hani',t,'INSERT') AND NOT has_table_privilege('hani',t,'SELECT') AND NOT has_table_privilege('hani',t,'UPDATE') AND NOT has_table_privilege('hani',t,'DELETE') AND NOT has_table_privilege('hani',t,'TRUNCATE')) FROM unnest(ARRAY['public.hani_teacher_official_identity_audit','public.hani_student_official_identity_audit']) t) AND has_table_privilege('hani','public.hani_official_identity_migration','SELECT') AND NOT has_table_privilege('hani','public.hani_official_identity_migration','INSERT') AND NOT has_table_privilege('hani','public.hani_official_identity_migration','UPDATE') AND NOT has_table_privilege('hani','public.hani_official_identity_migration','DELETE') AND NOT has_table_privilege('hani','public.hani_official_identity_migration','TRUNCATE')")" == t ]]
  }
  official_identity_apply(){
    { cat "$official_identity_sql"; printf '%s\n' 'GRANT SELECT,INSERT,UPDATE(civil_id,revision,updated_by,updated_at) ON public.hani_teacher_official_identity,public.hani_student_official_identity TO hani;' 'GRANT INSERT ON public.hani_teacher_official_identity_audit,public.hani_student_official_identity_audit TO hani;' 'GRANT SELECT ON public.hani_official_identity_migration TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    official_identity_ready "$1"
  }
  if [[ -e "$official_identity_marker" || -L "$official_identity_marker" ]]; then
    [[ -f "$official_identity_marker" && ! -L "$official_identity_marker" && "$(cat "$official_identity_marker")" == "$official_identity_hash" ]] || exit 8
    official_identity_ready hani_acceptance || exit 8
    official_identity_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT count(*)=0 FROM pg_tables WHERE schemaname='public' AND tablename IN ('hani_teacher_official_identity','hani_teacher_official_identity_audit','hani_student_official_identity','hani_student_official_identity_audit','hani_official_identity_migration')")" == t ]] || exit 8
    official_identity_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./student-official-identity.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
  official_identity_env=(-e HANI_OFFICIAL_IDENTITY=ENABLE_OFFICIAL_IDENTITY_V1)
fi

# Additive school authority grant ledger. No operational adapter enabled by this migration.
school_authority_env=()
school_authority_migrate=false
school_authority_prepared=false
school_authority_marker="$state/school-authority-stage.sha"
if [[ -f deploy/school-authority-release.txt ]]; then
  [[ -f deploy/academic-terms-release.txt && -f deploy/clean-application-release.txt && -f deploy/director-portfolio-release.txt && -f deploy/official-identity-release.txt ]] || exit 8
  school_authority_sql=server-development/school-authority.sql
  school_authority_hash=$(sha256sum "$school_authority_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/school-authority-release.txt)" == "SYNTHETIC_SCHOOL_AUTHORITY_V1 $school_authority_hash" ]] || exit 8
  grep -Fxq "$school_authority_hash  ./school-authority.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./school-authority.sql' "$work/old.schema"; then grep -Fxq "$school_authority_hash  ./school-authority.sql" "$work/old.schema" || exit 8; fi
  school_authority_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_school_authority_grants') IS NOT NULL AND has_table_privilege('hani','public.hani_school_authority_grants','SELECT') AND has_table_privilege('hani','public.hani_school_authority_grants','INSERT') AND has_column_privilege('hani','public.hani_school_authority_grants','revoked_at','UPDATE') AND has_column_privilege('hani','public.hani_school_authority_grants','revoked_by','UPDATE') AND has_column_privilege('hani','public.hani_school_authority_grants','revision','UPDATE') AND NOT has_table_privilege('hani','public.hani_school_authority_grants','UPDATE') AND NOT has_column_privilege('hani','public.hani_school_authority_grants','grantee','UPDATE') AND NOT has_column_privilege('hani','public.hani_school_authority_grants','scopes','UPDATE') AND NOT has_table_privilege('hani','public.hani_school_authority_grants','DELETE') AND NOT has_table_privilege('hani','public.hani_school_authority_grants','TRUNCATE')")" == t ]]
  }
  if [[ -e "$school_authority_marker" || -L "$school_authority_marker" ]]; then
    [[ -f "$school_authority_marker" && ! -L "$school_authority_marker" && "$(cat "$school_authority_marker")" == "$school_authority_hash" ]] || exit 8
    school_authority_ready hani_acceptance || exit 8
    school_authority_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_school_authority_grants') IS NULL")" == t ]] || exit 8
    school_authority_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./school-authority.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
  school_authority_env=(-e HANI_SCHOOL_AUTHORITY_SCHEMA=ENABLE_SCHOOL_AUTHORITY_SCHEMA_V1)
fi

# Separate optional later principal review ledger; append-only, never rewrites source.
authority_review_env=()
authority_review_migrate=false
authority_review_prepared=false
authority_review_marker="$state/authority-review-stage.sha"
if [[ -f deploy/authority-review-release.txt ]]; then
  [[ -f deploy/school-authority-release.txt && -f deploy/official-identity-release.txt ]] || exit 8
  authority_review_sql=server-development/authority-review.sql
  authority_review_hash=$(sha256sum "$authority_review_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/authority-review-release.txt)" == "SYNTHETIC_AUTHORITY_REVIEW_V1 $authority_review_hash" ]] || exit 8
  grep -Fxq "$authority_review_hash  ./authority-review.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./authority-review.sql' "$work/old.schema"; then grep -Fxq "$authority_review_hash  ./authority-review.sql" "$work/old.schema" || exit 8; fi
  authority_review_ready(){
    [[ "$(account_query "$1" "SELECT to_regclass('public.hani_authority_reviews') IS NOT NULL AND has_table_privilege('hani','public.hani_authority_reviews','SELECT') AND has_table_privilege('hani','public.hani_authority_reviews','INSERT') AND NOT has_table_privilege('hani','public.hani_authority_reviews','UPDATE') AND NOT has_table_privilege('hani','public.hani_authority_reviews','DELETE') AND NOT has_table_privilege('hani','public.hani_authority_reviews','TRUNCATE')")" == t ]]
  }
  if [[ -e "$authority_review_marker" || -L "$authority_review_marker" ]]; then
    [[ -f "$authority_review_marker" && ! -L "$authority_review_marker" && "$(cat "$authority_review_marker")" == "$authority_review_hash" ]] || exit 8
    authority_review_ready hani_acceptance || exit 8
    authority_review_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT to_regclass('public.hani_authority_reviews') IS NULL")" == t ]] || exit 8
    authority_review_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./authority-review.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
  authority_review_env=(-e HANI_AUTHORITY_REVIEW_SCHEMA=ENABLE_AUTHORITY_REVIEW_SCHEMA_V1)
fi

# Additive immutable absence-coverage link on the existing authority ledger.
coverage_migrate=false
coverage_prepared=false
coverage_marker="$state/school-authority-coverage-stage.sha"
if [[ -f deploy/school-authority-coverage-release.txt ]]; then
  [[ -f deploy/school-authority-release.txt && -f deploy/authority-review-release.txt ]] || exit 8
  coverage_sql=server-development/school-authority-coverage.sql
  coverage_hash=$(sha256sum "$coverage_sql" | cut -d' ' -f1)
  [[ "$(cat deploy/school-authority-coverage-release.txt)" == "SYNTHETIC_SCHOOL_AUTHORITY_COVERAGE_V1 $coverage_hash" ]] || exit 8
  grep -Fxq "$coverage_hash  ./school-authority-coverage.sql" "$work/new.schema" || exit 8
  if grep -Fq '  ./school-authority-coverage.sql' "$work/old.schema"; then grep -Fxq "$coverage_hash  ./school-authority-coverage.sql" "$work/old.schema" || exit 8; fi
  coverage_ready(){
    [[ "$(account_query "$1" "SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hani_school_authority_grants' AND column_name='replacement_for' AND data_type='uuid' AND is_nullable='YES') AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hani_school_authority_grants' AND column_name='replacement_absence_fingerprints' AND data_type='ARRAY' AND udt_name='_text' AND is_nullable='YES') AND EXISTS(SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey) WHERE c.conrelid='public.hani_school_authority_grants'::regclass AND c.confrelid=c.conrelid AND c.contype='f' AND a.attname='replacement_for') AND EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.hani_school_authority_grants'::regclass AND conname='hani_authority_replacement_not_self' AND contype='c' AND convalidated) AND EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.hani_school_authority_grants'::regclass AND conname='hani_authority_replacement_source' AND contype='c' AND convalidated) AND to_regclass('public.hani_authority_replacement') IS NOT NULL AND has_table_privilege('hani','public.hani_school_authority_grants','SELECT') AND has_table_privilege('hani','public.hani_school_authority_grants','INSERT') AND NOT has_column_privilege('hani','public.hani_school_authority_grants','replacement_for','UPDATE') AND NOT has_column_privilege('hani','public.hani_school_authority_grants','replacement_absence_fingerprints','UPDATE') AND NOT has_table_privilege('hani','public.hani_school_authority_grants','DELETE')")" == t ]]
  }
  if [[ -e "$coverage_marker" || -L "$coverage_marker" ]]; then
    [[ -f "$coverage_marker" && ! -L "$coverage_marker" && "$(cat "$coverage_marker")" == "$coverage_hash" ]] || exit 8
    coverage_ready hani_acceptance || exit 8
    coverage_prepared=true
  else
    [[ "$(account_query hani_acceptance "SELECT NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hani_school_authority_grants' AND column_name IN ('replacement_for','replacement_absence_fingerprints'))")" == t ]] || exit 8
    coverage_migrate=true
  fi
  for file in "$work/old.schema" "$work/new.schema"; do
    grep -Fv '  ./school-authority-coverage.sql' "$file" > "$file.core"; mv "$file.core" "$file"
  done
fi

# Explicit verified operational activation marker, separate from schema.
authority_operational_env=()
if [[ -f deploy/school-authority-operational.txt ]]; then
  [[ -f deploy/school-authority-release.txt && -f deploy/authority-review-release.txt ]] || exit 8
  authority_operational_files=(
    server-development/school-authority.cjs server-development/school-authority-http.cjs
    server-development/school-authority-runtime.cjs server-development/school-authority-adapters.cjs
    server-development/approval-stamp.cjs server-development/authority-review.cjs
    server-development/delegated-paper-attendance.cjs server-development/paper-attendance-pdf.cjs
    server-development/student-attendance-authority.cjs server-development/student-store.cjs
    server-development/student-period-workflow.cjs server-development/v5-student-register-pdf.cjs
    server-development/staff-absence-authority.cjs server-development/staff-absence-delegated.cjs
    server-development/staff-ledger.cjs server-development/accountability-pdf.cjs
    server-development/clean-document-authority.cjs server-development/clean-document-authority-http.cjs
    server-development/clean-documents.cjs server-development/clean-document-pdf.cjs
    server-development/v5-meeting-pdf.cjs server-development/weekly-editorial-authority.cjs
    server-development/clean-weekly-pdf.cjs server-development/sequential-policy.cjs
    server-development/sequential-store.cjs server-development/sequential-http.cjs
    server-development/document-numbers.cjs server-development/start.cjs
    server-development/redacted-approved-pdf.cjs
    server-development/school-grade-authority.cjs server-development/staff-absence-withdrawal.cjs
    server-development/staff-waiting-fence.cjs
    server-development/official-footer-pdf.cjs server-development/supervisor-reviews.cjs
    server-development/sequential-pdf.cjs server-development/v5-staff-rolling-pdf.cjs
    server-development/staff-grouped-archive.cjs
  )
  authority_operational_hash=$(sha256sum "${authority_operational_files[@]}" | sha256sum | cut -d' ' -f1)
  [[ "$(cat deploy/school-authority-operational.txt)" == "SYNTHETIC_SCHOOL_AUTHORITY_OPERATIONAL_V1 $authority_operational_hash" ]] || exit 8
  authority_operational_env=(-e HANI_SCHOOL_AUTHORITY_RUNTIME=ENABLE_VERIFIED_SCHOOL_AUTHORITY_V1)
fi

# Owner preparation is separate; preserve the exact core digest and private guard.
owner_prepared=false
if [[ -f deploy/owner-dashboard-release.txt ]]; then
  [[ "$(cat deploy/owner-dashboard-release.txt)" == SYNTHETIC_EXCLUSIVE_OWNER_V1 ]] || exit 8
  mig=server-development/migrations/project-owner-grant.sql
  [[ -f "$state/owner-migration.sha" && ! -L "$state/owner-migration.sha" ]] || { echo 'Private owner preparation not verified'; exit 8; }
  mig_hash=$(sha256sum "$mig" | cut -d' ' -f1)
  [[ "$(cat "$state/owner-migration.sha")" == "$mig_hash" ]] || exit 8
  grep -Fxq "$mig_hash  ./migrations/project-owner-grant.sql" "$work/new.schema" || exit 8
  if ! cmp -s "$work/old.schema" "$work/new.schema"; then
    grep -Fv '  ./migrations/project-owner-grant.sql' "$work/new.schema" > "$work/new.core"
    cmp -s "$work/old.schema" "$work/new.core" || { echo 'Unapproved schema change'; exit 8; }
  fi
  [[ "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM hani_project_owner_grant g JOIN hani_sign_accounts a ON a.id=g.account AND a.school=g.school WHERE g.enabled AND a.active AND a.role='manager' AND a.id<>'acceptance-manager' AND a.school='hani-acceptance-synthetic'")" == 1 ]] || exit 8
  bound_account=$(sed -n 's/^HANI_PROJECT_OWNER_ACCOUNT=//p' "$state/app.env")
  [[ "$bound_account" =~ ^[a-zA-Z0-9_-]{1,128}$ && "$bound_account" != acceptance-* ]] || exit 8
  [[ "$(sed -n 's/^HANI_PROJECT_OWNER_SCHOOL=//p' "$state/app.env")" == hani-acceptance-synthetic ]] || exit 8
  [[ "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM hani_project_owner_grant WHERE singleton AND enabled AND account='$bound_account' AND school='hani-acceptance-synthetic'")" == 1 ]] || exit 8
  unset bound_account
  owner_prepared=true
  if [[ "$clean_mode" == true && -f server-development/school-grade-authority.cjs ]]; then clean_env+=(-e HANI_GRADE_ONLY_SCHOOL=hani-acceptance-synthetic); fi
else
  cmp -s "$work/old.schema" "$work/new.schema" || { echo 'Schema change requires a separately tested migration and rollback'; exit 8; }
fi
# Separate, tested synthetic-only additive migration explicitly requested by release manifest.
reconciliation_env=()
native_env=()
native_prepared=false
native_migrate=false
native_marker="$state/native-v5-stage.sha"
if [[ -f deploy/native-v5-release.txt ]]; then
  [[ "$(cat deploy/native-v5-release.txt)" == SYNTHETIC_OWNER_NATIVE_V5_V1 && "$owner_prepared" == true ]] || exit 8
  native_sql=server-development/legacy-stage.sql
  native_hash=$(sha256sum "$native_sql" | cut -d' ' -f1)
  grep -Fxq "$native_hash  ./legacy-stage.sql" "$work/new.schema" || exit 8
  native_count=$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM pg_tables WHERE schemaname='public' AND tablename IN ('hani_legacy_stage','hani_legacy_stage_history')")
  if [[ "$native_count" == 0 && ! -e "$native_marker" ]]; then native_migrate=true
  elif [[ "$native_count" == 2 && -f "$native_marker" && ! -L "$native_marker" && "$(cat "$native_marker")" == "$native_hash" ]]; then native_prepared=true
  else echo 'Native V5 schema marker or table mismatch'; exit 8; fi
  native_env=(-e HANI_V5_HOSTED_SYNTHETIC=ENABLE_OWNER_V5_SYNTHETIC)
fi
if (( ${#account_env[@]} )); then
  [[ "$native_prepared" == true && "$owner_prepared" == true && -f deploy/reconciliation-preview-release.txt ]] || { echo 'Account migration requires existing exclusive native V5'; exit 8; }
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
fi
if [[ -f deploy/reconciliation-preview-release.txt ]]; then
  [[ "$(cat deploy/reconciliation-preview-release.txt)" == SYNTHETIC_RECONCILIATION_PREVIEW_V1 ]] || exit 8
  table_count="$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM pg_tables WHERE schemaname='public'")"
  if [[ "$table_count" == 18 ]]; then
    [[ "$old" == 60949786a8c7a8827c86985c142b4f39e11478d6 ]] || { echo 'Unsupported original staging release'; exit 8; }
    HANI_RECONCILIATION_MIGRATE_CONFIRM=MIGRATE_SYNTHETIC_RECONCILIATION_ONLY bash deploy/mrfqy-reconciliation-migration.sh "$1"
  elif [[ ! -f "$state/reconciliation-migration.sha" ]] || { [[ "$table_count" != 23 ]] && ! { [[ "$table_count" == 24 && "$owner_prepared" == true ]] || [[ "$table_count" == 26 && "$owner_prepared" == true && "$native_prepared" == true ]] || [[ "$table_count" == 28 && "$account_prepared" == true ]] || [[ "$table_count" == 29 && "$binding_prepared" == true && "$account_prepared" == true ]] || [[ "$table_count" == 32 && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 34 && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 35 && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 37 && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 38 && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 39 && "$notification_receipts_prepared" == true && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 40 && "$student_day_archive_prepared" == true && "$notification_receipts_prepared" == true && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 42 && "$academic_terms_prepared" == true && "$student_day_archive_prepared" == true && "$notification_receipts_prepared" == true && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 43 && "$manager_identity_prepared" == true && "$academic_terms_prepared" == true && "$student_day_archive_prepared" == true && "$notification_receipts_prepared" == true && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 44 && "$director_portfolio_prepared" == true && "$manager_identity_prepared" == true && "$academic_terms_prepared" == true && "$student_day_archive_prepared" == true && "$notification_receipts_prepared" == true && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 49 && "$official_identity_prepared" == true && "$director_portfolio_prepared" == true && "$manager_identity_prepared" == true && "$academic_terms_prepared" == true && "$student_day_archive_prepared" == true && "$notification_receipts_prepared" == true && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 50 && "$school_authority_prepared" == true && "$official_identity_prepared" == true && "$director_portfolio_prepared" == true && "$manager_identity_prepared" == true && "$academic_terms_prepared" == true && "$student_day_archive_prepared" == true && "$notification_receipts_prepared" == true && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]] || [[ "$table_count" == 51 && "$authority_review_prepared" == true && "$school_authority_prepared" == true && "$official_identity_prepared" == true && "$director_portfolio_prepared" == true && "$manager_identity_prepared" == true && "$academic_terms_prepared" == true && "$student_day_archive_prepared" == true && "$notification_receipts_prepared" == true && "$supervisor_review_prepared" == true && "$school_features_prepared" == true && "$replay_prepared" == true && "$period_prepared" == true && "$device_prepared" == true && "$binding_prepared" == true ]]; }; }; then
    echo 'Unexpected reconciliation migration state; refusal'; exit 8
  fi
  reconciliation_env=(-e HANI_STAFF_RECONCILIATION_SYNTHETIC=ENABLE_SYNTHETIC_RECONCILIATION_PREVIEW)
fi
# Freeze application writes before dumping and comparing the restored verification database.
if [[ "$full_feature_lane" == true ]]; then
  # The reviewed predecessor already has every stock migration. Never combine
  # this additive lane with a clean reset or another migration.
  [[ "$clean_mode" == true && "$clean_reset_now" == false && "$owner_prepared" == true && "$native_prepared" == true && -n "${authority_operational_env[*]}" ]] || exit 8
  for previous in account binding device period replay school_features supervisor_review supervisor_title notification_receipts student_day_archive academic_terms manager_identity director_portfolio official_identity school_authority authority_review coverage; do
    prepared="${previous}_prepared"; migrate="${previous}_migrate"
    [[ "${!prepared}" == true && "${!migrate}" == false ]] || exit 8
  done
  [[ "$native_migrate" == false ]] || exit 8
  full_feature_tables hani_acceptance 51 || exit 8
fi
podman stop --time 20 "$app" >/dev/null
stopped=true
# Serve a credential-free maintenance page while writes are frozen. DB never exposed to this container.
maintenance_started=true
podman run -d --init --name "$maintenance" --pod "$pod" --read-only --tmpfs /tmp:rw,size=16m \
  --cap-drop=ALL --security-opt=no-new-privileges --secret "$key,type=mount,target=/app/.hani-tls/key.pem,uid=1000,gid=1000,mode=0400" \
  -v "$state/tls.crt:/app/.hani-tls/cert.pem:ro" --entrypoint node "$newimage" /app/server-development/deploy-maintenance.cjs >/dev/null
for i in $(seq 1 25); do
  if curl -sS --max-time 2 --cacert "$state/tls.crt" -D "$work/maintenance.headers" -o /dev/null https://127.0.0.1:18443/healthz 2>/dev/null && grep -iq '^X-Hani-Maintenance: 1' "$work/maintenance.headers"; then break; fi
  sleep 1
done
grep -iq '^X-Hani-Maintenance: 1' "$work/maintenance.headers"
echo HANI_STAGE_MAINTENANCE_READY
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
digest_tables(){
  local database=$1 prefix=$2 table
  shift 2
  {
    for table in "$@"; do
      [[ "$table" =~ ^[a-z_][a-z0-9_]*$ ]] || exit 8
      printf '\\echo HANI_TABLE_BEGIN %s\n' "$table"
      printf 'SELECT row_to_json(t)::text FROM public.%s t ORDER BY row_to_json(t)::text;\n' "$table"
    done
  } | podman exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$database" -At | \
     python3 deploy/stream-table-digests.py "$work" "$prefix" "$@"
}
digest_tables hani_acceptance hani_acceptance "${tables[@]}"
digest_tables "$verify" "$verify" "${tables[@]}"
for table in "${tables[@]}"; do
  cmp "$work/hani_acceptance.$table" "$work/$verify.$table"
done
if [[ "$full_feature_lane" == true ]]; then full_feature_external_restore || exit 8; fi
if [[ "$native_migrate" == true ]]; then
  test "${#tables[@]}" = 24
  # Rehearse the exact additive SQL against the independently restored backup before modifying staging.
  { cat "$native_sql"; printf '%s\n' "ALTER TABLE hani_legacy_stage OWNER TO hani;" "ALTER TABLE hani_legacy_stage_history OWNER TO hani;"; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$verify" -f - >/dev/null
  [[ "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$verify" -Atqc "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" == 26 ]] || exit 8
  test "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$verify" -Atqc "SELECT has_table_privilege('hani','hani_legacy_stage','SELECT') AND has_table_privilege('hani','hani_legacy_stage','INSERT') AND has_table_privilege('hani','hani_legacy_stage','UPDATE') AND has_table_privilege('hani','hani_legacy_stage_history','SELECT') AND has_table_privilege('hani','hani_legacy_stage_history','INSERT')")" = t
  for table in "${tables[@]}"; do
    podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$verify" -Atc "SELECT row_to_json(t)::text FROM $table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/migration.$table"
    cmp "$work/hani_acceptance.$table" "$work/migration.$table"
  done
  { cat "$native_sql"; printf '%s\n' "ALTER TABLE hani_legacy_stage OWNER TO hani;" "ALTER TABLE hani_legacy_stage_history OWNER TO hani;"; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -f - >/dev/null
  for table in "${tables[@]}"; do
    podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atc "SELECT row_to_json(t)::text FROM $table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/migration-live.$table"
    cmp "$work/hani_acceptance.$table" "$work/migration-live.$table"
  done
  podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atc "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 26
  for table in hani_legacy_stage hani_legacy_stage_history; do
    test "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT count(*) FROM $table")" = 0
    podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atc "SELECT row_to_json(t)::text FROM $table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.$table"
  done
  printf '%s\n' "$native_hash" > "$native_marker.new"; mv -T "$native_marker.new" "$native_marker"
  native_prepared=true
  echo HANI_NATIVE_V5_ADDITIVE_MIGRATION_VERIFIED
fi
if [[ "$account_migrate" == true ]]; then
  test "${#tables[@]}" = 26
  for table in "${tables[@]}"; do
    account_old_digest hani_acceptance "$table" > "$work/account-before.$table"
    account_old_digest "$verify" "$table" > "$work/account-restored.$table"
    cmp "$work/account-before.$table" "$work/account-restored.$table"
  done
  account_apply "$verify"
  for table in "${tables[@]}"; do
    account_old_digest "$verify" "$table" > "$work/account-after.$table"
    cmp "$work/account-before.$table" "$work/account-after.$table"
  done
  [[ "$(account_query "$verify" "SELECT count(*) FROM hani_sign_accounts WHERE login_name IS NOT NULL")" == 0 ]] || exit 8
  [[ "$(account_query "$verify" "SELECT (SELECT count(*) FROM hani_account_recovery_codes)+(SELECT count(*) FROM hani_account_recovery_rate)")" == 0 ]] || exit 8
  # The restored database passed; apply identical atomic SQL to paused staging.
  account_apply hani_acceptance
  for table in "${tables[@]}"; do
    account_old_digest hani_acceptance "$table" > "$work/account-after-live.$table"
    cmp "$work/account-before.$table" "$work/account-after-live.$table"
  done
  [[ "$(account_query hani_acceptance "SELECT count(*) FROM hani_sign_accounts WHERE login_name IS NOT NULL")" == 0 ]] || exit 8
  [[ "$(account_query hani_acceptance "SELECT (SELECT count(*) FROM hani_account_recovery_codes)+(SELECT count(*) FROM hani_account_recovery_rate)")" == 0 ]] || exit 8
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"
  test "${#tables[@]}" = 28
  for table in "${tables[@]}"; do
    account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.$table"
  done
  printf '%s\n' "$account_hash" > "$account_marker.new"
  mv -T "$account_marker.new" "$account_marker"
  account_prepared=true
  echo HANI_ACCOUNT_HOSTED_MIGRATION_PRESERVED_ALL_ROWS
fi
if [[ "$binding_migrate" == true ]]; then
  [[ "$account_prepared" == true && "$native_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 28
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  binding_apply(){
    { cat "$binding_sql"; printf '%s\n' 'GRANT SELECT, INSERT ON public.hani_staff_account_bindings TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    binding_ready "$1"
  }
  binding_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM hani_staff_account_bindings")" = 0
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 29
  for table in "${tables[@]}"; do
    account_query "$verify" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/binding-restored.$table"
    cmp "$work/hani_acceptance.$table" "$work/binding-restored.$table"
  done
  binding_apply hani_acceptance
  for table in "${tables[@]}"; do
    account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/binding-live.$table"
    cmp "$work/hani_acceptance.$table" "$work/binding-live.$table"
  done
  test "$(account_query hani_acceptance "SELECT count(*) FROM hani_staff_account_bindings")" = 0
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 29
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_staff_account_bindings t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_staff_account_bindings"
  printf '%s\n' "$binding_hash" > "$binding_marker.new"; mv -T "$binding_marker.new" "$binding_marker"
  echo HANI_STAFF_BINDING_MIGRATION_PRESERVED_ALL_ROWS
fi
if [[ "$device_migrate" == true ]]; then
  [[ "$(account_query hani_acceptance "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" == 29 ]] || exit 8
  device_apply(){
    { cat "$device_sql"; printf '%s\n' 'GRANT SELECT, INSERT ON public.hani_document_numbers,public.hani_push_keys TO hani;' 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.hani_push_devices TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    device_ready "$1"
  }
  device_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 32
  for table in "${tables[@]}"; do
    account_query "$verify" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/device-restored.$table"
    cmp "$work/hani_acceptance.$table" "$work/device-restored.$table"
  done
  device_apply hani_acceptance
  for table in "${tables[@]}"; do
    account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/device-live.$table"
    cmp "$work/hani_acceptance.$table" "$work/device-live.$table"
  done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 32
  for table in hani_document_numbers hani_push_keys hani_push_devices; do
    test "$(account_query hani_acceptance "SELECT count(*) FROM public.$table")" = 0
    account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.$table"
  done
  printf '%s\n' "$device_hash" > "$device_marker.new"; mv -T "$device_marker.new" "$device_marker"
  echo HANI_DAILY_DEVICE_MIGRATION_PRESERVED_ALL_ROWS
fi
if [[ "$period_migrate" == true ]]; then
  [[ "$account_prepared" == true && "$native_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 32
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  period_apply(){
    { cat "$period_sql"; printf '%s\n' 'GRANT SELECT, INSERT, UPDATE ON public.hani_student_period_work,public.hani_student_period_alerts TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    period_ready "$1"
  }
  period_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 34
  for table in "${tables[@]}"; do
    account_query "$verify" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/period-restored.$table"
    cmp "$work/hani_acceptance.$table" "$work/period-restored.$table"
  done
  for table in hani_student_period_work hani_student_period_alerts; do
    test "$(account_query "$verify" "SELECT count(*) FROM public.$table")" = 0
  done
  period_apply hani_acceptance
  for table in "${tables[@]}"; do
    account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/period-live.$table"
    cmp "$work/hani_acceptance.$table" "$work/period-live.$table"
  done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 34
  for table in hani_student_period_work hani_student_period_alerts; do
    test "$(account_query hani_acceptance "SELECT count(*) FROM public.$table")" = 0
    account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.$table"
  done
  printf '%s\n' "$period_hash" > "$period_marker.new"; mv -T "$period_marker.new" "$period_marker"
  period_prepared=true
  echo HANI_STUDENT_PERIOD_MIGRATION_PRESERVED_ALL_ROWS
fi
if [[ "$replay_migrate" == true ]]; then
  [[ "$period_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 34
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  replay_apply(){
    { cat "$replay_sql"; printf '%s\n' 'GRANT SELECT, INSERT ON public.hani_student_period_replay TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    replay_ready "$1"
  }
  replay_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 35
  test "$(account_query "$verify" "SELECT count(*) FROM public.hani_student_period_replay")" = 0
  digest_tables "$verify" replay-restored "${tables[@]}"
  for table in "${tables[@]}"; do
    cmp "$work/hani_acceptance.$table" "$work/replay-restored.$table"
  done
  replay_apply hani_acceptance
  digest_tables "hani_acceptance" replay-live "${tables[@]}"
  for table in "${tables[@]}"; do
    cmp "$work/hani_acceptance.$table" "$work/replay-live.$table"
  done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 35
  test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_student_period_replay")" = 0
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_student_period_replay t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_student_period_replay"
  printf '%s\n' "$replay_hash" > "$replay_marker.new"; mv -T "$replay_marker.new" "$replay_marker"
  replay_prepared=true
  echo HANI_STUDENT_REPLAY_MIGRATION_PRESERVED_ALL_ROWS
fi
if [[ "$school_features_migrate" == true ]]; then
  [[ "$replay_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 35
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  school_features_apply(){
    { cat "$notices_sql" "$portfolio_sql"; printf '%s\n' 'GRANT SELECT, INSERT, UPDATE ON public.hani_school_notices TO hani;' 'GRANT SELECT, INSERT ON public.hani_teacher_portfolio_evidence TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    school_features_ready "$1"
  }
  school_features_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 37
  for table in hani_school_notices hani_teacher_portfolio_evidence; do test "$(account_query "$verify" "SELECT count(*) FROM public.$table")" = 0; done
  digest_tables "$verify" school-features-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/school-features-restored.$table"; done
  school_features_apply hani_acceptance
  digest_tables hani_acceptance school-features-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/school-features-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 37
  for table in hani_school_notices hani_teacher_portfolio_evidence; do
    test "$(account_query hani_acceptance "SELECT count(*) FROM public.$table")" = 0
    account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.$table"
  done
  printf '%s\n' "$school_features_hash" > "$school_features_marker.new"; mv -T "$school_features_marker.new" "$school_features_marker"
  school_features_prepared=true
  echo HANI_SCHOOL_FEATURES_MIGRATION_PRESERVED_ALL_35_TABLES
fi
if [[ "$supervisor_review_migrate" == true ]]; then
  [[ "$school_features_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 37
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  supervisor_review_apply(){
    { cat "$supervisor_review_sql"; printf '%s\n' 'GRANT SELECT, INSERT ON public.hani_sign_supervisor_reviews TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    supervisor_review_ready "$1"
  }
  supervisor_review_apply "$verify"
  supervisor_review_apply "$verify" # Rehearse idempotence against the restored database.
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 38
  test "$(account_query "$verify" "SELECT count(*) FROM public.hani_sign_supervisor_reviews")" = 0
  digest_tables "$verify" supervisor-review-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/supervisor-review-restored.$table"; done
  supervisor_review_apply hani_acceptance
  digest_tables hani_acceptance supervisor-review-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/supervisor-review-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 38
  test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_sign_supervisor_reviews")" = 0
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_sign_supervisor_reviews t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_sign_supervisor_reviews"
  printf '%s\n' "$supervisor_review_hash" > "$supervisor_review_marker.new"; mv -T "$supervisor_review_marker.new" "$supervisor_review_marker"
  supervisor_review_prepared=true
  echo HANI_SUPERVISOR_REVIEW_MIGRATION_PRESERVED_ALL_37_TABLES
fi
if [[ "$notification_receipts_migrate" == true ]]; then
  [[ "$supervisor_review_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 38
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  notification_receipts_apply(){
    { cat "$notification_receipts_sql"; printf '%s\n' 'GRANT SELECT, INSERT, UPDATE(opened_at, completed_at) ON public.hani_notification_receipts TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    notification_receipts_ready "$1"
  }
  notification_receipts_apply "$verify"
  notification_receipts_apply "$verify" # Rehearse idempotence against the restored database.
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 39
  test "$(account_query "$verify" "SELECT count(*) FROM public.hani_notification_receipts")" = 0
  digest_tables "$verify" notification-receipts-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/notification-receipts-restored.$table"; done
  notification_receipts_apply hani_acceptance
  digest_tables hani_acceptance notification-receipts-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/notification-receipts-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 39
  test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_notification_receipts")" = 0
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_notification_receipts t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_notification_receipts"
  printf '%s\n' "$notification_receipts_hash" > "$notification_receipts_marker.new"; mv -T "$notification_receipts_marker.new" "$notification_receipts_marker"
  notification_receipts_prepared=true
  echo HANI_NOTIFICATION_RECEIPTS_MIGRATION_PRESERVED_ALL_38_TABLES
fi
if [[ "$student_day_archive_migrate" == true ]]; then
  [[ "$notification_receipts_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 39
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  student_day_archive_apply(){
    { cat "$student_day_archive_sql"; printf '%s\n' 'GRANT SELECT, INSERT, UPDATE(reopened_at, reopened_by) ON public.hani_student_day_archive TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    student_day_archive_ready "$1"
  }
  student_day_archive_apply "$verify"
  student_day_archive_apply "$verify" # Rehearse idempotence against the restored database.
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 40
  test "$(account_query "$verify" "SELECT count(*) FROM public.hani_student_day_archive")" = 0
  digest_tables "$verify" student-day-closure-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/student-day-closure-restored.$table"; done
  student_day_archive_apply hani_acceptance
  digest_tables hani_acceptance student-day-closure-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/student-day-closure-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 40
  test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_student_day_archive")" = 0
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_student_day_archive t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_student_day_archive"
  printf '%s\n' "$student_day_archive_hash" > "$student_day_archive_marker.new"; mv -T "$student_day_archive_marker.new" "$student_day_archive_marker"
  student_day_archive_prepared=true
  echo HANI_STUDENT_DAY_ARCHIVE_MIGRATION_PRESERVED_ALL_39_TABLES
fi
if [[ "$academic_terms_migrate" == true ]]; then
  [[ "$student_day_archive_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 40
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  academic_terms_apply(){
    { cat "$academic_terms_sql"; printf '%s\n' 'GRANT SELECT, INSERT, UPDATE ON public.hani_academic_terms TO hani;' 'GRANT SELECT, INSERT ON public.hani_academic_object_scope TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    academic_terms_ready "$1"
  }
  academic_terms_apply "$verify"
  academic_terms_apply "$verify" # Rehearse exact SQL idempotence on the independent restored backup.
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 42
  for table in hani_academic_terms hani_academic_object_scope; do test "$(account_query "$verify" "SELECT count(*) FROM public.$table")" = 0; done
  digest_tables "$verify" academic-terms-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/academic-terms-restored.$table"; done
  academic_terms_apply hani_acceptance
  digest_tables hani_acceptance academic-terms-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/academic-terms-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 42
  for table in hani_academic_terms hani_academic_object_scope; do
    test "$(account_query hani_acceptance "SELECT count(*) FROM public.$table")" = 0
    account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.$table"
  done
  printf '%s\n' "$academic_terms_hash" > "$academic_terms_marker.new"; mv -T "$academic_terms_marker.new" "$academic_terms_marker"
  academic_terms_prepared=true
  echo HANI_ACADEMIC_TERMS_MIGRATION_PRESERVED_ALL_40_TABLES
fi
if [[ "$manager_identity_migrate" == true ]]; then
  [[ "$academic_terms_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 42
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  manager_identity_apply(){
    { cat "$manager_identity_sql"; printf '%s\n' 'GRANT SELECT, INSERT, UPDATE(signature,stamp_png,revision,updated_at) ON public.hani_manager_identity TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    manager_identity_ready "$1"
  }
  manager_identity_apply "$verify"
  manager_identity_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 43
  test "$(account_query "$verify" "SELECT count(*) FROM public.hani_manager_identity")" = 0
  digest_tables "$verify" manager-identity-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/manager-identity-restored.$table"; done
  manager_identity_apply hani_acceptance
  digest_tables hani_acceptance manager-identity-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/manager-identity-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 43
  test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_manager_identity")" = 0
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_manager_identity t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_manager_identity"
  printf '%s\n' "$manager_identity_hash" > "$manager_identity_marker.new"; mv -T "$manager_identity_marker.new" "$manager_identity_marker"
  manager_identity_prepared=true
  echo HANI_MANAGER_IDENTITY_MIGRATION_PRESERVED_ALL_42_TABLES
fi
if [[ "$director_portfolio_migrate" == true ]]; then
  [[ "$academic_terms_prepared" == true && "$owner_prepared" == true && "$manager_identity_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 43
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  director_portfolio_apply(){
    { cat "$director_portfolio_sql"; printf '%s\n' 'GRANT SELECT, INSERT ON public.hani_director_portfolio_evidence TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    director_portfolio_ready "$1"
  }
  director_portfolio_apply "$verify"
  director_portfolio_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 44
  test "$(account_query "$verify" "SELECT count(*) FROM public.hani_director_portfolio_evidence")" = 0
  digest_tables "$verify" director-portfolio-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/director-portfolio-restored.$table"; done
  director_portfolio_apply hani_acceptance
  digest_tables hani_acceptance director-portfolio-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/director-portfolio-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 44
  test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_director_portfolio_evidence")" = 0
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_director_portfolio_evidence t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_director_portfolio_evidence"
  printf '%s\n' "$director_portfolio_hash" > "$director_portfolio_marker.new"; mv -T "$director_portfolio_marker.new" "$director_portfolio_marker"
  director_portfolio_prepared=true
  echo HANI_DIRECTOR_PORTFOLIO_MIGRATION_PRESERVED_ALL_43_TABLES
fi
if [[ "$official_identity_migrate" == true ]]; then
  [[ "$director_portfolio_prepared" == true && "$academic_terms_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 44
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  official_identity_apply "$verify"
  official_identity_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 49
  digest_tables "$verify" official-identity-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/official-identity-restored.$table"; done
  official_identity_apply hani_acceptance
  digest_tables hani_acceptance official-identity-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/official-identity-live.$table"; done
  for database in "$verify" hani_acceptance; do
    account_query "$database" "SELECT school_id,source_staff_id,civil_id,revision FROM public.hani_teacher_official_identity ORDER BY school_id,source_staff_id" | sha256sum | cut -d' ' -f1 > "$work/$database.official-identity-private.sha"
  done
  cmp "$work/$verify.official-identity-private.sha" "$work/hani_acceptance.official-identity-private.sha"
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 49
  digest_tables hani_acceptance hani_acceptance hani_teacher_official_identity hani_teacher_official_identity_audit hani_student_official_identity hani_student_official_identity_audit hani_official_identity_migration
  printf '%s\n' "$official_identity_hash" > "$official_identity_marker.new"; mv -T "$official_identity_marker.new" "$official_identity_marker"
  official_identity_prepared=true
  echo HANI_OFFICIAL_IDENTITY_MIGRATION_PRESERVED_ALL_44_TABLES
fi
if [[ "$school_authority_migrate" == true ]]; then
  [[ "$academic_terms_prepared" == true && "$owner_prepared" == true && "$director_portfolio_prepared" == true && "$official_identity_prepared" == true ]] || exit 8
  # Official-identity migration is the required verified predecessor.
  authority_before=49
  test "${#tables[@]}" = "$authority_before"
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  school_authority_apply(){
    { cat "$school_authority_sql"; printf '%s\n' 'GRANT SELECT, INSERT, UPDATE(revoked_at,revoked_by,revision) ON public.hani_school_authority_grants TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    school_authority_ready "$1"
  }
  # Prior identity migration is independently replayed on both DBs and may
  # insert its own timestamped marker. Compare every clone row against its own
  # before snapshot, not against the independently timestamped live marker.
  # The preceding migration already verified the 44 originals and private keys.
  digest_tables "$verify" authority-before-restored "${tables[@]}"
  school_authority_apply "$verify"
  school_authority_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = "$((authority_before+1))"
  test "$(account_query "$verify" "SELECT count(*) FROM public.hani_school_authority_grants")" = 0
  digest_tables "$verify" authority-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/authority-before-restored.$table" "$work/authority-restored.$table"; done
  school_authority_apply hani_acceptance
  digest_tables hani_acceptance authority-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/authority-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = "$((authority_before+1))"
  test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_school_authority_grants")" = 0
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_school_authority_grants t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_school_authority_grants"
  printf '%s\n' "$school_authority_hash" > "$school_authority_marker.new"; mv -T "$school_authority_marker.new" "$school_authority_marker"
  school_authority_prepared=true
  echo HANI_SCHOOL_AUTHORITY_MIGRATION_PRESERVED_ALL_BASE_TABLES
fi
if [[ "$authority_review_migrate" == true ]]; then
  [[ "$school_authority_prepared" == true && "$official_identity_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 50
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  authority_review_apply(){
    { cat "$authority_review_sql"; printf '%s\n' 'GRANT SELECT, INSERT ON public.hani_authority_reviews TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    authority_review_ready "$1"
  }
  digest_tables "$verify" review-before-restored "${tables[@]}"
  authority_review_apply "$verify"
  authority_review_apply "$verify"
  test "$(account_query "$verify" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 51
  test "$(account_query "$verify" "SELECT count(*) FROM public.hani_authority_reviews")" = 0
  digest_tables "$verify" review-restored "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/review-before-restored.$table" "$work/review-restored.$table"; done
  authority_review_apply hani_acceptance
  digest_tables hani_acceptance review-live "${tables[@]}"
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/review-live.$table"; done
  account_query hani_acceptance "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/hani_acceptance.tables"
  mapfile -t tables < "$work/hani_acceptance.tables"; test "${#tables[@]}" = 51
  test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_authority_reviews")" = 0
  account_query hani_acceptance "SELECT row_to_json(t)::text FROM public.hani_authority_reviews t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1 > "$work/hani_acceptance.hani_authority_reviews"
  printf '%s\n' "$authority_review_hash" > "$authority_review_marker.new"; mv -T "$authority_review_marker.new" "$authority_review_marker"
  authority_review_prepared=true
  echo HANI_AUTHORITY_REVIEW_MIGRATION_PRESERVED_ALL_50_TABLES
fi
if [[ "$coverage_migrate" == true ]]; then
  [[ "$school_authority_prepared" == true && "$authority_review_prepared" == true && "$owner_prepared" == true ]] || exit 8
  test "${#tables[@]}" = 51
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  # Compare exact pre-existing ledger rows excluding only the newly nullable column;
  # additionally compare every other table's full contents. No grants created.
  coverage_old_digest(){
    account_query "$1" "SELECT (to_jsonb(t)-'replacement_for'-'replacement_absence_fingerprints')::text FROM public.hani_school_authority_grants t ORDER BY (to_jsonb(t)-'replacement_for'-'replacement_absence_fingerprints')::text" | sha256sum | cut -d' ' -f1
  }
  coverage_apply(){
    { cat "$coverage_sql"; printf '%s\n' 'GRANT SELECT, INSERT, UPDATE(revoked_at,revoked_by,revision) ON public.hani_school_authority_grants TO hani;'; } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - >/dev/null
    coverage_ready "$1"
  }
  for database in "$verify" hani_acceptance; do
    digest_tables "$database" "coverage-before-$database" "${tables[@]}"
    coverage_old_digest "$database" > "$work/coverage-before.$database"
    coverage_apply "$database"
    if [[ "$database" == "$verify" ]]; then coverage_apply "$database"; fi
    test "$(account_query "$database" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 51
    test "$(account_query "$database" "SELECT count(*) FROM public.hani_school_authority_grants WHERE replacement_for IS NOT NULL OR replacement_absence_fingerprints IS NOT NULL")" = 0
    coverage_old_digest "$database" > "$work/coverage-after.$database"; cmp "$work/coverage-before.$database" "$work/coverage-after.$database"
    digest_tables "$database" "coverage-after-$database" "${tables[@]}"
    for table in "${tables[@]}"; do
      [[ "$table" == hani_school_authority_grants ]] || cmp "$work/coverage-before-$database.$table" "$work/coverage-after-$database.$table"
    done
  done
  digest_tables hani_acceptance hani_acceptance "${tables[@]}"
  printf '%s\n' "$coverage_hash" > "$coverage_marker.new"; mv -T "$coverage_marker.new" "$coverage_marker"
  coverage_prepared=true
  echo HANI_SCHOOL_AUTHORITY_COVERAGE_MIGRATION_PRESERVED_ALL_51_TABLES
fi
if [[ "$supervisor_title_migrate" == true ]]; then
  [[ "$supervisor_review_prepared" == true && "$owner_prepared" == true ]] || exit 8
  [[ "$(account_query hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || exit 8
  # Restore and rehearse first. Only the newly nullable column is excluded
  # from the review ledger projection; all other tables, signed PDF archive
  # bytes and audit rows are compared in full. No grants or backfill change.
  supervisor_title_old_digest(){
    account_query "$1" "SELECT (to_jsonb(t)-'declared_title')::text FROM public.hani_sign_supervisor_reviews t ORDER BY (to_jsonb(t)-'declared_title')::text" | sha256sum | cut -d' ' -f1
  }
  supervisor_title_apply(){
    podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - < "$supervisor_title_sql" >/dev/null
    supervisor_title_ready "$1"
  }
  for database in "$verify" hani_acceptance; do
    digest_tables "$database" "supervisor-title-before-$database" "${tables[@]}"
    supervisor_title_old_digest "$database" > "$work/supervisor-title-before.$database"
    supervisor_title_apply "$database"
    if [[ "$database" == "$verify" ]]; then supervisor_title_apply "$database"; fi
    test "$(account_query "$database" "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = "${#tables[@]}"
    test "$(account_query "$database" "SELECT count(*) FROM public.hani_sign_supervisor_reviews WHERE declared_title IS NOT NULL")" = 0
    supervisor_title_old_digest "$database" > "$work/supervisor-title-after.$database"; cmp "$work/supervisor-title-before.$database" "$work/supervisor-title-after.$database"
    digest_tables "$database" "supervisor-title-after-$database" "${tables[@]}"
    for table in "${tables[@]}"; do
      [[ "$table" == hani_sign_supervisor_reviews ]] || cmp "$work/supervisor-title-before-$database.$table" "$work/supervisor-title-after-$database.$table"
    done
  done
  cmp "$work/supervisor-title-before.$verify" "$work/supervisor-title-before.hani_acceptance"
  supervisor_review_ready hani_acceptance || exit 8
  digest_tables hani_acceptance hani_acceptance "${tables[@]}"
  title_tmp="$(mktemp "$state/.supervisor-review-title-v2.XXXXXX")"
  printf '%s\n' "$supervisor_title_hash" > "$title_tmp"; mv -T "$title_tmp" "$supervisor_title_marker"
  supervisor_title_prepared=true
  echo HANI_SUPERVISOR_REVIEW_TITLE_MIGRATION_PRESERVED_EVIDENCE_AND_ARCHIVES
fi
if [[ "$full_feature_lane" == true ]]; then full_feature_migrate; fi
podman exec "$db" dropdb -U postgres "$verify"
verify_created=false
echo HANI_STAGE_BACKUP_RESTORE_VERIFIED
# Actual durable volume check: restart the existing DB only after the independent
# restore has matched every table. The old application is still paused.
podman restart --time 20 "$db" >/dev/null
db_ready
podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atc "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/postrestart.tables"
cmp "$work/hani_acceptance.tables" "$work/postrestart.tables"
digest_tables hani_acceptance postrestart "${tables[@]}"
for table in "${tables[@]}"; do
  cmp "$work/hani_acceptance.$table" "$work/postrestart.$table"
done
echo HANI_STAGE_DATABASE_RESTART_PERSISTENCE_OK
# One explicitly requested, named rollback checkpoint. Do not export private
# state or database bytes into the portable tracked-source archive. All DB
# reads/restore checks run before serving the new application, still under the
# existing restricted deployment lock. Only the final verified hosted release
# publishes the new directory; later releases never overwrite it.
checkpoint_pending=''
checkpoint_final=''
if [[ -e deploy/pre-launch-checkpoint.txt || -L deploy/pre-launch-checkpoint.txt ]]; then
  [[ -f deploy/pre-launch-checkpoint.txt && ! -L deploy/pre-launch-checkpoint.txt && "$(cat deploy/pre-launch-checkpoint.txt)" == v5-pre-launch-03 ]] || { echo 'Invalid named checkpoint marker'; exit 8; }
  checkpoint_root="$state/checkpoints"
  if [[ ! -e "$checkpoint_root" && ! -L "$checkpoint_root" ]]; then mkdir -m 700 "$checkpoint_root"; fi
  [[ -d "$checkpoint_root" && ! -L "$checkpoint_root" && -O "$checkpoint_root" && "$(stat -c %a "$checkpoint_root")" == 700 ]] || { echo 'Private checkpoint directory needs review'; exit 8; }
  # Previous named restore points are verified only; never republished or overwritten.
  if [[ -e "$checkpoint_root/v5-pre-launch-02" || -L "$checkpoint_root/v5-pre-launch-02" ]]; then
    python3 deploy/pre-launch-checkpoint.py verify "$checkpoint_root/v5-pre-launch-02"
    echo HANI_STAGE_PRELAUNCH_02_EXISTING_UNCHANGED
  fi
  checkpoint_final="$checkpoint_root/v5-pre-launch-03"
  if [[ -e "$checkpoint_final" || -L "$checkpoint_final" ]]; then
    python3 deploy/pre-launch-checkpoint.py verify "$checkpoint_final" "$1" || { echo "Named checkpoint belongs to a different release; no replacement or publication performed"; exit 8; }
    echo HANI_STAGE_PRELAUNCH_03_EXISTING_UNCHANGED
  else
    checkpoint_pending="$work/v5-pre-launch-03"
    mkdir -m 700 "$checkpoint_pending" "$checkpoint_pending/private-db"
    git archive --format=tar --prefix=school-records/ "$1" | gzip -n > "$checkpoint_pending/source.tar.gz"
    checkpoint_files="$(python3 deploy/pre-launch-checkpoint.py source "$checkpoint_pending/source.tar.gz" "$1")"
    [[ "$checkpoint_files" =~ ^[1-9][0-9]*$ ]] || exit 8
    (cd "$checkpoint_pending"; sha256sum source.tar.gz > source.tar.gz.sha256; sha256sum -c source.tar.gz.sha256 >/dev/null)
    checkpoint_snapshot_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    podman exec "$db" pg_dump -U postgres -Fc --no-owner --no-acl hani_acceptance > "$checkpoint_pending/private-db/post-migration.dump"
    test -s "$checkpoint_pending/private-db/post-migration.dump"
    (cd "$checkpoint_pending/private-db"; sha256sum post-migration.dump > post-migration.dump.sha256; sha256sum -c post-migration.dump.sha256 >/dev/null)
    podman exec "$db" createdb -U postgres "$verify"
    verify_created=true
    podman exec -i "$db" pg_restore -U postgres --exit-on-error --no-owner --no-acl -d "$verify" < "$checkpoint_pending/private-db/post-migration.dump"
    podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$verify" -Atc "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/checkpoint-restored.tables"
    cmp "$work/hani_acceptance.tables" "$work/checkpoint-restored.tables"
    digest_tables "$verify" checkpoint-restored "${tables[@]}"
    for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/checkpoint-restored.$table"; done
    podman exec "$db" dropdb -U postgres "$verify"
    verify_created=false
    echo HANI_STAGE_PRELAUNCH_03_SOURCE_AND_PRIVATE_RESTORE_VERIFIED
  fi
fi
if [[ "$clean_reset_now" == true ]]; then
  [[ "$owner_prepared" == true && "$academic_terms_prepared" == true ]] || exit 8
  expected_clean_tables=42; [[ "$manager_identity_prepared" != true ]] || expected_clean_tables=43; [[ "$director_portfolio_prepared" != true ]] || expected_clean_tables=44; [[ "$official_identity_prepared" != true ]] || expected_clean_tables=49; if [[ "$school_authority_prepared" == true ]]; then expected_clean_tables=50; test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_school_authority_grants")" = 0 || { echo "Refuse clean reset with any grant history"; exit 8; }; fi
  if [[ "$authority_review_prepared" == true ]]; then expected_clean_tables=51; test "$(account_query hani_acceptance "SELECT count(*) FROM public.hani_authority_reviews")" = 0 || { echo "Refuse clean reset with authority review history"; exit 8; }; fi
  [[ "${#tables[@]}" == "$expected_clean_tables" ]] || exit 8
  clean_reset_prepare "$db" "$state" "$work" "$backup" "$1"
  clean_reset_prepared=true
  clean_reset_swap "$db" "$state" "$1"
  if [[ "$official_identity_prepared" == true ]]; then official_identity_ready hani_acceptance || exit 8; fi
  if [[ "$school_authority_prepared" == true ]]; then school_authority_ready hani_acceptance || exit 8; fi
  if [[ "$authority_review_prepared" == true ]]; then authority_review_ready hani_acceptance || exit 8; fi
  if [[ "$coverage_prepared" == true ]]; then coverage_ready hani_acceptance || exit 8; fi
  echo HANI_CLEAN_DATABASE_SWITCHED
fi
podman rename "$app" "$rollback"
renamed=true
stop_maintenance
new_attempted=true
published_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
podman run -d --init --name "$app" --restart=unless-stopped --pod "$pod" \
  --env-file "$state/app.env" "${clean_env[@]}" "${reconciliation_env[@]}" "${native_env[@]}" "${account_env[@]}" "${binding_env[@]}" "${device_env[@]}" "${period_env[@]}" "${replay_env[@]}" "${school_features_env[@]}" "${academic_terms_env[@]}" "${manager_identity_env[@]}" "${director_portfolio_env[@]}" "${official_identity_env[@]}" "${school_authority_env[@]}" "${authority_review_env[@]}" "${authority_operational_env[@]}" "${full_feature_env[@]}" -e "HANI_PILOT_RELEASE_SHA=$1" -e "HANI_PILOT_DEPLOYED_AT=$published_at" -e "HANI_PILOT_RELEASE_NUMBER=$release_number" --secret "$key,type=mount,target=/app/.hani-tls/key.pem,uid=1000,gid=1000,mode=0400" \
  -v "$state/tls.crt:/app/.hani-tls/cert.pem:ro" --read-only --tmpfs /tmp:rw,size=64m \
  --cap-drop=ALL --security-opt=no-new-privileges "$newimage" >/dev/null
for i in $(seq 1 60); do
  if probe readyz; then break; fi
  sleep 2
done
if [[ "$clean_mode" == true ]]; then
  for endpoint in healthz readyz clean-v5/landing.html clean-v5/index.html?role=manager clean-v5/index.html?role=teacher clean-v5/index.html?role=parent clean-v5/index.html?role=supervisor clean-v5/release.json; do probe "$endpoint"; done
  curl -fsS --max-time 8 --cacert "$state/tls.crt" https://127.0.0.1:18443/clean-v5/release.json | python3 -c 'import json,sys; x=json.load(sys.stdin); assert x["sha"]==sys.argv[1] and str(x["number"])==sys.argv[2] and x["generation"]==sys.argv[3]' "$1" "$release_number" "$clean_generation"
  curl -fsS --max-time 8 --cacert "$state/tls.crt" https://127.0.0.1:18443/clean-v5/landing.html | grep -Fq '/clean-v5/index.html?role=manager'
  for endpoint in hani-portal.html hani-staff-ledger.html hani-sequential-ui.html hani-attendance-ui.html hani-teacher-followup.html hani-parent-day.html api/signing/v5/index.html api/signing/v5-original/index.html api/signing/v5-original/ready4998.js; do
    test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/$endpoint")" = 410
  done
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' https://127.0.0.1:18443/api/signing/login)" = 409
  echo HANI_CLEAN_ONLY_ENTRY_AND_RETIRED_SURFACES_OK
  if [[ -f server-development/school-grade-authority.cjs && "$owner_prepared" == true ]]; then
    podman logs "$app" 2>&1 | grep -E '^(Hani grade-only normalization|HANI_CONFIRMED_ABSENCE_REPAIR) ' > "$work/source-repair-aggregate.log"
    python3 - "$work/source-repair-aggregate.log" <<'PY'
import json,sys
lines=open(sys.argv[1]).read().splitlines()
grade=[json.loads(s.removeprefix('Hani grade-only normalization ')) for s in lines if s.startswith('Hani grade-only normalization ')]
absence=[json.loads(s.removeprefix('HANI_CONFIRMED_ABSENCE_REPAIR ')) for s in lines if s.startswith('HANI_CONFIRMED_ABSENCE_REPAIR ')]
assert grade and absence
assert grade[-1]['after']['mismatches']==0 and grade[-1]['after']['ambiguousGrades']==0
assert absence[-1]['remaining']==0
print('HANI_GRADE_SOURCE_REPAIR_AGGREGATE',json.dumps(grade[-1],separators=(',',':')))
print('HANI_ABSENCE_SOURCE_REPAIR_AGGREGATE',json.dumps(absence[-1],separators=(',',':')))
PY
  fi
else
  for endpoint in healthz readyz hani-portal.html hani-attendance-ui.html hani-sequential-ui.html; do probe "$endpoint"; done
fi
test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' https://127.0.0.1:18443/api/signing/me)" = 401
if (( ${#reconciliation_env[@]} )); then
  if [[ "$clean_mode" != true ]]; then
    probe staff-reconciliation.html
    probe hani-reconciliation-runtime.json
    curl -fsS --max-time 4 --cacert "$state/tls.crt" https://127.0.0.1:18443/hani-portal.html -o "$work/published-portal.html"
    grep -Fq "data-release=\"$1\"" "$work/published-portal.html"
    grep -Fq "datetime=\"$published_at\"" "$work/published-portal.html"
    grep -Fq "data-release-number=\"$release_number\"" "$work/published-portal.html"
    grep -Fq "<bdi>V5.$release_number</bdi>" "$work/published-portal.html"
    echo HANI_PILOT_RELEASE_VISIBLE_OK
  fi
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' 'https://127.0.0.1:18443/api/signing/staff-reconciliation/summary?from=2026-12-13&to=2026-12-13')" = 401
fi
if [[ "$owner_prepared" == true ]]; then
  owner_endpoints=(api/signing/project-owner/access api/signing/project-owner/dashboard)
  if [[ "$clean_mode" != true ]]; then owner_endpoints+=(api/signing/owner-project.html api/signing/owner-project.js); fi
  for endpoint in "${owner_endpoints[@]}"; do
    test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/$endpoint")" = 401
  done
  echo HANI_OWNER_ANONYMOUS_DENIED
fi
if [[ "$native_prepared" == true ]]; then
  test "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT has_table_privilege('hani','hani_legacy_stage','SELECT') AND has_table_privilege('hani','hani_legacy_stage','INSERT') AND has_table_privilege('hani','hani_legacy_stage','UPDATE') AND has_table_privilege('hani','hani_legacy_stage_history','SELECT') AND has_table_privilege('hani','hani_legacy_stage_history','INSERT')")" = t
  native_endpoints=(api/signing/legacy-stage api/signing/project-owner/summary)
  if [[ "$clean_mode" != true ]]; then native_endpoints+=(api/signing/v5/index.html api/signing/v5/durable492.js); fi
  for endpoint in "${native_endpoints[@]}"; do
    test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/$endpoint")" = 401
  done
  echo HANI_NATIVE_V5_ANONYMOUS_DENIED
fi
if [[ "$account_prepared" == true ]]; then
  account_schema_ready hani_acceptance || exit 8
  if [[ "$clean_mode" != true ]]; then probe hani-account-recovery.html; probe hani-account-recovery.js; fi
  echo HANI_ACCOUNT_HOSTED_READY
fi
if [[ "$period_prepared" == true ]]; then
  period_ready hani_acceptance || exit 8
  if [[ "$clean_mode" != true ]]; then probe hani-student-communications.html; fi
  for endpoint in api/signing/attendance/period-workflow; do
    test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/$endpoint")" = 401
  done
  echo HANI_STUDENT_PERIOD_HOSTED_READY
fi
if [[ "$replay_prepared" == true ]]; then
  replay_ready hani_acceptance || exit 8
  if [[ "$clean_mode" != true ]]; then probe hani-offline.html; probe hani-offline-queue.js; fi
  echo HANI_STUDENT_REPLAY_HOSTED_READY
fi
if [[ "$school_features_prepared" == true ]]; then
  school_features_ready hani_acceptance || exit 8
  school_endpoints=('api/signing/teacher-portfolio?year=1448-1449' 'api/signing/school-notices')
  if [[ "$clean_mode" != true ]]; then
    probe hani-teacher-portfolio.html
    probe hani-school-notices.html
    probe hani-school-notices-runtime.json
    school_endpoints+=('api/signing/v5/v5-central-letter.js')
  fi
  for endpoint in "${school_endpoints[@]}"; do
    test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/$endpoint")" = 401
  done
  echo HANI_SCHOOL_FEATURES_HOSTED_READY
fi
if [[ "$supervisor_review_prepared" == true ]]; then
  supervisor_review_ready hani_acceptance || exit 8
  if [[ "$clean_mode" != true ]]; then probe hani-sequential-ui.html; fi
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/records/synthetic-probe/supervisor-reviews")" = 401
  echo HANI_SUPERVISOR_REVIEW_HOSTED_READY
fi
if [[ "$notification_receipts_prepared" == true ]]; then
  notification_receipts_ready hani_acceptance || exit 8
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/notification-timeline")" = 401
  echo HANI_NOTIFICATION_RECEIPTS_HOSTED_READY
fi
if [[ "$student_day_archive_prepared" == true ]]; then
  student_day_archive_ready hani_acceptance || exit 8
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/attendance/day-archive?date=2026-12-24")" = 401
  echo HANI_STUDENT_DAY_ARCHIVE_HOSTED_READY
fi
if [[ "$academic_terms_prepared" == true ]]; then
  academic_terms_ready hani_acceptance || exit 8
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/academic-terms")" = 401
  echo HANI_ACADEMIC_TERMS_HOSTED_READY
fi
if [[ "$manager_identity_prepared" == true ]]; then
  manager_identity_ready hani_acceptance || exit 8
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/manager-identity")" = 401
  echo HANI_MANAGER_IDENTITY_HOSTED_READY
fi
if [[ "$director_portfolio_prepared" == true ]]; then
  director_portfolio_ready hani_acceptance || exit 8
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/director-portfolio")" = 401
  echo HANI_DIRECTOR_PORTFOLIO_HOSTED_READY
fi
if [[ "$official_identity_prepared" == true ]]; then
  official_identity_ready hani_acceptance || exit 8
  for endpoint in teacher-official-identity student-official-identity; do
    test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/$endpoint")" = 401
  done
  echo HANI_OFFICIAL_IDENTITY_HOSTED_READY
fi
if [[ "$school_authority_prepared" == true ]]; then
  school_authority_ready hani_acceptance || exit 8
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/authority-grants")" = 401
  echo HANI_SCHOOL_AUTHORITY_HOSTED_SCHEMA_READY
fi
if [[ "$authority_review_prepared" == true ]]; then
  authority_review_ready hani_acceptance || exit 8
  test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/authority-review")" = 401
  echo HANI_AUTHORITY_REVIEW_HOSTED_SCHEMA_READY
fi
if [[ "$coverage_prepared" == true ]]; then
  coverage_ready hani_acceptance || exit 8
  echo HANI_SCHOOL_AUTHORITY_COVERAGE_HOSTED_SCHEMA_READY
fi
if (( ${#authority_operational_env[@]} )); then
  podman logs "$app" 2>&1 | grep -Fx 'HANI_SCHOOL_AUTHORITY_VERIFIED_MODULES=letters,meetings,paper-attendance,student-attendance,teacher-absence,weekly-editorial' >/dev/null
  for endpoint in 'teacher-absence/archive' 'student-attendance/list' 'paper-attendance/index' 'meetings/catalog' 'letters/catalog' 'weekly-editorial/catalog'; do
    test "$(curl -sS --max-time 4 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/api/signing/authority-workspace/$endpoint")" = 401
  done
  echo HANI_SCHOOL_AUTHORITY_SIX_MODULE_HOSTED_READY
fi
if [[ "$full_feature_lane" == true ]]; then
  full_feature_tables hani_acceptance 58 || exit 8
  full_feature_ready hani_acceptance || exit 8
  full_feature_empty hani_acceptance || exit 8
  for new_flag in HANI_SECOND_TERM_RECORDS HANI_SCHOOL_CALENDAR HANI_ADMINISTRATION_REQUESTS HANI_PORTFOLIO_EVIDENCE_SELECTION; do
    [[ "$(podman inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$app" | sed -n "s/^${new_flag}=//p")" == "" ]] || exit 8
  done
  echo HANI_FULL_FEATURE_PREPARED_AUTHORING_DISABLED
fi
printf '%s\n' "$1" > "$state/release.sha.new"
# Publish only once the exact new application has passed all hosted probes.
if [[ -n "$checkpoint_pending" ]]; then
  checkpoint_tree="$(git rev-parse "$1^{tree}")"
  checkpoint_source_sha="$(cut -d' ' -f1 "$checkpoint_pending/source.tar.gz.sha256")"
  checkpoint_db_sha="$(cut -d' ' -f1 "$checkpoint_pending/private-db/post-migration.dump.sha256")"
  checkpoint_pre_sha="$(cut -d' ' -f1 "$backup.sha256")"
  python3 - "$checkpoint_pending/manifest.json" "$1" "$checkpoint_tree" "$release_number" "$published_at" "$checkpoint_snapshot_at" "$checkpoint_files" "$checkpoint_source_sha" "$checkpoint_db_sha" "${#tables[@]}" "$old" "$(basename "$backup")" "$checkpoint_pre_sha" <<'PY'
import json
import sys
path, commit, tree, version, published, snapshot, count, source_sha, database_sha, table_count, old, old_file, old_sha = sys.argv[1:]
with open(path, 'x', encoding='utf-8') as out:
    json.dump({
        "checkpoint": "v5-pre-launch-03",
        "release_commit": commit,
        "source_tree": tree,
        "release_number": "V5." + version,
        "published_at_utc": published,
        "files": int(count),
        "source_sha256": source_sha,
        "source_scope": "exact-public-Git-tracked-source-only",
        "database_scope": "private-post-migration-before-publication",
        "database_snapshot_at_utc": snapshot,
        "database_tables": int(table_count),
        "database_sha256": database_sha,
        "database_restore_verified": True,
        "pre_update_backup": {"release_commit": old, "protected_filename": old_file, "sha256": old_sha, "restore_verified": True},
        "includes_runtime_state_files": False,
    }, out, indent=2)
    out.write("\n")
PY
  python3 deploy/pre-launch-checkpoint.py publish "$checkpoint_pending" "$checkpoint_final"
  echo "HANI_STAGE_PRELAUNCH_03_NAMED_CHECKPOINT_READY $1"
fi
mv -T "$state/release.sha.new" "$state/release.sha"
committed=true
if [[ "$clean_reset_now" == true ]]; then
  clean_reset_commit "$db" "$state" "$1"
  echo HANI_CLEAN_DATABASE_ZERO_STATE_VERIFIED
fi
podman rm "$rollback" >/dev/null || echo 'Previous stopped container retained for review'
if [[ "$clean_mode" == true ]]; then
  # Retire exact, stopped, superseded app containers; never touch unrelated
  # workloads or the database container. Protected backup/checkpoint files stay.
  while read -r container_name; do
    [[ "$container_name" =~ ^hani-mrfqy-stage-previous-[0-9TZ-]+$ ]] || continue
    image_name="$(podman inspect --format '{{.ImageName}}' "$container_name")"
    [[ "$image_name" =~ ^localhost/hani-mrfqy-stage:[0-9a-f]{40}$ && "$image_name" != "$newimage" && "$(podman inspect --format '{{.State.Running}}' "$container_name")" == false ]] || continue
    podman rm "$container_name" >/dev/null || echo HANI_CLEAN_OLD_STOPPED_CONTAINER_RETAINED
  done < <(podman ps -a --format '{{.Names}}')
  # Unreferenced images from this exact app only. Do not prune unrelated images
  # or private backup/checkpoint files. No forced deletion of used images.
  while read -r repository tag; do
    [[ "$repository" == localhost/hani-mrfqy-stage && "$tag" =~ ^[0-9a-f]{40}$ && "$tag" != "$1" ]] || continue
    podman image rm "$repository:$tag" >/dev/null 2>&1 || echo HANI_STAGE_OLD_IMAGE_IN_USE_NOT_REMOVED
  done < <(podman image ls --format '{{.Repository}} {{.Tag}}')
  old_tags="$(podman image ls --format '{{.Repository}} {{.Tag}}' | awk -v current="$1" '$1=="localhost/hani-mrfqy-stage" && $2 ~ /^[0-9a-f]+$/ && length($2)==40 && $2!=current {n++} END{print n+0}')"
  [[ "$old_tags" =~ ^[0-9]+$ ]] || exit 8
  echo HANI_CLEAN_RETIRED_IMAGE_TAGS_REMAINING="$old_tags"
  echo HANI_CLEAN_OLD_RUNTIME_IMAGES_REVIEWED
fi
# The explicit private-layout recovery is deliberately after release commit.
# A protected marker prevents repeated attempts by subsequent releases; even a
# failed or interrupted attempt requires deliberate operator review.
if [[ "$clean_mode" == true && ( -e deploy/clean-timetable-restore.txt || -L deploy/clean-timetable-restore.txt ) ]]; then
  restore_valid=false
  if [[ -f deploy/clean-timetable-restore.txt && ! -L deploy/clean-timetable-restore.txt ]]; then
    mapfile -t restore_lines < deploy/clean-timetable-restore.txt
    if [[ ${#restore_lines[@]} == 1 && "${restore_lines[0]}" =~ ^restore-layout-only[[:space:]]([a-f0-9]{64})$ && "${restore_lines[0]}" == "restore-layout-only ${BASH_REMATCH[1]}" ]]; then
      restore_sha="${BASH_REMATCH[1]}"
      restore_valid=true
    fi
  fi
  if [[ "$restore_valid" != true ]]; then
    echo HANI_TIMETABLE_RESTORE_REFUSED_INVALID_RELEASE_MARKER
  else
    restore_attempt="$state/clean-timetable-restore-attempted"
    if [[ -e "$restore_attempt" || -L "$restore_attempt" ]]; then
      if [[ -f "$restore_attempt" ]] && clean_reset_private "$restore_attempt"; then
        mapfile -t restore_receipt < "$restore_attempt"
        if [[ ${#restore_receipt[@]} == 4 && "${restore_receipt[0]}" == HANI_TIMETABLE_RESTORE_V1 && "${restore_receipt[1]}" == "$clean_generation" && "${restore_receipt[2]}" == "$restore_sha" && "${restore_receipt[3]}" =~ ^(ATTEMPTED|RESTORED_LAYOUT_ONLY|SKIPPED_EXISTING|SKIPPED_CHANGED_OR_EXISTING|REFUSED)$ ]]; then
          echo HANI_TIMETABLE_RESTORE_ALREADY_ATTEMPTED
        else
          echo HANI_TIMETABLE_RESTORE_REFUSED_ATTEMPT_MARKER
        fi
      else
        echo HANI_TIMETABLE_RESTORE_REFUSED_ATTEMPT_MARKER
      fi
    elif (set -C; printf '%s\n' HANI_TIMETABLE_RESTORE_V1 "$clean_generation" "$restore_sha" ATTEMPTED > "$restore_attempt"); then
      restore_result=REFUSED
      restore_output=""
      if restore_output="$(HANI_CLEAN_TIMETABLE_RESTORE_CONFIRM=RESTORE_LAYOUT_ONLY bash deploy/clean-timetable-restore.sh "$restore_sha" 2>&1)"; then
        case "$restore_output" in
          HANI_TIMETABLE_RESTORED_LAYOUT_ONLY) restore_result=RESTORED_LAYOUT_ONLY ;;
          HANI_TIMETABLE_SKIPPED_EXISTING) restore_result=SKIPPED_EXISTING ;;
          HANI_TIMETABLE_SKIPPED_CHANGED_OR_EXISTING) restore_result=SKIPPED_CHANGED_OR_EXISTING ;;
        esac
      fi
      # Only whitelisted status text is emitted: never an arbitrary exception,
      # SQL payload, dump content or credentials.
      case "$restore_result" in
        RESTORED_LAYOUT_ONLY|SKIPPED_EXISTING|SKIPPED_CHANGED_OR_EXISTING) echo "HANI_TIMETABLE_$restore_result" ;;
        REFUSED)
          case "$restore_output" in
            HANI_TIMETABLE_RESTORE_REFUSED_SOURCE_MISMATCH|HANI_TIMETABLE_RESTORE_REFUSED_SOURCE_MISSING|HANI_TIMETABLE_RESTORE_REFUSED_CHECKSUM|HANI_TIMETABLE_RESTORE_REFUSED_EXTRACTION|HANI_TIMETABLE_RESTORE_REFUSED_NO_VERIFIED_RESET) echo "$restore_output" ;;
            *) echo HANI_TIMETABLE_RESTORE_REFUSED_REVIEW_REQUIRED ;;
          esac ;;
      esac
      if restore_tmp="$(mktemp "$state/.timetable-attempt.XXXXXX")" && printf '%s\n' HANI_TIMETABLE_RESTORE_V1 "$clean_generation" "$restore_sha" "$restore_result" > "$restore_tmp" && mv -T "$restore_tmp" "$restore_attempt"; then
        :
      else
        echo HANI_TIMETABLE_RESTORE_REFUSED_ATTEMPT_MARKER
      fi
    else
      echo HANI_TIMETABLE_RESTORE_REFUSED_ATTEMPT_MARKER
    fi
  fi
fi
echo "HANI_STAGE_RELEASE_NUMBER=V5.$release_number"
echo HANI_STAGE_UPDATE_OK

