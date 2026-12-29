# Source only from the existing rootless synthetic updater behind its exact
# marker/confirmation. This one-shot lane never enables new authoring flags.
full_feature_refresh_gate(){
  # Optional operator-assisted refresh is deliberately confined to one private
  # state subdirectory. The previous independent proof remains mandatory.
  local dir="${HANI_FULL_FEATURE_FROZEN_REFRESH_DIR:-}" confirm="${HANI_FULL_FEATURE_FROZEN_REFRESH_CONFIRM:-}"
  if [[ -z "$dir" && -z "$confirm" && -z "${HANI_FULL_FEATURE_FROZEN_CERT_SHA:-}" ]]; then return 0; fi
  [[ "$confirm" == VERIFY_FROZEN_EXTERNAL_RESTORE_V1 && "$(dirname -- "$dir")" == "$state" && "$dir" =~ /external-refresh-[A-Za-z0-9_-]{8,64}$ ]] || return 8
  [[ -d "$dir" && ! -L "$dir" && "$(realpath -e -- "$dir")" == "$dir" && "$(stat -c '%u:%a' -- "$dir")" == "$(id -u):700" ]] || return 8
  [[ -f "$dir/recipient.pem" && ! -L "$dir/recipient.pem" && "$(stat -c '%u:%a' -- "$dir/recipient.pem")" == "$(id -u):600" ]] || return 8
  [[ "${HANI_FULL_FEATURE_FROZEN_CERT_SHA:-}" =~ ^[A-F0-9]{64}$ ]] || return 8
  local fp
  fp=$(openssl x509 -in "$dir/recipient.pem" -noout -fingerprint -sha256 | cut -d= -f2 | tr -d ':') || return 8
  [[ "$fp" == "$HANI_FULL_FEATURE_FROZEN_CERT_SHA" ]] || return 8
  [[ "$(find "$dir" -mindepth 1 -maxdepth 1 -printf '%f\n')" == recipient.pem ]] || return 8
}
full_feature_gate(){
  [[ "${HANI_FULL_FEATURE_MIGRATION_CONFIRM:-}" == MIGRATE_REVIEWED_SYNTHETIC_FULL_FEATURES_V1 ]] || return 8
  [[ "${HANI_FULL_FEATURE_EXPECTED_RELEASE:-}" == "$release_sha" && "$old" == b6662d85863906df308aecfb652f242a6b552182 ]] || return 8
  [[ "$(git rev-parse "$release_sha^")" == 4c9fae636868209d0f3f1a7a2f24432923a70812 ]] || return 8
  [[ "$(git rev-parse '4c9fae636868209d0f3f1a7a2f24432923a70812^{tree}')" == d9cb17666a617b8e921f998c0cd71add2f3fb4ae ]] || return 8
  [[ -f deploy/school-full-feature-hosted-release.txt && ! -L deploy/school-full-feature-hosted-release.txt && "$(cat deploy/school-full-feature-hosted-release.txt)" == 'SYNTHETIC_FULL_FEATURES_PREPARE_V1 4c9fae636868209d0f3f1a7a2f24432923a70812' ]] || return 8
  [[ -z "${HANI_FULL_FEATURE_ACTIVATION_CONFIRM:-}" && ! -e "$state/school-full-feature-migration.json" && ! -L "$state/school-full-feature-migration.json" ]] || return 8
  [[ -n "${HANI_FULL_FEATURE_EXTERNAL_BACKUP_RECEIPT:-}" && -n "${HANI_FULL_FEATURE_EXTERNAL_BACKUP_FILE:-}" && "${HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA:-}" =~ ^[a-f0-9]{64}$ ]] || return 8
  # Check externally verified evidence and exact archive bytes BEFORE building,
  # stopping or altering the current application. A restore comparison below
  # independently verifies this artifact against the frozen actual database.
  python3 deploy/mrfqy-full-feature-plan.py backup "$HANI_FULL_FEATURE_EXTERNAL_BACKUP_RECEIPT" "$HANI_FULL_FEATURE_EXTERNAL_BACKUP_FILE" "$HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA" || return 8
  full_feature_refresh_gate || return 8
  # Inspect only allowlisted feature values, never retain credentials or the
  # remaining container environment. Fail on previously active new features.
  podman inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$app" |
    grep -E '^(HANI_SECOND_TERM_PORTFOLIO|HANI_SECOND_TERM_RECORDS|HANI_SUPERVISOR_STAFF_OVERVIEW|HANI_SUPERVISOR_DAY_AGGREGATE|HANI_SCHOOL_CALENDAR|HANI_ADMINISTRATION_REQUESTS|HANI_PORTFOLIO_EVIDENCE_SELECTION|HANI_GRADE_ONLY_SCHOOL)=' |
    python3 deploy/mrfqy-full-feature-plan.py flags > "$work/full-feature.flags" || return 8
  full_feature_env=()
  while IFS= read -r flag; do
    [[ "$flag" =~ ^HANI_[A-Z0-9_]+=[A-Za-z0-9_-]*$ ]] || return 8
    full_feature_env+=(-e "$flag")
  done < "$work/full-feature.flags"
  [[ "${#full_feature_env[@]}" == 16 ]] || return 8
  full_feature_tables hani_acceptance 51 || return 8
  local db_bytes archive_bytes state_bytes volume_bytes mountpoint
  db_bytes=$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT pg_database_size(current_database())")
  archive_bytes=$(stat -c %s -- "$HANI_FULL_FEATURE_EXTERNAL_BACKUP_FILE")
  mountpoint=$(podman volume inspect --format '{{.Mountpoint}}' hani-mrfqy-stage-db-data)
  [[ -d "$mountpoint" && "$db_bytes" =~ ^[0-9]+$ && "$archive_bytes" =~ ^[0-9]+$ ]] || return 8
  state_bytes=$(df -PB1 -- "$state" | awk 'NR==2 {print $4}')
  volume_bytes=$(df -PB1 -- "$mountpoint" | awk 'NR==2 {print $4}')
  [[ "$state_bytes" =~ ^[0-9]+$ && "$volume_bytes" =~ ^[0-9]+$ ]] || return 8
  # Allow headroom for both independent restores, fresh dump and image build.
  (( state_bytes >= 2*archive_bytes+2*db_bytes+1073741824 && volume_bytes >= 2*db_bytes+1073741824 )) || return 8
}
full_feature_filter_schema(){
  # Verify the complete, unfiltered old and new image SQL digest sets first.
  # Then remove only the three exact new lines. Every stock validator still
  # runs against the remaining core files and independently verified markers.
  python3 deploy/mrfqy-full-feature-plan.py plan "$PWD" "$work/old.schema" "$work/new.schema" "$old" \
    "$(git rev-parse "$release_sha^")" "$(git rev-parse "$(git rev-parse "$release_sha^")^{tree}")" "$release_sha" "$HANI_FULL_FEATURE_EXPECTED_RELEASE" \
    "$work/full-feature.filtered.schema" "$work/full-feature.sql" || return 8
  mv -T "$work/full-feature.filtered.schema" "$work/new.schema"
}
full_feature_tables(){
  [[ "$1" == hani_acceptance || "$1" =~ ^hani_verify_[0-9]+_[0-9]+$ ]] || return 8
  [[ "$2" == 51 || "$2" == 55 || "$2" == 56 || "$2" == 58 ]] || return 8
  podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$1" -Atqc "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$work/full-feature.$1.tables" || return 8
  python3 deploy/mrfqy-full-feature-plan.py phase "$work/full-feature.$1.tables" "$2"
}
full_feature_ready(){
  [[ "$1" == hani_acceptance || "$1" =~ ^hani_verify_[0-9]+_[0-9]+$ ]] || return 8
  # This is only the actual runtime-role schema checker, never server startup.
  # The temporary container receives credentials privately via the existing
  # environment file; only a fixed ready marker is allowed on stdout.
  podman run --rm --pod "$pod" --env-file "$state/app.env" \
    -e HANI_FULL_FEATURE_MIGRATION_CONFIRM=MIGRATE_REVIEWED_SYNTHETIC_FULL_FEATURES_V1 \
    --read-only --cap-drop=ALL --security-opt=no-new-privileges --entrypoint node "$newimage" \
    /app/server-development/full-feature-hosted-readiness.cjs "$1" |
    grep -Fxq HANI_FULL_FEATURE_PRIVATE_RUNTIME_READY
}
full_feature_empty(){
  [[ "$1" == hani_acceptance ]] || return 8
  # Any authored event/evidence/attachment means fallback to old app requires
  # independent review. Never delete even one new row to permit rollback.
  [[ "$(podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "SELECT NOT EXISTS(SELECT 1 FROM hani_school_calendar_events) AND NOT EXISTS(SELECT 1 FROM hani_school_calendar_files) AND NOT EXISTS(SELECT 1 FROM hani_school_calendar_audit) AND NOT EXISTS(SELECT 1 FROM hani_school_calendar_deferrals) AND NOT EXISTS(SELECT 1 FROM hani_administration_request_files) AND NOT EXISTS(SELECT 1 FROM hani_portfolio_evidence_choices) AND NOT EXISTS(SELECT 1 FROM hani_portfolio_evidence_choice_audit)")" == t ]]
}
full_feature_apply(){
  [[ "$1" == hani_acceptance || "$1" =~ ^hani_verify_[0-9]+_[0-9]+$ ]] || return 8
  full_feature_tables "$1" 51 || return 8
  # The emitted exact SQL verifies each 51→55→56→58 phase in ONE transaction.
  # Any failed table, grant, lock, or clause aborts the complete batch.
  podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$1" -f - < "$work/full-feature.sql" >/dev/null || return 8
}
full_feature_external_restore(){
  [[ "$verify_created" == true && "$verify" =~ ^hani_verify_[0-9]+_[0-9]+$ ]] || return 8
  # The stock *fresh trusted live dump* was already independently restored and
  # compared. Do not execute an external untrusted archive as live postgres:
  # verify its checksum, operator-vetted independent restore receipt and every
  # restored table digest against the frozen current database. A mismatch blocks.
  if ! python3 deploy/mrfqy-full-feature-plan.py external-match "$HANI_FULL_FEATURE_EXTERNAL_BACKUP_RECEIPT" "$HANI_FULL_FEATURE_EXTERNAL_BACKUP_FILE" "$HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA" "$work"; then
    # A running portal can update sessions/notifications immediately after a
    # verified snapshot. Refresh only AFTER the reviewed maintenance freeze,
    # using its private trusted dump and an independently verified new receipt.
    # Neither the original match requirement nor the live digest recheck is relaxed.
    full_feature_refresh_frozen || return 8
  fi
  echo HANI_FULL_FEATURE_EXTERNAL_RESTORE_FINGERPRINTS_VERIFIED
}
full_feature_refresh_frozen(){
  [[ "$stopped" == true && "$maintenance_started" == true && "$verify_created" == true && "$full_feature_apply_attempted" == false ]] || return 8
  [[ "${HANI_FULL_FEATURE_FROZEN_REFRESH_CONFIRM:-}" == VERIFY_FROZEN_EXTERNAL_RESTORE_V1 ]] || return 8
  full_feature_refresh_gate || return 8
  [[ -f "$backup" && ! -L "$backup" && "$(stat -c '%u:%a' -- "$backup")" == "$(id -u):600" ]] || return 8
  sha256sum -c "$backup.sha256" >/dev/null || return 8
  local dir="$HANI_FULL_FEATURE_FROZEN_REFRESH_DIR" archive receipt expected i
  archive="$dir/frozen.dump.cms"; receipt="$dir/frozen-receipt.json"
  # Public certificate only; private decryption key never reaches the host.
  (umask 077; openssl cms -encrypt -binary -aes-256-gcm -outform DER -in "$backup" -out "$dir/frozen.dump.cms.tmp" "$dir/recipient.pem") || return 8
  mv -T -- "$dir/frozen.dump.cms.tmp" "$archive" || return 8
  expected=$(sha256sum "$archive" | cut -d' ' -f1) || return 8
  (umask 077; printf '%s\n' "$expected" > "$dir/archive.sha256.tmp") || return 8
  mv -T -- "$dir/archive.sha256.tmp" "$dir/archive.sha256" || return 8
  echo HANI_FROZEN_EXTERNAL_RESTORE_WAITING_MAX_600_SECONDS
  # The independent operator atomically publishes the reviewed receipt. On a
  # timeout, invalid receipt, cancellation or mismatch the updater's EXIT
  # recovery restores the original app; never mutate the live DB here.
  for ((i=0;i<120;i++)); do
    [[ ! -e "$dir/cancel" && ! -L "$dir/cancel" ]] || return 8
    if [[ -e "$receipt" || -L "$receipt" ]]; then
      python3 deploy/mrfqy-full-feature-plan.py external-match "$receipt" "$archive" "$expected" "$work" || return 8
      # Journal only the exact frozen archive and independent proof that matched.
      HANI_FULL_FEATURE_EXTERNAL_BACKUP_RECEIPT="$receipt"
      HANI_FULL_FEATURE_EXTERNAL_BACKUP_FILE="$archive"
      HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA="$expected"
      echo HANI_FROZEN_EXTERNAL_RESTORE_REFRESH_VERIFIED
      return 0
    fi
    sleep 5
  done
  echo HANI_FROZEN_EXTERNAL_RESTORE_REFRESH_TIMEOUT
  return 8
}
full_feature_migrate(){
  [[ "$verify_created" == true && "${#tables[@]}" == 51 ]] || return 8
  # Never apply to the live staging database before both independent restores
  # and the exact runtime privilege/schema check have succeeded.
  full_feature_apply "$verify" || return 8
  full_feature_tables "$verify" 58 || return 8
  full_feature_ready "$verify" || return 8
  digest_tables "$verify" full-feature-restored "${tables[@]}" || return 8
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/full-feature-restored.$table" || return 8; done
  digest_tables hani_acceptance full-feature-before "${tables[@]}" || return 8
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/full-feature-before.$table" || return 8; done
  # A disconnected psql can leave commit state uncertain. The recovery guard
  # checks exact 51/58 states; it never guesses or restores over a live DB.
  full_feature_apply_attempted=true
  full_feature_apply hani_acceptance || return 8
  full_feature_tables hani_acceptance 58 || return 8
  full_feature_ready hani_acceptance || return 8
  full_feature_empty hani_acceptance || return 8
  digest_tables hani_acceptance full-feature-after "${tables[@]}" || return 8
  for table in "${tables[@]}"; do cmp "$work/hani_acceptance.$table" "$work/full-feature-after.$table" || return 8; done
  cp "$work/full-feature.hani_acceptance.tables" "$work/hani_acceptance.tables" || return 8
  mapfile -t tables < "$work/hani_acceptance.tables"
  [[ "${#tables[@]}" == 58 ]] || return 8
  digest_tables hani_acceptance hani_acceptance "${tables[@]}" || return 8
  # Private receipt is monotonically created; never overwritten for a retry.
  python3 - "$state/school-full-feature-migration.json" "$old" "$release_sha" "$HANI_FULL_FEATURE_EXPECTED_BACKUP_SHA" "$(cut -d' ' -f1 "$backup.sha256")" <<'PY' || return 8
import json,os,sys
path,old,new,ext,local=sys.argv[1:]
fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as f:
 json.dump({'format':'HANI_FULL_FEATURE_PREPARED_V1','previous_release':old,'prepared_release':new,'external_backup_sha256':ext,'local_backup_sha256':local,'table_count':58,'authoring_enabled':False,'legacy_fingerprints_preserved':True},f,sort_keys=True)
 f.write('\n')
PY
  echo HANI_FULL_FEATURE_51_LEGACY_TABLES_PRESERVED_7_ADDITIVE_PRIVATE_TABLES_READY
}
full_feature_rollback_safe(){
  [[ "$full_feature_apply_attempted" == true ]] || return 0
  if full_feature_tables hani_acceptance 51; then return 0; fi
  if full_feature_tables hani_acceptance 58 && full_feature_empty hani_acceptance; then
    echo 'Additive empty schema retained; no database restore or deletion attempted.'
    return 0
  fi
  echo 'Full-feature schema/records require private manual recovery; old incompatible application will not restart.'
  return 7
}
