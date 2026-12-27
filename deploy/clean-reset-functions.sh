#!/usr/bin/env bash
# Sourced by the controlled rootless staging updater, after its verified backup
# and maintenance freeze. This intentionally has no executable entry point.
# Database/identity/backup checks are fail-closed; no real school or auth data
# is ever emitted. The old DB is never changed until the two-name transaction.
clean_reset_fail(){ printf '%s\n' "HANI_CLEAN_RESET_REFUSED: $1" >&2; return 1; }
clean_reset_private(){
  [[ -O "$1" && ! -L "$1" ]] || return 1
  local mode; mode=$(stat -c %a -- "$1") || return 1
  [[ "$mode" =~ ^[0-7]{3,4}$ && $((8#$mode & 077)) == 0 ]]
}
clean_reset_base(){
  [[ $# == 3 && "$1" == hani-mrfqy-stage-db && "$2" == "$HOME/.hani-mrfqy-staging" && "$3" =~ ^[0-9a-f]{40}$ ]] || return 1
  [[ "${HANI_STAGING_CONFIRM:-}" == INITIALIZE_SYNTHETIC_MRFQY_ONLY && "${HANI_CLEAN_RESET_CONFIRM:-}" == RESET_EXCLUSIVE_SYNTHETIC_OWNER_ONLY && "$-" != *x* && -o pipefail ]] || return 1
  [[ "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]] || return 1
  [[ -d "$2" && -f "$2/app.env" && -f "$2/release.sha" ]] && clean_reset_private "$2" && clean_reset_private "$2/app.env" && clean_reset_private "$2/release.sha" || return 1
  CR_DB="$1"; CR_STATE="$2"; CR_SHA="$3"; CR_JOURNAL="$2/clean-reset.journal"
  CR_OWNER=$(sed -n 's/^HANI_PROJECT_OWNER_ACCOUNT=//p' "$2/app.env")
  [[ "$CR_OWNER" =~ ^[a-zA-Z0-9_-]{1,128}$ && "$CR_OWNER" != acceptance-* && "$(sed -n 's/^HANI_PROJECT_OWNER_SCHOOL=//p' "$2/app.env")" == hani-acceptance-synthetic ]]
}
# 0 = explicit first reset needed, 1 = already applied, 2 = invalid state.
# A valid applied marker never causes later releases to reset again.
clean_reset_needed(){
  clean_reset_base "$@" || return 2
  [[ ! -e "$CR_JOURNAL" && ! -L "$CR_JOURNAL" ]] || return 2
  local marker="$CR_STATE/clean-reset-applied" active
  [[ -e "$marker" || -L "$marker" ]] || return 0
  [[ -f "$marker" ]] && clean_reset_private "$marker" || return 2
  local -a m; mapfile -t m < "$marker"
  [[ ${#m[@]} == 4 && "${m[0]}" == HANI_CLEAN_RESET_V1 && "${m[1]}" =~ ^[a-f0-9]{40}$ && "${m[2]}" =~ ^[1-9][0-9]*$ && "${m[3]}" =~ ^clean-reset-[a-f0-9]{12}\.[A-Za-z0-9]{6}$ ]] || return 2
  CR_BACKUP="$CR_STATE/backups/${m[3]}"; CR_LOG="$CR_BACKUP/private-check.log"
  [[ -d "$CR_BACKUP" && -f "$CR_LOG" ]] && clean_reset_private "$CR_BACKUP" && clean_reset_private "$CR_LOG" || return 2
  active=$(clean_reset_oid hani_acceptance) || return 2
  [[ "$active" == "${m[2]}" ]] || return 2
  return 1
}
clean_reset_sql(){
  podman exec "$CR_DB" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1" -Atqc "$2" 2>>"$CR_LOG"
}
clean_reset_oid(){ clean_reset_sql postgres "SELECT oid::text FROM pg_database WHERE datname='$1'"; }
clean_reset_connections(){ clean_reset_sql postgres "SELECT count(*) FROM pg_stat_activity WHERE datname='$1'"; }
clean_reset_sha(){
  local f="$1" expected="$2" actual
  [[ -f "$f" && -s "$f" ]] && clean_reset_private "$f" && [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || return 1
  actual=$(sha256sum -- "$f") || return 1
  [[ "${actual%% *}" == "$expected" ]]
}
clean_reset_save_journal(){
  local phase="$1" tmp
  tmp=$(mktemp "$CR_STATE/.clean-reset.XXXXXX") || return 1
  chmod 600 "$tmp" || return 1
  printf '%s\n' "$CR_SHA" "$phase" "$CR_OLD" "$CR_FRESH" "$CR_VERIFY" "$CR_OLD_OID" "$CR_FRESH_OID" "$CR_VERIFY_OID" "${CR_BACKUP##*/}" > "$tmp" || return 1
  mv -T -- "$tmp" "$CR_JOURNAL" || return 1
  CR_PHASE="$phase"
}
clean_reset_read_journal(){
  local -a rows
  [[ -f "$CR_JOURNAL" ]] && clean_reset_private "$CR_JOURNAL" || { clean_reset_fail "journal missing or permissions"; return 1; }
  mapfile -t rows < "$CR_JOURNAL"
  [[ ${#rows[@]} == 9 && "${rows[0]}" == "$CR_SHA" && "${rows[1]}" =~ ^(PREPARING|PREPARED|SWAPPED|RETAINED)$ && "${rows[2]}" =~ ^hani_reset_old_[a-f0-9]{12}$ && "${rows[3]}" == "hani_reset_new_${rows[2]#hani_reset_old_}" && "${rows[4]}" == "hani_reset_verify_${rows[2]#hani_reset_old_}" && "${rows[5]}" =~ ^[1-9][0-9]*$ && "${rows[6]}" =~ ^(0|[1-9][0-9]*)$ && "${rows[7]}" =~ ^(0|[1-9][0-9]*)$ && "${rows[8]}" =~ ^clean-reset-[a-f0-9]{12}\.[A-Za-z0-9]{6}$ ]] || { clean_reset_fail "journal malformed or release mismatch"; return 1; }
  CR_PHASE="${rows[1]}"; CR_OLD="${rows[2]}"; CR_FRESH="${rows[3]}"; CR_VERIFY="${rows[4]}"
  CR_OLD_OID="${rows[5]}"; CR_FRESH_OID="${rows[6]}"; CR_VERIFY_OID="${rows[7]}"
  CR_BACKUP="$CR_STATE/backups/${rows[8]}"; CR_LOG="$CR_BACKUP/private-check.log"
  [[ -d "$CR_BACKUP" && -f "$CR_LOG" ]] && clean_reset_private "$CR_BACKUP" && clean_reset_private "$CR_LOG" || { clean_reset_fail "journal backup/log permissions"; return 1; }
}
# pg_dump --create preserves the database-level ACL/owner/settings as well as
# objects. Retarget ONLY database-level statements and the dump's connection.
# Compare canonicalized dumps (modern pg_dump uses random restrict keys).
clean_reset_schema_retarget(){
  python3 - "$1" "$2" "$3" "$4" <<'PY'
import re, sys
from pathlib import Path
path, source, target, mode = sys.argv[1:]
assert re.fullmatch(r'[a-z_][a-z0-9_]*',source) and re.fullmatch(r'[a-z_][a-z0-9_]*',target)
word=re.compile(r'(?<![A-Za-z0-9_])'+re.escape(source)+r'(?![A-Za-z0-9_])')
create=connect=0
for line in Path(path).read_text(encoding='utf-8').splitlines(keepends=True):
    if mode=='compare' and re.match(r'^\\(?:un)?restrict\s',line): continue
    if line.startswith('CREATE DATABASE '):
        assert word.search(line), 'unexpected CREATE DATABASE target'; create+=1; line=word.sub(target,line,count=1)
    elif line.startswith('\\connect '):
        assert word.search(line), 'unexpected connect target'; connect+=1; line=word.sub(target,line,count=1)
    elif line.startswith('ALTER DATABASE ') or line.startswith('COMMENT ON DATABASE '):
        assert word.search(line), 'unexpected database properties target'; line=word.sub(target,line,count=1)
    elif re.match(r'^(GRANT |REVOKE |SECURITY LABEL |ALTER ROLE )',line) and re.search(r'\b(?:ON|IN) DATABASE\s+"?'+re.escape(source)+r'"?(?:\s|;)',line):
        line=word.sub(target,line,count=1)
    elif line.startswith('-- Name: ') and ('Type: DATABASE' in line or 'Name: DATABASE ' in line):
        line=word.sub(target,line)
    elif word.search(line):
        # Unexpected DB-specific code is not rewritten.
        raise RuntimeError('unexpected database-specific schema statement')
    sys.stdout.write(line)
assert create==1 and 1<=connect<=4, f'database create/connect counters: {create}/{connect}'
PY
}
clean_reset_dump_schema(){
  local database="$1" path="$2"
  podman exec "$CR_DB" pg_dump -U postgres --no-password --schema-only --create "$database" > "$path" 2>>"$CR_LOG" && [[ -s "$path" ]]
}
clean_reset_normal_object_schema(){
  podman exec "$CR_DB" pg_dump -U postgres --no-password --schema-only "$1" 2>>"$CR_LOG" | sed -E '/^\\(un)?restrict[[:space:]]/d' > "$2"
}
clean_reset_source_digest(){
  local database="$1" tables table digest
  tables=$(clean_reset_sql "$database" "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename") || return 1
  [[ -n "$tables" ]] || return 1
  while IFS= read -r table; do
    [[ "$table" =~ ^hani_[a-z0-9_]+$ ]] || return 1
    digest=$(clean_reset_sql "$database" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum) || return 1
    printf '%s %s\n' "$table" "${digest%% *}"
  done <<< "$tables"
}
clean_reset_verify_tables(){
  local old="$1" restored="$2" temp="$3" table before after
  clean_reset_sql "$old" "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$temp/old.tables" || return 1
  clean_reset_sql "$restored" "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename" > "$temp/restore.tables" || return 1
  cmp -s "$temp/old.tables" "$temp/restore.tables" || return 1
  while IFS= read -r table; do
    [[ "$table" =~ ^hani_[a-z0-9_]+$ ]] || return 1
    before=$(clean_reset_sql "$old" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum) || return 1
    after=$(clean_reset_sql "$restored" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum) || return 1
    [[ "$before" == "$after" ]] || return 1
  done < "$temp/old.tables"
}
clean_reset_copy(){
  local table="$1" filter="$2"
  podman exec "$CR_DB" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -Atqc "COPY (SELECT * FROM public.$table WHERE $filter) TO STDOUT WITH (FORMAT csv)" 2>>"$CR_LOG" |
    podman exec -i "$CR_DB" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$CR_FRESH" -c "COPY public.$table FROM STDIN WITH (FORMAT csv)" >/dev/null 2>>"$CR_LOG"
}
clean_reset_owner_fingerprint(){
  local database="$1" table column data
  for table in hani_sign_accounts hani_sign_credentials hani_project_owner_grant hani_academic_terms; do
    case "$table" in
      hani_sign_accounts) column="id='$CR_OWNER'" ;;
      hani_sign_credentials|hani_project_owner_grant) column="account='$CR_OWNER'" ;;
      hani_academic_terms) column="school='hani-acceptance-synthetic' AND semester=1 AND reviewed_by='$CR_OWNER'" ;;
    esac
    data=$(clean_reset_sql "$database" "SELECT row_to_json(t)::text FROM public.$table t WHERE $column ORDER BY row_to_json(t)::text" | sha256sum) || return 1
    printf '%s %s\n' "$table" "${data%% *}"
  done
}
clean_reset_prepare(){
  [[ $# == 5 ]] || return 1
  local container="$1" state="$2" work="$3" prior="$4" sha="$5" nonce term table n actual expected school_tables dbmeta
  clean_reset_base "$container" "$state" "$sha" || { clean_reset_fail 'invalid scope or confirmation'; return 1; }
  [[ "$work" == "$state"/update.* && -d "$work" && "$prior" == "$state"/backups/*.dump && -f "$prior.sha256" && -d "$state/backups" ]] && clean_reset_private "$work" && clean_reset_private "$prior.sha256" && clean_reset_private "$state/backups" || return 1
  expected=$(cut -d' ' -f1 "$prior.sha256"); clean_reset_sha "$prior" "$expected" || return 1
  clean_reset_needed "$container" "$state" "$sha" || { clean_reset_fail 'existing reset journal or completion marker'; return 1; }
  [[ "$(podman inspect --format '{{.State.Running}}' hani-mrfqy-stage-app)" == false ]] || { clean_reset_fail 'application must be frozen'; return 1; }
  nonce=$(openssl rand -hex 6) || return 1
  CR_OLD="hani_reset_old_$nonce"; CR_FRESH="hani_reset_new_$nonce"; CR_VERIFY="hani_reset_verify_$nonce"; CR_FRESH_OID=0; CR_VERIFY_OID=0
  CR_BACKUP=$(mktemp -d "$state/backups/clean-reset-${sha:0:12}.XXXXXX") || return 1
  chmod 700 "$CR_BACKUP"; CR_LOG="$CR_BACKUP/private-check.log"; (umask 077; : > "$CR_LOG")
  CR_OLD_OID=$(clean_reset_oid hani_acceptance) || return 1
  [[ "$CR_OLD_OID" =~ ^[1-9][0-9]*$ && -z "$(clean_reset_oid "$CR_OLD")" && -z "$(clean_reset_oid "$CR_FRESH")" && -z "$(clean_reset_oid "$CR_VERIFY")" && "$(clean_reset_connections hani_acceptance)" == 0 ]] || return 1
  [[ "$(clean_reset_sql hani_acceptance "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()")" == hani ]] || return 1
  [[ "$(clean_reset_sql hani_acceptance "SELECT count(*)>0 AND bool_and(school='hani-acceptance-synthetic') FROM hani_sign_accounts")" == t ]] || return 1
  [[ "$(clean_reset_sql hani_acceptance "SELECT (SELECT count(*) FROM hani_project_owner_grant)=1 AND (SELECT count(*) FROM hani_project_owner_grant g JOIN hani_sign_accounts a ON a.id=g.account AND a.school=g.school JOIN hani_sign_credentials c ON c.account=a.id WHERE g.singleton AND g.enabled AND a.active AND a.role='manager' AND a.id='$CR_OWNER' AND a.school='hani-acceptance-synthetic')=1")" == t ]] || return 1
  [[ "$(clean_reset_sql hani_acceptance "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('public','pg_catalog','information_schema')")" == 0 ]] || return 1
  school_tables=$(clean_reset_sql hani_acceptance "SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='school' ORDER BY table_name") || return 1
  while IFS= read -r table; do
    [[ "$table" =~ ^hani_[a-z0-9_]+$ ]] || return 1
    [[ "$(clean_reset_sql hani_acceptance "SELECT count(*) FROM public.$table WHERE school IS NOT NULL AND school<>'hani-acceptance-synthetic'")" == 0 ]] || return 1
  done <<< "$school_tables"
  term=$(clean_reset_sql hani_acceptance "SELECT count(*) FROM hani_academic_terms WHERE school='hani-acceptance-synthetic' AND semester=1") || return 1
  [[ "$term" == 0 || "$term" == 1 ]] || return 1
  [[ "$(clean_reset_sql hani_acceptance "SELECT count(*) FROM hani_academic_terms WHERE school='hani-acceptance-synthetic' AND semester=1 AND reviewed_by='$CR_OWNER'")" == "$term" ]] || return 1
  clean_reset_save_journal PREPARING || return 1
  echo HANI_CLEAN_RESET_PREFLIGHT_OK
  # Full ownership/ACL backup, independent of upstream no-owner/no-ACL backup.
  podman exec "$CR_DB" pg_dump -U postgres --no-password -Fc --create hani_acceptance > "$CR_BACKUP/archive.dump" 2>>"$CR_LOG" || return 1
  clean_reset_dump_schema hani_acceptance "$CR_BACKUP/schema.sql" || return 1
  [[ -s "$CR_BACKUP/archive.dump" ]] || return 1
  (cd "$CR_BACKUP"; sha256sum archive.dump schema.sql > SHA256SUMS; sha256sum -c SHA256SUMS >/dev/null) || return 1
  # First restore complete archive into a private temporary clone, retaining
  # actual object ACL/owners and data. Database-level parity is verified below.
  podman exec "$CR_DB" createdb -U postgres -O hani -T template0 "$CR_VERIFY" >/dev/null 2>>"$CR_LOG" || return 1
  CR_VERIFY_OID=$(clean_reset_oid "$CR_VERIFY") || return 1
  [[ "$CR_VERIFY_OID" =~ ^[1-9][0-9]*$ ]] && clean_reset_save_journal PREPARING || return 1
  podman exec -i "$CR_DB" pg_restore -U postgres --exit-on-error -d "$CR_VERIFY" < "$CR_BACKUP/archive.dump" >/dev/null 2>>"$CR_LOG" || return 1
  clean_reset_verify_tables hani_acceptance "$CR_VERIFY" "$work" || return 1
  clean_reset_normal_object_schema hani_acceptance "$work/old.objects" && clean_reset_normal_object_schema "$CR_VERIFY" "$work/verify.objects" && cmp -s "$work/old.objects" "$work/verify.objects" || return 1
  echo HANI_CLEAN_RESET_ACL_BACKUP_RESTORE_OK
  # Fresh schema is generated from the real paused DB, never from no-ACL clone.
  clean_reset_schema_retarget "$CR_BACKUP/schema.sql" hani_acceptance "$CR_FRESH" create > "$work/fresh.schema" 2>>"$CR_LOG" || return 1
  podman exec -i "$CR_DB" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres -f - < "$work/fresh.schema" >/dev/null 2>>"$CR_LOG" || return 1
  CR_FRESH_OID=$(clean_reset_oid "$CR_FRESH") || return 1
  [[ "$CR_FRESH_OID" =~ ^[1-9][0-9]*$ ]] && clean_reset_save_journal PREPARING || return 1
  clean_reset_dump_schema "$CR_FRESH" "$work/fresh.actual.schema" || return 1
  clean_reset_schema_retarget "$CR_BACKUP/schema.sql" hani_acceptance hani_reset_compare compare > "$work/old.normal" 2>>"$CR_LOG" || return 1
  clean_reset_schema_retarget "$work/fresh.actual.schema" "$CR_FRESH" hani_reset_compare compare > "$work/fresh.normal" 2>>"$CR_LOG" || return 1
  cmp -s "$work/old.normal" "$work/fresh.normal" || return 1
  echo HANI_CLEAN_RESET_SCHEMA_ACL_PARITY_OK
  clean_reset_copy hani_sign_accounts "id='$CR_OWNER' AND school='hani-acceptance-synthetic' AND active AND role='manager'" || return 1
  clean_reset_copy hani_sign_credentials "account='$CR_OWNER'" || return 1
  clean_reset_copy hani_project_owner_grant "account='$CR_OWNER' AND school='hani-acceptance-synthetic' AND singleton AND enabled" || return 1
  clean_reset_copy hani_academic_terms "school='hani-acceptance-synthetic' AND semester=1 AND reviewed_by='$CR_OWNER'" || return 1
  if grep -Fxq hani_official_identity_migration "$work/old.tables"; then
    [[ "$(clean_reset_sql hani_acceptance "SELECT count(*) FROM public.hani_official_identity_migration WHERE version=1")" == 1 ]] || return 1
    clean_reset_copy hani_official_identity_migration "version=1" || return 1
  fi
  while IFS= read -r table; do
    [[ "$table" =~ ^hani_[a-z0-9_]+$ ]] || return 1
    n=0
    case "$table" in hani_sign_accounts|hani_sign_credentials|hani_project_owner_grant) n=1;; hani_academic_terms) n=$term;; hani_official_identity_migration) n=1;; esac
    [[ "$(clean_reset_sql "$CR_FRESH" "SELECT count(*) FROM public.$table")" == "$n" ]] || return 1
  done < "$work/old.tables"
  clean_reset_owner_fingerprint hani_acceptance > "$work/old.owner" && clean_reset_owner_fingerprint "$CR_FRESH" > "$work/fresh.owner" && cmp -s "$work/old.owner" "$work/fresh.owner" || return 1
  clean_reset_verify_tables hani_acceptance "$CR_VERIFY" "$work" || return 1
  [[ "$(clean_reset_connections hani_acceptance)" == 0 && "$(clean_reset_oid hani_acceptance)" == "$CR_OLD_OID" ]] || return 1
  podman exec "$CR_DB" dropdb -U postgres "$CR_VERIFY" >/dev/null 2>>"$CR_LOG" || return 1
  CR_VERIFY_OID=0
  clean_reset_source_digest hani_acceptance | sha256sum | cut -d' ' -f1 > "$CR_BACKUP/source.rows.sha" || return 1
  clean_reset_source_digest "$CR_FRESH" | sha256sum | cut -d' ' -f1 > "$CR_BACKUP/fresh.rows.sha" || return 1
  [[ "$(cat "$CR_BACKUP/source.rows.sha")" =~ ^[0-9a-f]{64}$ && "$(cat "$CR_BACKUP/fresh.rows.sha")" =~ ^[0-9a-f]{64}$ ]] || return 1
  printf '%s\n' "$CR_SHA" "$CR_OLD_OID" "$CR_FRESH_OID" "$expected" "$(cat "$CR_BACKUP/source.rows.sha")" "$(cat "$CR_BACKUP/fresh.rows.sha")" > "$CR_BACKUP/RESTORE_VERIFIED" || return 1
  clean_reset_save_journal PREPARED || return 1
  echo HANI_CLEAN_RESET_FRESH_ZERO_WITH_ACL_AND_BACKUP_VERIFIED
}
clean_reset_backup_verified(){
  local -a m
  [[ -f "$CR_BACKUP/RESTORE_VERIFIED" && -f "$CR_BACKUP/SHA256SUMS" ]] && clean_reset_private "$CR_BACKUP/RESTORE_VERIFIED" && clean_reset_private "$CR_BACKUP/SHA256SUMS" || { clean_reset_fail "backup manifest missing or permissions"; return 1; }
  mapfile -t m < "$CR_BACKUP/RESTORE_VERIFIED"
  [[ ${#m[@]} == 6 && "${m[0]}" == "$CR_SHA" && "${m[1]}" == "$CR_OLD_OID" && "${m[2]}" == "$CR_FRESH_OID" && "${m[3]}" =~ ^[0-9a-f]{64}$ && "${m[4]}" =~ ^[0-9a-f]{64}$ && "${m[5]}" =~ ^[0-9a-f]{64}$ && -f "$CR_BACKUP/source.rows.sha" && -f "$CR_BACKUP/fresh.rows.sha" && "$(cat "$CR_BACKUP/source.rows.sha")" == "${m[4]}" && "$(cat "$CR_BACKUP/fresh.rows.sha")" == "${m[5]}" ]] || { clean_reset_fail "backup manifest identity or digest binding"; return 1; }
  local dump_sha schema_sha
  dump_sha=$(sed -n 's/^\([0-9a-f]\{64\}\)  archive.dump$/\1/p' "$CR_BACKUP/SHA256SUMS")
  schema_sha=$(sed -n 's/^\([0-9a-f]\{64\}\)  schema.sql$/\1/p' "$CR_BACKUP/SHA256SUMS")
  clean_reset_sha "$CR_BACKUP/archive.dump" "$dump_sha" || { clean_reset_fail "backup archive digest or permissions"; return 1; }
  clean_reset_sha "$CR_BACKUP/schema.sql" "$schema_sha" || { clean_reset_fail "backup schema digest or permissions"; return 1; }
  clean_reset_private "$CR_BACKUP/source.rows.sha" && clean_reset_private "$CR_BACKUP/fresh.rows.sha" || { clean_reset_fail "backup digest permissions"; return 1; }
}
clean_reset_swap(){
  clean_reset_base "$@" || { clean_reset_fail "swap scope/confirmation"; return 1; }
  clean_reset_read_journal || { clean_reset_fail "swap journal/permissions"; return 1; }
  [[ "$CR_PHASE" == PREPARED ]] || { clean_reset_fail "swap phase"; return 1; }
  clean_reset_backup_verified || { clean_reset_fail "swap verified backup"; return 1; }
  [[ "$(clean_reset_oid hani_acceptance)" == "$CR_OLD_OID" ]] || { clean_reset_fail "swap original OID"; return 1; }
  [[ "$(clean_reset_oid "$CR_FRESH")" == "$CR_FRESH_OID" ]] || { clean_reset_fail "swap fresh OID"; return 1; }
  [[ -z "$(clean_reset_oid "$CR_OLD")" && -z "$(clean_reset_oid "$CR_VERIFY")" ]] || { clean_reset_fail "swap reserved names"; return 1; }
  [[ "$(clean_reset_connections hani_acceptance)" == 0 && "$(clean_reset_connections "$CR_FRESH")" == 0 ]] || { clean_reset_fail "swap active connections"; return 1; }
  local current_digest fresh_digest
  current_digest=$(clean_reset_source_digest hani_acceptance | sha256sum | cut -d' ' -f1) || return 1
  [[ "$current_digest" == "$(cat "$CR_BACKUP/source.rows.sha")" ]] || { clean_reset_fail 'original changed after backup; no swap performed'; return 1; }
  fresh_digest=$(clean_reset_source_digest "$CR_FRESH" | sha256sum | cut -d' ' -f1) || return 1
  [[ "$fresh_digest" == "$(cat "$CR_BACKUP/fresh.rows.sha")" ]] || { clean_reset_fail 'candidate changed before swap'; return 1; }
  clean_reset_sql postgres "BEGIN; ALTER DATABASE hani_acceptance RENAME TO $CR_OLD; ALTER DATABASE $CR_FRESH RENAME TO hani_acceptance; COMMIT;" >/dev/null || return 1
  [[ "$(clean_reset_oid hani_acceptance)" == "$CR_FRESH_OID" && "$(clean_reset_oid "$CR_OLD")" == "$CR_OLD_OID" ]] && clean_reset_save_journal SWAPPED || return 1
  echo HANI_CLEAN_RESET_SWAP_OK
}
clean_reset_drop_candidate(){
  local name="$1" known="$2" found
  found=$(clean_reset_oid "$name") || return 1
  [[ -n "$found" ]] || return 0
  # Random scoped names were verified absent before the journal was created.
  # If the process died just after CREATE, ID 0 denotes only its own candidate;
  # never use this path for the original/rollback database.
  [[ "$name" == "$CR_FRESH" || "$name" == "$CR_VERIFY" ]] || return 1
  [[ "$known" == "$found" || ( "$known" == 0 && "$CR_PHASE" == PREPARING && "$(clean_reset_sql postgres "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='$name'")" =~ ^(hani|postgres)$ ) ]] || return 1
  [[ "$found" != "$CR_OLD_OID" && "$(clean_reset_connections "$name")" == 0 ]] || return 1
  podman exec "$CR_DB" dropdb -U postgres "$name" >/dev/null 2>>"$CR_LOG"
}
clean_reset_rollback(){
  clean_reset_base "$@" || return 1
  [[ -e "$CR_JOURNAL" || -L "$CR_JOURNAL" ]] || return 0
  clean_reset_read_journal || return 1
  local active before
  active=$(clean_reset_oid hani_acceptance) || return 1; before=$(clean_reset_oid "$CR_OLD") || return 1
  if [[ "$active" == "$CR_FRESH_OID" && "$before" == "$CR_OLD_OID" && "$CR_FRESH_OID" != 0 && -z "$(clean_reset_oid "$CR_FRESH")" ]]; then
    [[ "$(clean_reset_connections hani_acceptance)" == 0 && "$(clean_reset_connections "$CR_OLD")" == 0 ]] || return 1
    clean_reset_sql postgres "BEGIN; ALTER DATABASE hani_acceptance RENAME TO $CR_FRESH; ALTER DATABASE $CR_OLD RENAME TO hani_acceptance; COMMIT;" >/dev/null || return 1
  elif [[ -z "$active" && "$before" == "$CR_OLD_OID" && "$CR_FRESH_OID" != 0 && "$(clean_reset_oid "$CR_FRESH")" == "$CR_FRESH_OID" ]]; then
    # Defensive recovery even if a process died after the first rename alone.
    [[ "$(clean_reset_connections "$CR_OLD")" == 0 ]] || return 1
    clean_reset_sql postgres "ALTER DATABASE $CR_OLD RENAME TO hani_acceptance" >/dev/null || return 1
  elif [[ "$active" != "$CR_OLD_OID" || -n "$before" ]]; then
    clean_reset_fail 'unexpected database identity; retain every database'; return 1
  fi
  [[ "$(clean_reset_oid hani_acceptance)" == "$CR_OLD_OID" ]] || return 1
  # If the replacement app accepted any write before failing its hosted probe,
  # do not delete the fresh candidate. The original is already restored and
  # may restart; leave the private candidate/journal for explicit review.
  if [[ "$CR_PHASE" == RETAINED ]]; then
    [[ "$(clean_reset_oid "$CR_FRESH")" == "$CR_FRESH_OID" ]] || return 1
    echo HANI_CLEAN_RESET_ROLLBACK_FRESH_RETAINED_FOR_REVIEW; return 0
  fi
  if [[ "$CR_PHASE" != PREPARING && "$(clean_reset_oid "$CR_FRESH")" == "$CR_FRESH_OID" && "$CR_FRESH_OID" != 0 ]]; then
    local failed_digest=''
    if ! clean_reset_backup_verified || ! failed_digest=$(clean_reset_source_digest "$CR_FRESH" | sha256sum | cut -d' ' -f1) || [[ "$failed_digest" != "$(cat "$CR_BACKUP/fresh.rows.sha")" ]]; then
      clean_reset_save_journal RETAINED || return 1
      echo HANI_CLEAN_RESET_ROLLBACK_FRESH_RETAINED_FOR_REVIEW
      return 0
    fi
  fi
  clean_reset_drop_candidate "$CR_FRESH" "$CR_FRESH_OID" && clean_reset_drop_candidate "$CR_VERIFY" "$CR_VERIFY_OID" || return 1
  rm -- "$CR_JOURNAL" || return 1
  echo HANI_CLEAN_RESET_ROLLBACK_ORIGINAL_OK
}
clean_reset_commit(){
  clean_reset_base "$@" && clean_reset_read_journal && [[ "$CR_PHASE" == SWAPPED ]] && clean_reset_backup_verified || return 1
  local before
  before=$(clean_reset_oid "$CR_OLD") || return 1
  [[ "$(clean_reset_oid hani_acceptance)" == "$CR_FRESH_OID" && ( "$before" == "$CR_OLD_OID" || -z "$before" ) && -z "$(clean_reset_oid "$CR_FRESH")" && -z "$(clean_reset_oid "$CR_VERIFY")" && "$(clean_reset_connections "$CR_OLD")" == 0 ]] || return 1
  # The controlled caller must have committed the healthy release first.
  [[ "$(cat "$CR_STATE/release.sha")" == "$CR_SHA" ]] || return 1
  if [[ -n "$before" ]]; then podman exec "$CR_DB" dropdb -U postgres "$CR_OLD" >/dev/null 2>>"$CR_LOG" || return 1; fi
  [[ -z "$(clean_reset_oid "$CR_OLD")" && "$(clean_reset_oid hani_acceptance)" == "$CR_FRESH_OID" ]] || return 1
  local marker="$CR_STATE/clean-reset-applied" tmp
  if [[ -e "$marker" || -L "$marker" ]]; then
    [[ -f "$marker" ]] && clean_reset_private "$marker" && [[ "$(cat "$marker")" == "$(printf '%s\n' HANI_CLEAN_RESET_V1 "$CR_SHA" "$CR_FRESH_OID" "${CR_BACKUP##*/}")" ]] || return 1
  else
    tmp=$(mktemp "$CR_STATE/.clean-reset-applied.XXXXXX") || return 1
    chmod 600 "$tmp" && printf '%s\n' HANI_CLEAN_RESET_V1 "$CR_SHA" "$CR_FRESH_OID" "${CR_BACKUP##*/}" > "$tmp" && mv -T -- "$tmp" "$marker" || return 1
  fi
  rm -- "$CR_JOURNAL" || return 1
  echo HANI_CLEAN_RESET_COMMITTED_OLD_DB_REMOVED_PRIVATE_BACKUP_RETAINED
}
