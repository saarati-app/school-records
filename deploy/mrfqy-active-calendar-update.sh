#!/usr/bin/env bash
# Exact active V5.66 synthetic calendar + annual preview follow-up. App image/container only.
# No DB migration, grant, restore, delete, DB restart or reset.
set -euo pipefail
umask 077
readonly old=3f0dada7ee30b7f20ea7d4fea860bf3f4dc2fe62 new=dec688ead597acf499e8c9b58697d7fe7db8c2ba tree=b668ebfaf892f15fa327351308c6d5d3c9586a5c intermediate=20094588c0e880be11aff52214c415bf68a947f5 intermediate_tree=cc32358577c9d0ffe2fa838c4018fe36544494df
[[ $# == 2 && "$1" == "$new" && ( "$2" == --check || "$2" == --update ) ]] || exit 2
[[ "${HANI_STAGING_CONFIRM:-}" == INITIALIZE_SYNTHETIC_MRFQY_ONLY && -z "${HANI_FULL_FEATURE_MIGRATION_CONFIRM:-}" && -z "${HANI_FULL_FEATURE_ACTIVATION_CONFIRM:-}" ]] || exit 2
readonly mode="$2"
if [[ "$mode" == --update ]]; then [[ "${HANI_ACTIVE_CALENDAR_UPDATE_CONFIRM:-}" == UPDATE_EXACT_ACTIVE_SYNTHETIC_V567_APP_ONLY_V2 ]] || exit 2; fi
readonly scripts="$(cd "$(dirname "$0")" && pwd -P)"
readonly plan="$scripts/mrfqy-active-calendar-update-plan.py"
[[ -f "$plan" && ! -L "$plan" && "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || exit 2
cd "$(git rev-parse --show-toplevel)"
readonly source="$(pwd -P)"
[[ "$(git rev-parse HEAD)" == "$new" && "$(git rev-parse HEAD^)" == "$intermediate" && "$(git rev-parse HEAD^^)" == "$old" && "$(git rev-parse 'HEAD^{tree}')" == "$tree" && "$(git rev-parse "$intermediate^{tree}")" == "$intermediate_tree" && -z "$(git status --porcelain)" ]] || exit 2
readonly state="$HOME/.hani-mrfqy-staging" app=hani-mrfqy-stage-app db=hani-mrfqy-stage-db pod=hani-mrfqy-stage-pod key=hani-mrfqy-stage-tls-key maintenance=hani-mrfqy-stage-maintenance
readonly oldimage="localhost/hani-mrfqy-stage:$old" newimage="localhost/hani-mrfqy-stage:$new"
readonly migration="$state/school-full-feature-migration.json" activation="$state/school-full-feature-activated.json" receipt="$state/active-calendar-update-$new.json"
[[ -d "$state" && ! -L "$state" && -O "$state" && -f "$state/release.sha" && ! -L "$state/release.sha" && "$(cat "$state/release.sha")" == "$old" && -f "$state/tls.crt" && ! -L "$state/tls.crt" && ! -e "$receipt" && ! -L "$receipt" ]] || exit 8
[[ "$(podman inspect --format '{{.ImageName}}:{{.State.Status}}' "$app")" == "$oldimage:running" ]] || exit 8
podman pod exists "$pod"; podman volume exists hani-mrfqy-stage-db-data; podman secret inspect "$key" >/dev/null
! podman container exists "$maintenance" || exit 8
# Reuse existing activation lock; don't remove/replace the inode or inherit FD.
[[ -f "$state/full-feature-activation.lock" && ! -L "$state/full-feature-activation.lock" && -O "$state/full-feature-activation.lock" ]] || exit 8
exec 9<>"$state/full-feature-activation.lock"; flock -n 9 || { echo HANI_ACTIVE_UPDATE_LOCK_HELD; exit 8; }
podman(){ command podman "$@" 9>&-; }
work=$(mktemp -d "$state/calendar-update.XXXXXX")
rollback="hani-mrfqy-stage-prev-active-$(date -u +%Y%m%dT%H%M%SZ)-$$"
stopped=false renamed=false attempted=false committed=false baseline=false pointer_changed=false
readonly published_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
dbread(){ podman exec -e PGOPTIONS=-cdefault_transaction_read_only=on "$db" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -c "$1"; }
probe(){ curl -fsS --max-time 8 --cacert "$state/tls.crt" "https://127.0.0.1:18443/$1" >/dev/null; }
httpcode(){ curl -sS --max-time 8 --cacert "$state/tls.crt" -o /dev/null -w '%{http_code}' "https://127.0.0.1:18443/$1"; }
waitready(){ for i in $(seq 1 30); do if probe readyz; then return 0; fi; sleep 2; done; return 8; }
tables(){ dbread "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/tables"; python3 "$source/deploy/mrfqy-full-feature-plan.py" phase "$work/tables" 58; }
terms(){
  [[ "$(dbread "SELECT NOT EXISTS(SELECT 1 FROM hani_sign_accounts WHERE school IS DISTINCT FROM 'hani-acceptance-synthetic') AND NOT EXISTS(SELECT 1 FROM hani_academic_terms WHERE school IS DISTINCT FROM 'hani-acceptance-synthetic')")" == t ]] || return 8
  dbread "SELECT academic_year,semester,from_day::text,to_day::text,revision FROM hani_academic_terms WHERE school='hani-acceptance-synthetic' AND reviewed_at IS NOT NULL ORDER BY academic_year,semester" | python3 "$plan" terms || return 8
}
synthetic_scope(){
 local query='SELECT true' table col more=false
 while IFS='|' read -r table col; do
  [[ "$table" =~ ^hani_[a-z0-9_]+$ && ( "$col" == school || "$col" == school_id ) ]] && grep -Fxq "$table" "$work/tables" || return 8
  query+=" AND NOT EXISTS(SELECT 1 FROM public.$table WHERE $col IS DISTINCT FROM 'hani-acceptance-synthetic')"; more=true
 done < <(dbread "SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND column_name IN ('school','school_id') ORDER BY table_name,column_name")
 [[ "$more" == true && "$(dbread "$query")" == t ]] || return 8
}
receipts_unchanged(){ sha256sum -c "$work/existing-receipts.sha" >/dev/null; }
# Capture private HostConfig and exact three kernel status fields from the
# running container PID 1. Never interpret Podman inspect null as zero.
capture_security(){
 local label="$1"
 podman inspect --format '{{json .HostConfig}}' "$app" > "$work/host-$label-config.json"
 podman exec "$app" sh -c 'grep -E "^(CapEff|CapBnd|NoNewPrivs):" /proc/1/status' > "$work/host-$label-proc.txt"
}
compare_security(){
 local label="$1"
 python3 "$plan" host-config "$work/host-old-config.json" "$work/host-$label-config.json" "$work/host-old-proc.txt" "$work/host-$label-proc.txt"
}
release_probe(){ curl -fsS --max-time 8 --cacert "$state/tls.crt" https://127.0.0.1:18443/clean-v5/release.json | python3 "$plan" release "$1" "$2" "$generation"; }
runtime_ready(){ podman run --rm --pod "$pod" --env-file "$work/env-next" -e HANI_FULL_FEATURE_MIGRATION_CONFIRM=MIGRATE_REVIEWED_SYNTHETIC_FULL_FEATURES_V1 --read-only --cap-drop=ALL --security-opt=no-new-privileges --entrypoint node "$1" /app/server-development/full-feature-hosted-readiness.cjs hani_acceptance | grep -Fxq HANI_FULL_FEATURE_PRIVATE_RUNTIME_READY; }
# Read-only exact 58-table ordered row stream. All digests use the established
# stream-table-digests script; no row data or credentials leave this pipeline.
snapshot(){
 local label="$1"; tables || return 8; terms || return 8; synthetic_scope || return 8; receipts_unchanged || return 8
 mapfile -t table_names < "$work/tables"; [[ "${#table_names[@]}" == 58 ]] || return 8
 {
  printf '%s\n' 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;'
  for table in "${table_names[@]}"; do
   [[ "$table" =~ ^[a-z_][a-z0-9_]*$ ]] || return 8
   printf '\\echo HANI_TABLE_BEGIN %s\nSELECT row_to_json(t)::text FROM public.%s t ORDER BY row_to_json(t)::text;\n' "$table" "$table"
  done
  printf '%s\n' 'COMMIT;'
 } | podman exec -i -e PGOPTIONS=-cdefault_transaction_read_only=on "$db" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -f - | python3 "$source/deploy/stream-table-digests.py" "$work" "$label" "${table_names[@]}" || return 8
 # Include table/column/constraint/privilege definitions in a private schema
 # fingerprint, removing only PostgreSQL dump's random restrict nonce lines.
 podman exec -e PGOPTIONS=-cdefault_transaction_read_only=on "$db" pg_dump -U postgres --schema-only hani_acceptance | sed -E '/^\\(un)?restrict [[:alnum:]]+$/d' | sha256sum | cut -d' ' -f1 > "$work/$label.schema" || return 8
 sha256sum "$work/$label.schema" >/dev/null
}
same_data(){ local label="$1"; snapshot "$label" || return 8; cmp -s "$work/before.schema" "$work/$label.schema" || return 8; for table in "${table_names[@]}"; do cmp -s "$work/before.$table" "$work/$label.$table" || return 8; done; }
private_recovery(){ echo HANI_ACTIVE_UPDATE_PRIVATE_RECOVERY_REQUIRED; # leave the private workspace and previous active app intact
 exit 7; }
recover(){
 rc=$?; trap - EXIT
 if [[ "$committed" != true && "$stopped" == true ]]; then
  if [[ "$attempted" == true ]] && podman container exists "$app"; then podman stop --time 20 "$app" >/dev/null || private_recovery; fi
  # Unknown data change (including possible legitimate concurrent writes) is
  # retained; never roll database back or delete a record to force recovery.
  if [[ "$baseline" == true ]]; then same_data rollback-check || private_recovery; else tables && terms && synthetic_scope && receipts_unchanged || private_recovery; fi
  if [[ "$attempted" == true ]] && podman container exists "$app"; then
   [[ "$(podman inspect --format '{{.ImageName}}' "$app")" == "$newimage" ]] || private_recovery
   # Keep failed stopped candidate for diagnosis; never delete containers.
   podman rename "$app" "hani-mrfqy-stage-calendar-failed-$(date -u +%Y%m%dT%H%M%SZ)-$$" || private_recovery
  fi
  if [[ "$renamed" == true ]]; then podman rename "$rollback" "$app" || private_recovery; fi
  [[ "$(podman inspect --format '{{.ImageName}}' "$app")" == "$oldimage" ]] || private_recovery
  if [[ "$(podman inspect --format '{{.State.Status}}' "$app")" != running ]]; then podman start "$app" >/dev/null || private_recovery; fi
  waitready && release_probe "$old" 66 || private_recovery
  podman inspect --format '{{json .Config.Env}}' "$app" | python3 "$plan" verify-old-env "$work/env.json" || private_recovery
  capture_security rollback && compare_security rollback || private_recovery
  if [[ "$pointer_changed" == true ]]; then cp "$work/old-release" "$work/release-rollback" && mv -T "$work/release-rollback" "$state/release.sha" || private_recovery; fi
  [[ "$(cat "$state/release.sha")" == "$old" ]] && receipts_unchanged || private_recovery
  echo HANI_ACTIVE_UPDATE_OLD_APP_ROLLBACK_READY
 fi
 rm -rf -- "$work"
 exit "$rc"
}
trap recover EXIT
# Verify exact 14 Git path/blob/SHA256 identities, no hidden changes.
git diff --name-only "$old" "$new" > "$work/source-diff"
while IFS= read -r path; do before='-'; if git cat-file -e "$old:$path" 2>/dev/null; then before="$(git rev-parse "$old:$path")"; fi; printf '%s\t%s\t%s\n' "$path" "$before" "$(git rev-parse "$new:$path")"; done < <(python3 "$plan" source-paths) > "$work/source-blobs"
python3 "$plan" source "$source" "$work/source-diff" "$work/source-blobs"
sha256sum "$migration" "$activation" > "$work/existing-receipts.sha"
podman inspect --format '{{json .Config.Env}}' "$app" > "$work/env.json"
capture_security old
compare_security old
python3 "$plan" plan "$migration" "$activation" "$work/env.json" "$work/env-next" "$published_at"
generation="$(python3 "$plan" value "$work/env-next" HANI_CLEAN_GENERATION)"
readonly generation
probe readyz; release_probe "$old" 66; tables; terms; synthetic_scope; runtime_ready "$oldimage"; receipts_unchanged
cp "$state/release.sha" "$work/old-release"
# Exact previous container image ID and runtime files. Build one full fresh
# clean runtime from the exact candidate tree, never mount or copy patches into
# a running or previously built app container.
oldid="$(podman image inspect --format '{{.Id}}' "$oldimage")"; oldid="${oldid#sha256:}"
containerid="$(podman inspect --format '{{.Image}}' "$app")"; containerid="${containerid#sha256:}"
[[ "$oldid" =~ ^[a-f0-9]{64}$ && "$containerid" == "$oldid" ]] || exit 8
mapfile -t runtime_paths < <(python3 "$plan" runtime-paths)
[[ "${#runtime_paths[@]}" == 10 ]] || exit 8
image_paths=(); for path in "${runtime_paths[@]}"; do image_paths+=("/app/$path"); done
for path in "${runtime_paths[@]}"; do printf '%s  /app/%s\n' "$(git show "$old:$path" | sha256sum | cut -d' ' -f1)" "$path"; done > "$work/old-runtime.expected"
podman run --rm --network none --entrypoint sha256sum "$oldimage" "${image_paths[@]}" > "$work/old-runtime.actual"
cmp -s "$work/old-runtime.expected" "$work/old-runtime.actual"
if [[ "$mode" == --check ]]; then echo HANI_ACTIVE_UPDATE_PREFLIGHT_READ_ONLY; exit 0; fi
! podman image exists "$newimage" || { echo HANI_ACTIVE_UPDATE_CANDIDATE_IMAGE_ALREADY_EXISTS; exit 8; }
# git archive uses only exact committed source, including the clean Dockerfile;
# ignored local cache, private state or untracked files cannot enter the context.
mkdir "$work/build"
git archive --format=tar "$new" | tar -xf - -C "$work/build"
[[ -f "$work/build/Dockerfile.clean" && ! -L "$work/build/Dockerfile.clean" ]] || exit 8
for path in "${runtime_paths[@]}"; do cmp -s "$source/$path" "$work/build/$path" || exit 8; done
cat "$work/build/Dockerfile.clean" > "$work/Containerfile"
cat >> "$work/Containerfile" <<'DOCKERFILE'
USER root
RUN mkdir -p /app/.hani-tls && touch /app/.hani-tls/key.pem /app/.hani-tls/cert.pem && chmod 0400 /app/.hani-tls/key.pem
USER node
DOCKERFILE
# Established clean image recipe; don't refresh a base tag unexpectedly.
podman build --pull=never --file "$work/Containerfile" --tag "$newimage" "$work/build" >/dev/null
[[ "$(podman image inspect --format '{{.Id}}' "$oldimage")" == "$oldid" || "$(podman image inspect --format '{{.Id}}' "$oldimage")" == "sha256:$oldid" ]] || exit 8
podman image inspect --format '{{json .Config}}' "$oldimage" > "$work/image-old-config.json"
podman image inspect --format '{{json .Config}}' "$newimage" > "$work/image-new-config.json"
python3 - "$work/image-old-config.json" "$work/image-new-config.json" <<'PY'
import json,sys
assert json.load(open(sys.argv[1]))==json.load(open(sys.argv[2]))
PY
for pair in "old:$oldimage" "new:$newimage"; do label="${pair%%:*}"; image="${pair#*:}"; podman run --rm --network none --entrypoint sh "$image" -c 'cd /app/server-development && find . -type f -name "*.sql" -print | LC_ALL=C sort | xargs sha256sum' > "$work/$label.sql"; done
python3 "$plan" sql "$source" "$work/old.sql" "$work/new.sql"
podman run --rm --network none --entrypoint sha256sum "$newimage" "${image_paths[@]}" > "$work/new-runtime.actual"
python3 "$plan" runtime "$work/new-runtime.actual"
# Compare the complete fresh clean UI and server-source files to the exact
# committed build context. Only the unchanged clean Dockerfile's documented
# legacy retirement deletions are allowed; no overlay or duplicated UI files.
python3 - "$work/build" > "$work/runtime-exact.expected" <<'PYCODE'
import hashlib,pathlib,sys
root=pathlib.Path(sys.argv[1]);removed={"server-development/legacy-review.html","server-development/legacy-review.js","server-development/legacy-session-preview.js"}
for folder in ["clean-v5","server-development"]:
 for p in sorted((root/folder).rglob("*")):
  if not p.is_file():continue
  path=p.relative_to(root).as_posix()
  if path in removed or path.startswith("server-development/meeting-identity-history/"):continue
  assert not p.is_symlink()
  with p.open("rb") as f:h=hashlib.file_digest(f,"sha256").hexdigest()
  print(h+"  /app/"+path)
PYCODE
LC_ALL=C sort -k2 "$work/runtime-exact.expected" > "$work/runtime-exact.sorted"
podman run --rm --network none --entrypoint sh "$newimage" -c 'find /app/clean-v5 /app/server-development -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum' > "$work/runtime-exact.actual"
cmp -s "$work/runtime-exact.sorted" "$work/runtime-exact.actual"
runtime_ready "$newimage"
[[ "$(podman inspect --format '{{.ImageName}}:{{.State.Status}}' "$app")" == "$oldimage:running" ]] || exit 8
podman inspect --format '{{json .Config.Env}}' "$app" | python3 "$plan" verify-old-env "$work/env.json"
# Stop the previous ACTIVE app only, not the database or any other workload.
stopped=true; podman stop --time 20 "$app" >/dev/null
snapshot before; baseline=true
# Existing startup can repair legacy rows in normal mode, so require a no-write
# candidate audit first. Never switch back to preparation-only or disable flags.
podman run --rm --pod "$pod" --env-file "$work/env-next" --read-only --cap-drop=ALL --security-opt=no-new-privileges --entrypoint node "$newimage" -e '
const {Pool}=require("pg"),{databaseOptions}=require("/app/server-development/database-options.cjs");
const pool=new Pool(databaseOptions(process.env));
(async()=>{try{const a=await require("/app/server-development/staff-absence-withdrawal.cjs").repairOwnerBeforeServe(pool,process.env,{verifyOnly:true});const g=await require("/app/server-development/school-grade-authority.cjs").audit(pool,process.env.HANI_GRADE_ONLY_SCHOOL);if(!a.authorized||!a.verifiedOnly||a.before||a.remaining||g.mismatches||g.ambiguousGrades)throw Error("audit refused");console.log("HANI_ACTIVE_LEGACY_AUDIT_OK")}finally{await pool.end()}})().catch(()=>{console.error("Reviewed legacy audit refused");process.exitCode=8})' | grep -Fxq HANI_ACTIVE_LEGACY_AUDIT_OK
same_data after-audit
podman rename "$app" "$rollback"; renamed=true; attempted=true
# Same pod, secret, cert, rootless security options and all previous env values
# except three new release-provenance fields. Old active container retained.
podman run -d --init --name "$app" --restart=unless-stopped --pod "$pod" --env-file "$work/env-next" --secret "$key,type=mount,target=/app/.hani-tls/key.pem,uid=1000,gid=1000,mode=0400" -v "$state/tls.crt:/app/.hani-tls/cert.pem:ro" --read-only --tmpfs /tmp:rw,size=64m --cap-drop=ALL --security-opt=no-new-privileges "$newimage" >/dev/null
waitready
release_probe "$new" 67
for endpoint in healthz readyz clean-v5/landing.html 'clean-v5/index.html?role=manager' 'clean-v5/index.html?role=teacher' 'clean-v5/index.html?role=parent' 'clean-v5/index.html?role=supervisor'; do probe "$endpoint"; done
for endpoint in api/signing/me api/signing/school-calendar api/signing/administration-requests api/signing/teacher-portfolio; do [[ "$(httpcode "$endpoint")" == 401 ]] || exit 8; done
for endpoint in hani-portal.html hani-staff-ledger.html api/signing/v5/index.html api/signing/v5-original/index.html; do [[ "$(httpcode "$endpoint")" == 410 ]] || exit 8; done
podman inspect --format '{{json .Config.Env}}' "$app" | python3 "$plan" verify-env "$work/env-next"
capture_security new
compare_security new
[[ "$(podman inspect --format '{{.ImageName}}:{{.State.Status}}' "$app")" == "$newimage:running" ]] || exit 8
same_data after-start
# New independent receipt; preserve existing preparation and activation journals.
python3 - "$work" "$old" "$new" "$tree" "$published_at" "$rollback" <<'PY'
import os,pathlib,json,sys,hashlib
w=pathlib.Path(sys.argv[1]);old,new,tree,when,rollback=sys.argv[2:]
names=(w/"tables").read_text().splitlines();assert len(names)==58
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
summary=dict(format="HANI_ACTIVE_CALENDAR_ANNUAL_APP_ONLY_UPDATE_V2",previous_release=old,release=new,tree=tree,release_number=67,published_at_utc=when,table_count=58,term_revisions=[1,2],table_sha256={n:(w/f"before.{n}").read_text().strip() for n in names},schema_sha256=(w/"before.schema").read_text().strip(),previous_receipts_digest=digest(w/"existing-receipts.sha"),unchanged_rows=True,source_scope="hani-acceptance-synthetic",rollback_container=rollback,flags_preserved=True)
fd=os.open(w/"receipt",os.O_CREAT|os.O_EXCL|os.O_WRONLY|os.O_NOFOLLOW,0o600)
with os.fdopen(fd,"w") as f:json.dump(summary,f,sort_keys=True);f.write("\n");f.flush();os.fsync(f.fileno())
PY
printf '%s\n' "$new" > "$work/release-next"
pointer_changed=true; mv -T "$work/release-next" "$state/release.sha"
# Atomic no-overwrite receipt link on same private filesystem.
ln -T "$work/receipt" "$receipt"
committed=true
echo HANI_ACTIVE_CALENDAR_ANNUAL_APP_ONLY_UPDATE_READY_58_TABLES_UNCHANGED
