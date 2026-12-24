-- Additive central daily attendance archive; no updates to prior records.
CREATE TABLE IF NOT EXISTS hani_student_day_archive(
 school text NOT NULL, day date NOT NULL, revision integer NOT NULL CHECK(revision>0),
 snapshot jsonb NOT NULL, pdf bytea NOT NULL CHECK(octet_length(pdf)>0),
 byte_digest text NOT NULL CHECK(byte_digest ~ '^[0-9a-f]{64}$'),
 closed_by text NOT NULL REFERENCES hani_sign_accounts(id),
 closed_at timestamptz NOT NULL DEFAULT now(), reopened_at timestamptz,
 reopened_by text REFERENCES hani_sign_accounts(id),
 PRIMARY KEY(school,day,revision),
 CHECK((reopened_at IS NULL)=(reopened_by IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS hani_student_day_archive_current ON hani_student_day_archive(school,day) WHERE reopened_at IS NULL;
REVOKE ALL ON hani_student_day_archive FROM PUBLIC;
