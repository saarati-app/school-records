-- Append-only optional principal review of an already approved responsibility record.
CREATE TABLE IF NOT EXISTS hani_authority_reviews (
 id uuid PRIMARY KEY,
 school text NOT NULL,
 source_kind text NOT NULL CHECK(source_kind IN ('record','student-day')),
 source_key text NOT NULL CHECK(length(source_key) BETWEEN 1 AND 180),
 source_version integer NOT NULL CHECK(source_version>0),
 source_digest text NOT NULL CHECK(source_digest ~ '^[a-f0-9]{64}$'),
 academic_year text NOT NULL,
 semester smallint NOT NULL CHECK(semester IN (1,2)),
 grant_id uuid NOT NULL REFERENCES hani_school_authority_grants(id),
 reviewed_by text NOT NULL REFERENCES hani_sign_accounts(id),
 snapshot jsonb NOT NULL,
 pdf bytea NOT NULL CHECK(octet_length(pdf)>0),
 byte_digest text NOT NULL CHECK(byte_digest ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(school,source_kind,source_key,source_version),
 FOREIGN KEY(school,academic_year,semester) REFERENCES hani_academic_terms(school,academic_year,semester)
);
REVOKE ALL ON hani_authority_reviews FROM PUBLIC;
