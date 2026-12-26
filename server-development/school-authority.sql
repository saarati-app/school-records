-- Isolated authority foundation; NOT wired to existing endpoints or production migrations.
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
