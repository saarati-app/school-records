#!/usr/bin/env bash
# Exact one-shot synthetic-only activation on the already published prepared image.
# No schema writes, data migration, restores, grants, or new source/image deployment.
set -euo pipefail
umask 077
[[ $# == 2 && "$1" == 3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62 && ( "$2" == --check || "$2" == --activate ) ]] || exit 2
[[ "${HANI_STAGING_CONFIRM:-}" == INITIALIZE_SYNTHETIC_MRFQY_ONLY && -z "${HANI_FULL_FEATURE_MIGRATION_CONFIRM:-}" ]] || exit 2
if [[ "$2" == --activate ]]; then [[ "${HANI_FULL_FEATURE_ACTIVATION_CONFIRM:-}" == ACTIVATE_EXACT_PREPARED_SYNTHETIC_FULL_FEATURES_V1 ]] || exit 2; fi
readonly mode="$2"
[[ "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
[[ "$(git rev-parse HEAD^)" == "$1" && -z "$(git status --porcelain)" ]] || exit 2
readonly release="$1" state="$HOME/.hani-mrfqy-staging" app=hani-mrfqy-stage-app db=hani-mrfqy-stage-db pod=hani-mrfqy-stage-pod key=hani-mrfqy-stage-tls-key maintenance=hani-mrfqy-stage-maintenance
readonly image="localhost/hani-mrfqy-stage:$release"
[[ -d "$state" && "$(cat "$state/release.sha")" == "$release" && ! -e "$state/school-full-feature-activated.json" && ! -L "$state/school-full-feature-activated.json" ]] || exit 8
[[ "$(podman inspect --format '{{.ImageName}}:{{.State.Status}}' "$app")" == "$image:running" ]] || exit 8
podman pod exists "$pod"; podman secret inspect "$key" >/dev/null
! podman container exists "$maintenance" || exit 8
exec 9>"$state/full-feature-activation.lock"; flock -n 9 || { echo HANI_ACTIVATION_LOCK_HELD; exit 8; }
# Keep the exclusive lock with the operator process, never with the persistent
# Podman/conmon child created by run or start during success or rollback.
podman(){ command podman "$@" 9>&-; }
work=$(mktemp -d "$state/activate.XXXXXX")
rollback="hani-mrfqy-stage-preactivation-$(date -u +%Y%m%dT%H%M%SZ)-$$"
stopped=false renamed=false attempted=false committed=false
probe(){ curl -fsS --max-time 4 --cacert "$state/tls.crt" "https://127.0.0.1:18443/$1" >/dev/null; }
waitready(){ for i in $(seq 1 30); do if probe readyz; then return 0; fi; sleep 2; done; return 8; }
tables(){ podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/tables"; python3 deploy/mrfqy-full-feature-plan.py phase "$work/tables" 58; }
empty(){ [[ "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT NOT EXISTS(SELECT 1 FROM hani_school_calendar_events) AND NOT EXISTS(SELECT 1 FROM hani_school_calendar_files) AND NOT EXISTS(SELECT 1 FROM hani_school_calendar_audit) AND NOT EXISTS(SELECT 1 FROM hani_school_calendar_deferrals) AND NOT EXISTS(SELECT 1 FROM hani_administration_request_files) AND NOT EXISTS(SELECT 1 FROM hani_portfolio_evidence_choices) AND NOT EXISTS(SELECT 1 FROM hani_portfolio_evidence_choice_audit)")" == t ]]; }
recover(){
 rc=$?; trap - EXIT
 if [[ "$committed" != true && "$stopped" == true ]]; then
   if [[ "$attempted" == true ]]; then podman stop --time 20 "$app" >/dev/null 2>&1 || true; fi
   if ! tables || ! empty; then echo HANI_ACTIVATION_PRIVATE_RECOVERY_REQUIRED; exit 7; fi
   if [[ "$attempted" == true ]] && podman container exists "$app"; then podman rm -f "$app" >/dev/null || exit 7; fi
   if [[ "$renamed" == true ]]; then podman rename "$rollback" "$app" || exit 7; fi
   podman start "$app" >/dev/null && waitready || { echo HANI_ACTIVATION_ROLLBACK_FAILED; exit 7; }
   echo HANI_ACTIVATION_ROLLBACK_READY
 fi
 rm -rf -- "$work"
 exit "$rc"
}
trap recover EXIT
probe readyz; tables; empty
# Confirm both reviewed term scopes and all account schools are in the exact synthetic tenant.
[[ "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT NOT EXISTS(SELECT 1 FROM hani_sign_accounts WHERE school IS DISTINCT FROM 'hani-acceptance-synthetic') AND (SELECT count(*) FROM hani_academic_terms WHERE school='hani-acceptance-synthetic' AND reviewed_at IS NOT NULL AND academic_year='1448' AND semester IN (1,2))=2")" == t ]] || exit 8
# Exact published container configuration, never output or transfer credentials.
podman inspect --format '{{json .Config.Env}}' "$app" > "$work/env.json"
python3 deploy/mrfqy-full-feature-activation-plan.py "$state/school-full-feature-migration.json" "$work/env.json" "$work/env-active"
# Verify all 58 schema tables and exact restricted grants before stopping.
podman run --rm --pod "$pod" --env-file "$state/app.env" -e HANI_FULL_FEATURE_MIGRATION_CONFIRM=MIGRATE_REVIEWED_SYNTHETIC_FULL_FEATURES_V1 --read-only --cap-drop=ALL --security-opt=no-new-privileges --entrypoint node "$image" /app/server-development/full-feature-hosted-readiness.cjs hani_acceptance | grep -Fxq HANI_FULL_FEATURE_PRIVATE_RUNTIME_READY
if [[ "$mode" == --check ]]; then echo HANI_SYNTHETIC_ACTIVATION_PREFLIGHT_READY_NO_WRITE; exit 0; fi
# Confirm existing prepared role/catalog state before changing only application mode.
stopped=true; podman stop --time 20 "$app" >/dev/null
tables; empty
# Verify legacy audits in a private non-serving process using reviewed runtime credentials.
# The application's verifyOnly method rolls back its transaction; no legacy repair is performed here.
podman run --rm --pod "$pod" --env-file "$work/env-active" --read-only --cap-drop=ALL --security-opt=no-new-privileges --entrypoint node "$image" -e '
const {Pool}=require("pg"),{databaseOptions}=require("/app/server-development/database-options.cjs");
const pool=new Pool(databaseOptions(process.env));
(async()=>{try{const a=await require("/app/server-development/staff-absence-withdrawal.cjs").repairOwnerBeforeServe(pool,process.env,{verifyOnly:true});const g=await require("/app/server-development/school-grade-authority.cjs").audit(pool,process.env.HANI_GRADE_ONLY_SCHOOL);if(!a.authorized||!a.verifiedOnly||a.before||a.remaining||g.mismatches||g.ambiguousGrades)throw Error("audit refused");console.log("HANI_ACTIVATION_LEGACY_AUDIT_OK")}finally{await pool.end()}})().catch(()=>{console.error("Reviewed legacy audit refused");process.exitCode=8})' | grep -Fxq HANI_ACTIVATION_LEGACY_AUDIT_OK
podman rename "$app" "$rollback"; renamed=true
attempted=true
# Same exact current published image/port/pod/secret, all prior env fields unchanged except the five reviewed transition keys.
podman run -d --init --name "$app" --restart=unless-stopped --pod "$pod" --env-file "$work/env-active" --secret "$key,type=mount,target=/app/.hani-tls/key.pem,uid=1000,gid=1000,mode=0400" -v "$state/tls.crt:/app/.hani-tls/cert.pem:ro" --read-only --tmpfs /tmp:rw,size=64m --cap-drop=ALL --security-opt=no-new-privileges "$image" >/dev/null
waitready
for endpoint in healthz readyz clean-v5/landing.html clean-v5/index.html?role=manager clean-v5/index.html?role=teacher clean-v5/index.html?role=parent clean-v5/index.html?role=supervisor; do probe "$endpoint"; done
curl -fsS --max-time 5 --cacert "$state/tls.crt" https://127.0.0.1:18443/clean-v5/release.json | python3 -c 'import json,sys; assert json.load(sys.stdin)["sha"]==sys.argv[1]' "$release"
echo HANI_SYNTHETIC_ACTIVATION_RELEASE_MATCH
tables
# Independently compare actual active feature state without exporting any other values.
podman inspect --format '{{json .Config.Env}}' "$app" | python3 deploy/mrfqy-full-feature-activation-plan.py --verify-started "$work/env-active"
python3 - "$state/school-full-feature-activated.json" "$release" <<'PY'
import json,os,sys,datetime
fd=os.open(sys.argv[1],os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
with os.fdopen(fd,"w") as f: json.dump({"format":"HANI_FULL_FEATURE_ACTIVATED_SYNTHETIC_V1","release":sys.argv[2],"authoring_enabled":True,"scope":"hani-acceptance-synthetic","activated_at_utc":datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},f);f.write("\n")
PY
committed=true
echo HANI_SYNTHETIC_FULL_FEATURES_ACTIVE
