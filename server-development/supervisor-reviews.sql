-- Separate append-only review evidence. Never changes a signed record or its PDF.
CREATE TABLE IF NOT EXISTS hani_sign_supervisor_reviews (
 id uuid PRIMARY KEY,
 record text NOT NULL REFERENCES hani_sign_records(id),
 school text NOT NULL,
 version integer NOT NULL CHECK(version > 0),
 actor text NOT NULL REFERENCES hani_sign_accounts(id),
 declared_name text NOT NULL CHECK(length(declared_name) BETWEEN 1 AND 120),
 declared_name_key text NOT NULL,
 record_title text NOT NULL,
 ink jsonb NOT NULL,
 reviewed_at timestamptz NOT NULL,
 document_digest text NOT NULL CHECK(document_digest ~ '^[a-f0-9]{64}$'),
 archive_digest text CHECK(archive_digest ~ '^[a-f0-9]{64}$'),
 review_digest text NOT NULL CHECK(review_digest ~ '^[a-f0-9]{64}$'),
 UNIQUE(record,version,actor,declared_name_key)
);
CREATE INDEX IF NOT EXISTS hani_supervisor_review_record_idx ON hani_sign_supervisor_reviews(school,record,version);
REVOKE ALL ON hani_sign_supervisor_reviews FROM PUBLIC;
