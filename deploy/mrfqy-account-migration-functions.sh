# Source only from the rootless synthetic staging updater, after its scope checks.
# No credentials or row contents are emitted; all checks fail closed.
account_query(){ podman exec "$db" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$1" -Atqc "$2"; }
account_schema_ready(){
  [[ "$(account_query "$1" "SELECT to_regclass('public.hani_account_recovery_codes') IS NOT NULL AND to_regclass('public.hani_account_recovery_rate') IS NOT NULL AND to_regclass('public.hani_sign_accounts_login_key_unique') IS NOT NULL AND (SELECT count(*) FROM pg_trigger WHERE tgname IN ('hani_recovery_credential_updated','hani_recovery_credential_deleted','hani_recovery_account_disabled') AND NOT tgisinternal)=3 AND has_column_privilege('hani','hani_sign_accounts','login_name','UPDATE') AND has_table_privilege('hani','hani_account_recovery_codes','SELECT') AND has_table_privilege('hani','hani_account_recovery_codes','INSERT') AND has_table_privilege('hani','hani_account_recovery_codes','DELETE') AND has_table_privilege('hani','hani_account_recovery_rate','SELECT') AND has_table_privilege('hani','hani_account_recovery_rate','INSERT') AND has_table_privilege('hani','hani_account_recovery_rate','UPDATE')")" == t ]]
}
account_apply(){
  local database="$1" f
  # Three reviewed files use explicit transactions. Strip only their boundary
  # lines and execute as ONE transaction with all required grants.
  {
    for f in account-recovery account-login-name account-recovery-rate; do
      sed '/^BEGIN;$/d; /^COMMIT;$/d' "server-development/$f.sql"
    done
    printf '%s\n' 'GRANT SELECT, UPDATE(login_name) ON public.hani_sign_accounts TO hani;' 'GRANT SELECT, INSERT, DELETE ON public.hani_account_recovery_codes TO hani;' 'GRANT SELECT, INSERT, UPDATE ON public.hani_account_recovery_rate TO hani;'
  } | podman exec -i "$db" psql -X -1 -v ON_ERROR_STOP=1 -U postgres -d "$database" -f - >/dev/null
  account_schema_ready "$database"
}
account_old_digest(){
  local database="$1" table="$2"
  if [[ "$table" == hani_sign_accounts ]]; then
    # Retain pre-migration row_to_json field ordering, excluding only newly
    # appended nullable login_name. No pre-existing account field is ignored.
    account_query "$database" "SELECT (to_json(t)::jsonb - 'login_name')::text FROM public.hani_sign_accounts t ORDER BY (to_json(t)::jsonb - 'login_name')::text" | sha256sum | cut -d' ' -f1
  else
    account_query "$database" "SELECT row_to_json(t)::text FROM public.$table t ORDER BY row_to_json(t)::text" | sha256sum | cut -d' ' -f1
  fi
}
