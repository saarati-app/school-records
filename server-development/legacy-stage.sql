-- Explicit staging migration; apply only in isolated development after review.
CREATE TABLE IF NOT EXISTS hani_legacy_stage(
 school text PRIMARY KEY,
 revision integer NOT NULL CHECK(revision>0),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON hani_legacy_stage FROM PUBLIC;

-- Append-only copies of each new staging revision; no writes to live V6 records.
CREATE TABLE IF NOT EXISTS hani_legacy_stage_history(
 school text NOT NULL, revision integer NOT NULL CHECK(revision>0),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 updated_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,revision)
);
REVOKE ALL ON hani_legacy_stage_history FROM PUBLIC;
