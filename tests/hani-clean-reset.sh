#!/usr/bin/env bash
# Disposable GitHub-hosted runner / rootless Podman only. No real deployment.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "$(id -u)" != 0 && "$(podman info --format '{{.Host.Security.Rootless}}')" == true ]]
state="$HOME/.hani-mrfqy-staging"; db=hani-mrfqy-stage-db; app=hani-mrfqy-stage-app
[[ ! -e "$state" && ! -L "$state" ]] && ! podman container exists "$db" && ! podman container exists "$app"
trap 'podman rm -f "$app" "$db" >/dev/null 2>&1 || true; rm -rf -- "$state"' EXIT
mkdir -m 700 "$state" "$state/backups" "$state/update.fixture"
work="$state/update.fixture"
oldsha=1111111111111111111111111111111111111111
sha=2222222222222222222222222222222222222222
later=3333333333333333333333333333333333333333
printf '%s\n' "$oldsha" > "$state/release.sha"
printf '%s\n' HANI_PROJECT_OWNER_ACCOUNT=fixture-owner HANI_PROJECT_OWNER_SCHOOL=hani-acceptance-synthetic > "$state/app.env"
export HANI_STAGING_CONFIRM=INITIALIZE_SYNTHETIC_MRFQY_ONLY HANI_CLEAN_RESET_CONFIRM=RESET_EXCLUSIVE_SYNTHETIC_OWNER_ONLY
podman run -d --name "$db" -e POSTGRES_PASSWORD=ci-synthetic-fixture-only docker.io/library/postgres:16-alpine >/dev/null
podman create --name "$app" --entrypoint /bin/sh docker.io/library/postgres:16-alpine -c 'sleep 600' >/dev/null
for i in $(seq 1 60); do podman exec "$db" pg_isready -U postgres -d postgres >/dev/null 2>&1 && break; sleep 1; done
sql(){ podman exec "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$1" -Atqc "$2"; }
oid(){ sql postgres "SELECT oid FROM pg_database WHERE datname='$1'"; }
sql postgres "CREATE ROLE hani LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;"
sql postgres "CREATE DATABASE hani_acceptance OWNER hani;"
sql postgres "REVOKE TEMPORARY ON DATABASE hani_acceptance FROM PUBLIC; ALTER DATABASE hani_acceptance SET timezone='UTC';"
{ printf '%s\n' 'SET ROLE hani;'; cat server-development/schema.sql server-development/sessions.sql server-development/account-recovery.sql server-development/academic-terms.sql server-development/legacy-stage.sql; } | podman exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -f - >/dev/null
podman exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -f - < server-development/migrations/project-owner-grant.sql >/dev/null
podman exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -f - < server-development/director-portfolio.sql >/dev/null
podman exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d hani_acceptance -f - >/dev/null <<'SQL'
ALTER TABLE hani_sign_accounts ADD COLUMN login_name text;
GRANT SELECT,INSERT,UPDATE ON hani_academic_terms TO hani;
REVOKE DELETE,TRUNCATE ON hani_academic_terms FROM hani;
CREATE TABLE hani_fixture_history(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,school text NOT NULL,content text NOT NULL);
REVOKE ALL ON hani_fixture_history FROM PUBLIC;
GRANT SELECT ON hani_fixture_history TO hani;
GRANT SELECT,INSERT ON hani_director_portfolio_evidence TO hani;
INSERT INTO hani_sign_accounts(id,school,role,login_name) VALUES
 ('fixture-owner','hani-acceptance-synthetic','manager','fixture-owner-login'),
 ('acceptance-manager','hani-acceptance-synthetic','manager','old-manager'),
 ('fixture-teacher','hani-acceptance-synthetic','teacher','old-teacher'),
 ('fixture-student','hani-acceptance-synthetic','student','old-pupil');
INSERT INTO hani_director_portfolio_evidence(id,school,director,school_year,academic_year,semester,category,subcategory,title,name,mime,sha256,content) VALUES('00000000-0000-4000-8000-000000000001','hani-acceptance-synthetic','fixture-owner','2000-2001','1400',1,1,1,'fixture witness','fixture.pdf','application/pdf',repeat('a',64),decode('25504446','hex'));
INSERT INTO hani_sign_credentials(account,salt,secret_hash,failures,blocked_until) VALUES
 ('fixture-owner','synthetic-owner-salt','synthetic-owner-hash',2,'2027-01-01T00:00:00Z'),
 ('fixture-teacher','synthetic-teacher-salt','synthetic-teacher-hash',0,null);
INSERT INTO hani_project_owner_grant(singleton,account,school,enabled) VALUES(true,'fixture-owner','hani-acceptance-synthetic',true);
INSERT INTO hani_sign_sessions(token_hash,account,expires) VALUES('stale-token','fixture-owner',now()+interval '1 year');
INSERT INTO hani_account_recovery_codes(digest,account,expires_at) VALUES(repeat('a',64),'fixture-owner',now()+interval '1 year');
INSERT INTO hani_academic_terms(school,academic_year,semester,from_day,to_day,revision,reviewed_by) VALUES
 ('hani-acceptance-synthetic','1400',1,'2000-01-01','2000-02-01',3,'fixture-owner'),
 ('hani-acceptance-synthetic','1400',2,'2000-03-01','2000-04-01',1,'fixture-owner');
INSERT INTO hani_sign_records(id,school,version,state) VALUES('fixture-old','hani-acceptance-synthetic',1,'{"id":"fixture-old","school":"hani-acceptance-synthetic","version":1}');
INSERT INTO hani_sign_audit(record,school,actor,action,version) VALUES('fixture-old','hani-acceptance-synthetic','fixture-owner','fixture',1);
INSERT INTO hani_sign_pdf_archive(record,version,approval_digest,byte_digest,pdf) VALUES('fixture-old',1,'a','b',decode('25504446','hex'));
INSERT INTO hani_fixture_history(school,content) VALUES('hani-acceptance-synthetic','old profile');
SQL
prior="$state/backups/before.dump"
podman exec "$db" pg_dump -U postgres -Fc --no-owner --no-acl hani_acceptance > "$prior"
sha256sum "$prior" > "$prior.sha256"
podman exec "$db" createdb -U postgres hani_fixture_restore
podman exec -i "$db" pg_restore -U postgres --no-owner --no-acl --exit-on-error -d hani_fixture_restore < "$prior" >/dev/null
[[ "$(sql hani_fixture_restore 'SELECT count(*) FROM hani_sign_records')" == 1 ]]; podman exec "$db" dropdb -U postgres hani_fixture_restore
source deploy/clean-reset-functions.sh
clean_reset_needed "$db" "$state" "$sha"
orig=$(oid hani_acceptance)
owner_before=$(sql hani_acceptance "SELECT row_to_json(t)::text FROM hani_sign_credentials t WHERE account='fixture-owner'" | sha256sum)
term_before=$(sql hani_acceptance "SELECT row_to_json(t)::text FROM hani_academic_terms t WHERE semester=1" | sha256sum)
db_acl(){ sql postgres "SELECT row(d.datdba,d.datcollate,d.datctype,x.grantor,x.grantee,x.privilege_type,x.is_grantable)::text FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) x WHERE d.datname='$1' ORDER BY x.grantor,x.grantee,x.privilege_type,x.is_grantable" | sha256sum; }
object_acl(){ sql "$1" "SELECT row(c.relname,c.relowner,x.grantor,x.grantee,x.privilege_type,x.is_grantable)::text FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x WHERE c.oid='hani_fixture_history'::regclass OR c.oid='hani_project_owner_grant'::regclass OR c.oid='hani_director_portfolio_evidence'::regclass ORDER BY c.relname,x.grantor,x.grantee,x.privilege_type,x.is_grantable" | sha256sum; }
db_acl_before=$(db_acl hani_acceptance)
object_acl_before=$(object_acl hani_acceptance)
old_state(){ [[ "$(sql hani_acceptance 'SELECT count(*) FROM hani_director_portfolio_evidence')" == 1 ]] && [[ "$(oid hani_acceptance)" == "$orig" && "$(sql hani_acceptance 'SELECT count(*) FROM hani_sign_accounts')" == 4 && "$(sql hani_acceptance 'SELECT count(*) FROM hani_sign_records')" == 1 && "$(sql hani_acceptance 'SELECT count(*) FROM hani_sign_sessions')" == 1 && "$(sql hani_acceptance 'SELECT count(*) FROM hani_academic_terms')" == 2 ]]; }
fresh_state(){
  [[ "$(sql "$1" 'SELECT count(*) FROM hani_director_portfolio_evidence')" == 0 ]] || return 1
  [[ "$(sql "$1" 'SELECT count(*) FROM hani_sign_accounts')" == 1 && "$(sql "$1" "SELECT id FROM hani_sign_accounts")" == fixture-owner && "$(sql "$1" 'SELECT count(*) FROM hani_sign_credentials')" == 1 && "$(sql "$1" 'SELECT count(*) FROM hani_project_owner_grant')" == 1 ]] || { echo FIXTURE_FRESH_ASSERTION_70_FAILED; return 1; }
  [[ "$(sql "$1" 'SELECT count(*) FROM hani_sign_records')" == 0 && "$(sql "$1" 'SELECT count(*) FROM hani_sign_sessions')" == 0 && "$(sql "$1" 'SELECT count(*) FROM hani_sign_pdf_archive')" == 0 && "$(sql "$1" 'SELECT count(*) FROM hani_fixture_history')" == 0 && "$(sql "$1" 'SELECT count(*) FROM hani_account_recovery_codes')" == 0 ]] || { echo FIXTURE_FRESH_ASSERTION_71_FAILED; return 1; }
  [[ "$(sql "$1" "SELECT row_to_json(t)::text FROM hani_sign_credentials t WHERE account='fixture-owner'" | sha256sum)" == "$owner_before" ]] || { echo FIXTURE_FRESH_ASSERTION_72_FAILED; return 1; }
  [[ "$(sql "$1" 'SELECT count(*) FROM hani_academic_terms')" == 1 && "$(sql "$1" 'SELECT row_to_json(t)::text FROM hani_academic_terms t WHERE semester=1' | sha256sum)" == "$term_before" ]] || { echo FIXTURE_FRESH_ASSERTION_73_FAILED; return 1; }
  [[ "$(db_acl "$1")" == "$db_acl_before" ]] || { echo FIXTURE_DB_ACL_MISMATCH; return 1; }
  [[ "$(object_acl "$1")" == "$object_acl_before" ]] || { echo FIXTURE_OBJECT_ACL_MISMATCH; return 1; }
  [[ "$(sql "$1" 'SELECT is_called FROM hani_fixture_history_id_seq')" == f ]] || { echo FIXTURE_FRESH_ASSERTION_76_FAILED; return 1; }
}
# Reject running app and another school's rows before creating a journal.
podman start "$app" >/dev/null
if clean_reset_prepare "$db" "$state" "$work" "$prior" "$sha"; then exit 1; fi
podman stop --time 1 "$app" >/dev/null
sql hani_acceptance "INSERT INTO hani_fixture_history(school,content) VALUES('another-school','guard test')"
if clean_reset_prepare "$db" "$state" "$work" "$prior" "$sha"; then exit 1; fi
[[ ! -e "$state/clean-reset.journal" ]]; sql hani_acceptance "DELETE FROM hani_fixture_history WHERE school='another-school'"
# Prepare never changes the old DB; swap exposes owner-only zero origin.
clean_reset_prepare "$db" "$state" "$work" "$prior" "$sha" || { echo 'Prepare failed in synthetic fixture' >&2; if [[ -n "${CR_LOG:-}" && -f "$CR_LOG" ]]; then grep -E '^(ERROR|pg_restore: error|RuntimeError|AssertionError|Traceback)' "$CR_LOG" | sed -E 's/(synthetic-[a-z-]+-(salt|hash)|fixture-owner-login|stale-token)/[fixture-redacted]/g' >&2 || true; fi; if [[ -n "${CR_BACKUP:-}" && -f "$CR_BACKUP/schema.sql" ]]; then grep -E '^(CREATE DATABASE|ALTER DATABASE|\\connect|-- Name: .*Type: DATABASE)' "$CR_BACKUP/schema.sql" >&2 || true; fi; if [[ -f "$work/old.normal" && -f "$work/fresh.normal" ]]; then diff -u "$work/old.normal" "$work/fresh.normal" | grep -E '^(@@|[-+]-- Name:|[-+]ALTER DATABASE|[-+]GRANT |[-+]REVOKE )' | head -80 >&2 || true; fi; exit 1; }
old_state || { echo FIXTURE_OLD_STATE_MISMATCH; exit 1; }
fresh_state "$CR_FRESH" || { echo FIXTURE_FRESH_STATE_MISMATCH; exit 1; }
[[ "$(oid "$CR_FRESH")" == "$CR_FRESH_OID" ]]
echo HANI_CLEAN_RESET_FIXTURE_ORIGIN_AND_ACL_CONFIRMED
# Verify frozen-source digest rejects any post-prepare write.
sql hani_acceptance "INSERT INTO hani_fixture_history(school,content) VALUES('hani-acceptance-synthetic','post-prepare mutation')"
if clean_reset_swap "$db" "$state" "$sha"; then exit 1; fi
[[ "$(oid hani_acceptance)" == "$orig" ]]
sql hani_acceptance "DELETE FROM hani_fixture_history WHERE content='post-prepare mutation'"
# Simulate an interrupted non-atomic first rename, then recover the same DB OID.
sql postgres "ALTER DATABASE hani_acceptance RENAME TO $CR_OLD"
clean_reset_rollback "$db" "$state" "$sha"; old_state
clean_reset_prepare "$db" "$state" "$work" "$prior" "$sha"
clean_reset_swap "$db" "$state" "$sha" || { echo FIXTURE_SWAP_FAILED; grep -E '^(ERROR|FATAL)' "$CR_LOG" >&2 || true; exit 1; }; fresh_state hani_acceptance; [[ "$(oid "$CR_OLD")" == "$orig" ]]
# Simulate a user write after the replacement becomes reachable, then a
# crash between successful DB transaction and journal phase write.
sql hani_acceptance "INSERT INTO hani_fixture_history(school,content) VALUES('hani-acceptance-synthetic','fresh-write-before-failed-probe')"
sed -i '2s/SWAPPED/PREPARED/' "$state/clean-reset.journal"
clean_reset_rollback "$db" "$state" "$sha"; old_state
[[ -f "$state/clean-reset.journal" && "$(sed -n '2p' "$state/clean-reset.journal")" == RETAINED && ! -e "$state/clean-reset-applied" ]]
[[ "$(sql "$CR_FRESH" "SELECT count(*) FROM hani_fixture_history WHERE content='fresh-write-before-failed-probe'")" == 1 ]]
if clean_reset_needed "$db" "$state" "$sha"; then exit 1; else [[ $? == 2 ]]; fi
clean_reset_rollback "$db" "$state" "$sha"; [[ "$(oid "$CR_FRESH")" == "$CR_FRESH_OID" ]]
# Explicit fixture-only manual review of the retained database, never a
# production automated deletion. Continue the disposable test on the original.
podman exec "$db" dropdb -U postgres "$CR_FRESH"
rm -- "$state/clean-reset.journal"
clean_reset_needed "$db" "$state" "$sha"
# Rehearse exact retry and final one-time commit. Do not allow early deletion.
clean_reset_prepare "$db" "$state" "$work" "$prior" "$sha"
clean_reset_swap "$db" "$state" "$sha"
if clean_reset_commit "$db" "$state" "$sha"; then exit 1; fi
[[ "$(oid "$CR_OLD")" == "$orig" ]]; fresh_state hani_acceptance
printf '%s\n' "$sha" > "$state/release.sha"
clean_reset_commit "$db" "$state" "$sha"
[[ -z "$(oid "$CR_OLD")" && -f "$state/clean-reset-applied" && ! -e "$state/clean-reset.journal" ]]
(cd "$CR_BACKUP"; sha256sum -c SHA256SUMS >/dev/null)
fresh_state hani_acceptance
# A future release must keep newly created work, never reset a second time.
sql hani_acceptance "INSERT INTO hani_fixture_history(school,content) VALUES('hani-acceptance-synthetic','post-reset new work')"
if clean_reset_needed "$db" "$state" "$later"; then exit 1; else [[ $? == 1 ]]; fi
if clean_reset_prepare "$db" "$state" "$work" "$prior" "$later"; then exit 1; fi
[[ "$(sql hani_acceptance 'SELECT count(*) FROM hani_fixture_history')" == 1 ]]
echo HANI_CLEAN_RESET_PREPARE_ACL_ZERO_ROLLBACK_RETRY_AND_ONE_TIME_PASS
