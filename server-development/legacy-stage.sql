-- Explicit staging migration; apply only in isolated development after review.
CREATE TABLE IF NOT EXISTS hani_legacy_stage(
 school text PRIMARY KEY,
 revision integer NOT NULL CHECK(revision>0),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON hani_legacy_stage FROM PUBLIC;
