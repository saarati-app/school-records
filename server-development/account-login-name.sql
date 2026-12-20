-- Opt-in synthetic account login names. Existing record and role keys remain immutable.
BEGIN;
ALTER TABLE public.hani_sign_accounts
  ADD COLUMN IF NOT EXISTS login_name text
  CHECK (login_name IS NULL OR
         (login_name ~ '^[a-z0-9][a-z0-9._-]{2,63}$' AND login_name !~ '^[0-9]{10}$'));
-- Intentionally fail rather than choose between colliding legacy account IDs.
CREATE UNIQUE INDEX IF NOT EXISTS hani_sign_accounts_login_key_unique
ON public.hani_sign_accounts (lower(COALESCE(login_name,id) COLLATE "C"));
COMMIT;

