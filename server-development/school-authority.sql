-- Additive, separately verified authority migration; immutable grant history and revoke-only update.
CREATE TABLE IF NOT EXISTS hani_school_authority_grants (
 id uuid PRIMARY KEY,
 school text NOT NULL,
 issuer text NOT NULL REFERENCES hani_sign_accounts(id),
 grantee text NOT NULL REFERENCES hani_sign_accounts(id),
 role_label text NOT NULL CHECK(length(role_label) BETWEEN 1 AND 150),
 mode text NOT NULL CHECK (mode IN ('acting','responsibility')),
 academic_year text NOT NULL,
 semester smallint NOT NULL CHECK (semester IN (1,2)),
 term_revision integer NOT NULL CHECK(term_revision>0),
 from_day date NOT NULL,
 to_day date NOT NULL CHECK(to_day>=from_day),
 scopes jsonb NOT NULL CHECK(jsonb_typeof(scopes)='array' AND jsonb_array_length(scopes) BETWEEN 1 AND 20),
 reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_at timestamptz,
 revoked_by text REFERENCES hani_sign_accounts(id),
 revision integer NOT NULL DEFAULT 1 CHECK(revision IN(1,2)),
 CHECK(issuer<>grantee),
 CHECK((revision=1 AND revoked_at IS NULL AND revoked_by IS NULL) OR (revision=2 AND revoked_at IS NOT NULL AND revoked_by=issuer)),
 FOREIGN KEY(school,academic_year,semester) REFERENCES hani_academic_terms(school,academic_year,semester)
);
CREATE INDEX IF NOT EXISTS hani_authority_grantee_term ON hani_school_authority_grants(school,grantee,academic_year,semester);
REVOKE ALL ON hani_school_authority_grants FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.hani_authority_revoke_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.revision<>1 OR NEW.revision<>2 OR OLD.revoked_at IS NOT NULL
   OR NEW.revoked_at IS NULL OR NEW.revoked_by<>OLD.issuer
   OR (to_jsonb(NEW)-ARRAY['revision','revoked_at','revoked_by']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['revision','revoked_at','revoked_by']) THEN
   RAISE EXCEPTION 'school authority grant immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.hani_authority_revoke_only() FROM PUBLIC;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.hani_school_authority_grants'::regclass AND tgname='hani_authority_revoke_only_guard') THEN
 CREATE TRIGGER hani_authority_revoke_only_guard BEFORE UPDATE ON public.hani_school_authority_grants FOR EACH ROW EXECUTE FUNCTION public.hani_authority_revoke_only();
 END IF;
END $$;
