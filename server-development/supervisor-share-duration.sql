-- Reviewed additive metadata for shared QR credentials only. Apply before app.
-- Existing QR credentials remain unchanged (NULL metadata means legacy grant).
BEGIN;
ALTER TABLE public.hani_sign_credentials ADD COLUMN shared_issued_at timestamptz,
 ADD COLUMN shared_expires_at timestamptz, ADD COLUMN shared_duration smallint;
ALTER TABLE public.hani_sign_credentials ADD CONSTRAINT hani_shared_supervisor_duration_check CHECK ((
 (shared_issued_at IS NULL AND shared_expires_at IS NULL AND shared_duration IS NULL)
 OR (account ~ '^supervisor-shared-[a-f0-9]{24}$' AND shared_issued_at IS NOT NULL AND shared_duration IN (0,1,2,3,24)
 AND ((shared_duration=0 AND shared_expires_at IS NULL) OR (shared_duration>0 AND shared_expires_at=shared_issued_at+shared_duration*interval '1 hour')))
) IS TRUE);
COMMIT;
