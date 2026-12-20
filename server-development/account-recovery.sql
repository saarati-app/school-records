-- Additive schema for pre-enrolled offline recovery. No plaintext codes.
BEGIN;
CREATE TABLE IF NOT EXISTS hani_account_recovery_codes (
  digest text PRIMARY KEY CHECK (digest ~ '^[a-f0-9]{64}$'),
  account text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS hani_account_recovery_codes_account ON hani_account_recovery_codes(account);

-- All credential writers, including account administration and owner
-- activation, invalidate earlier offline codes in the same transaction.
CREATE OR REPLACE FUNCTION public.hani_clear_recovery_on_credential_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  DELETE FROM public.hani_account_recovery_codes WHERE account = OLD.account;
  RETURN NULL;
END
$$;
DROP TRIGGER IF EXISTS hani_recovery_credential_updated ON public.hani_sign_credentials;
CREATE TRIGGER hani_recovery_credential_updated
AFTER UPDATE OF secret_hash ON public.hani_sign_credentials
FOR EACH ROW WHEN (OLD.secret_hash IS DISTINCT FROM NEW.secret_hash)
EXECUTE FUNCTION public.hani_clear_recovery_on_credential_change();
DROP TRIGGER IF EXISTS hani_recovery_credential_deleted ON public.hani_sign_credentials;
CREATE TRIGGER hani_recovery_credential_deleted
AFTER DELETE ON public.hani_sign_credentials
FOR EACH ROW EXECUTE FUNCTION public.hani_clear_recovery_on_credential_change();

CREATE OR REPLACE FUNCTION public.hani_clear_recovery_on_account_disable()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  DELETE FROM public.hani_account_recovery_codes WHERE account = OLD.id;
  RETURN NULL;
END
$$;
DROP TRIGGER IF EXISTS hani_recovery_account_disabled ON public.hani_sign_accounts;
CREATE TRIGGER hani_recovery_account_disabled
AFTER UPDATE OF active ON public.hani_sign_accounts
FOR EACH ROW WHEN (OLD.active IS TRUE AND NEW.active IS FALSE)
EXECUTE FUNCTION public.hani_clear_recovery_on_account_disable();

COMMIT;

