-- Explicit additive migration; synthetic staging only until separate production approval.
-- Run in a checked, backed-up target database, never during normal server startup.
BEGIN;
CREATE TABLE IF NOT EXISTS hani_project_owner_grant (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  account text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,
  school text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  granted_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON hani_project_owner_grant FROM PUBLIC;
-- In Mrfqy staging, execute as the private database administrator, not app role hani.
DO $grant$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='hani') THEN
  GRANT SELECT ON hani_project_owner_grant TO hani;
 END IF;
END $grant$;
COMMIT;
