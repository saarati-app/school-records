-- Reviewed school-specific semester boundaries. No guessed dates or data migration.
CREATE TABLE IF NOT EXISTS hani_academic_terms(
 school text NOT NULL, academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),
 semester smallint NOT NULL CHECK(semester IN (1,2)),
 from_day date NOT NULL, to_day date NOT NULL CHECK(to_day>=from_day AND to_day-from_day<=366),
 revision integer NOT NULL CHECK(revision>0),
 reviewed_by text NOT NULL REFERENCES hani_sign_accounts(id), reviewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,academic_year,semester)
);
CREATE INDEX IF NOT EXISTS hani_academic_terms_school_dates ON hani_academic_terms(school,from_day,to_day);
REVOKE ALL ON hani_academic_terms FROM PUBLIC;
