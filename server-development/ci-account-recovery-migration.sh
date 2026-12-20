#!/usr/bin/env bash
# Destructive commands must never target a real or pre-existing database.
set -euo pipefail
umask 077
fixture='postgresql://recovery_test:synthetic_only@127.0.0.1:5432/hani_recovery'
[[ "${GITHUB_ACTIONS:-}" == true && "${HANI_RECOVERY_DB:-}" == "$fixture" ]] || { echo 'Disposable local CI database required' >&2; exit 2; }
[[ "${GITHUB_RUN_ID:-}" =~ ^[0-9]+$ && "${GITHUB_RUN_ATTEMPT:-}" =~ ^[0-9]+$ ]] || exit 2
restore_name="hani_recovery_restore_${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}"
restore_dsn="${fixture%/*}/$restore_name"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT

query(){ local db="$1"; shift; psql -X -v ON_ERROR_STOP=1 -Atq "$db" "$@"; }
schema(){ query "$fixture" -f "server-development/$1.sql"; }
digest_rows(){
 query "$1" -c "
  SELECT 'account', id, school, role, active FROM public.hani_sign_accounts ORDER BY id;
  SELECT 'record',id,school,version,state FROM public.hani_sign_records ORDER BY id;
  SELECT 'audit',record,school,actor,action,version FROM public.hani_sign_audit ORDER BY id;
  SELECT 'credential',account,salt,secret_hash,failures FROM public.hani_sign_credentials ORDER BY account;
 " | sha256sum | cut -d' ' -f1
}
no_new_schema(){
 [[ "$(query "$1" -c "SELECT to_regclass('public.hani_account_recovery_codes') IS NULL AND to_regclass('public.hani_account_recovery_rate') IS NULL AND NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hani_sign_accounts' AND column_name='login_name')")" == t ]]
}
[[ "$(query "$fixture" -c "SELECT current_database()='hani_recovery' AND to_regclass('public.hani_sign_accounts') IS NULL")" == t ]]
for f in schema sessions student-schema; do schema "$f"; done
query "$fixture" <<'SQL'
INSERT INTO public.hani_sign_accounts(id,school,role) VALUES('migration-existing','migration-school','teacher');
INSERT INTO public.hani_sign_records(id,school,version,state) VALUES
('migration-test-record','migration-school',1,'{"id":"migration-test-record","school":"migration-school","version":1,"scope":"synthetic"}');
INSERT INTO public.hani_sign_audit(record,school,actor,action,version) VALUES
('migration-test-record','migration-school','migration-existing','create',1);
SQL
node <<'JS'
const {Pool}=require('pg');
const {sessions}=require('./server-development/sequential-http.cjs');
const p=new Pool({connectionString:process.env.HANI_RECOVERY_DB});
(async()=>{try{await sessions(p).provision('migration-existing','FixturePasswordOnly')}
finally{await p.end()}})().catch(()=>{console.error('Synthetic fixture provisioning failed');process.exitCode=1});
JS
baseline="$(digest_rows "$fixture")"
no_new_schema "$fixture"
pg_dump --format=custom --no-owner --no-privileges --file="$scratch/before.dump" "$fixture"
test -s "$scratch/before.dump"
pg_restore --list "$scratch/before.dump" > "$scratch/catalog.txt"
grep -q 'TABLE DATA public hani_sign_credentials' "$scratch/catalog.txt"
# Create with a new run-specific name; never drop or overwrite another database.
createdb --maintenance-db="$fixture" "$restore_name"
pg_restore --single-transaction --exit-on-error --no-owner --no-privileges --dbname="$restore_dsn" "$scratch/before.dump"
[[ "$(digest_rows "$restore_dsn")" == "$baseline" ]]
no_new_schema "$restore_dsn"
echo HANI_ACCOUNT_PRE_UPGRADE_BACKUP_RESTORED

for pass in 1 2; do
 for f in account-recovery account-login-name account-recovery-rate; do schema "$f"; done
 [[ "$(digest_rows "$fixture")" == "$baseline" ]]
done
[[ "$(query "$fixture" -c "SELECT to_regclass('public.hani_account_recovery_codes') IS NOT NULL AND to_regclass('public.hani_account_recovery_rate') IS NOT NULL AND to_regclass('public.hani_sign_accounts_login_key_unique') IS NOT NULL")" == t ]]
[[ "$(digest_rows "$restore_dsn")" == "$baseline" ]]
no_new_schema "$restore_dsn"
echo HANI_ACCOUNT_MIGRATION_RECORDS_AND_LOGIN_PRESERVED

