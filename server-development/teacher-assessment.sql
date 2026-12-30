-- V5.70 candidate, private append-only assessment events and immutable artifacts.
-- No official grade, account, attendance or Noor records are modified.
CREATE TABLE IF NOT EXISTS public.hani_teacher_assessment_events(
 event_id uuid PRIMARY KEY,record_id uuid NOT NULL,revision integer NOT NULL CHECK(revision BETWEEN 1 AND 100),
 school text NOT NULL,academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),semester smallint NOT NULL CHECK(semester IN (1,2)),
 teacher text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 grade smallint NOT NULL CHECK(grade BETWEEN 1 AND 6),section text NOT NULL CHECK(length(section) BETWEEN 1 AND 100),subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 150),
 record_kind text NOT NULL CHECK(record_kind IN ('source','assessment','measurement','skill','plan')),
 event_kind text NOT NULL CHECK(event_kind IN ('create','review','correction','session')),
 actor text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 input_sha256 text NOT NULL CHECK(input_sha256 ~ '^[a-f0-9]{64}$'),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school,academic_year,semester,record_id,revision)
);
CREATE INDEX IF NOT EXISTS hani_teacher_assessment_scope ON public.hani_teacher_assessment_events(school,academic_year,semester,teacher,record_kind,record_id,revision);
CREATE TABLE IF NOT EXISTS public.hani_teacher_assessment_artifacts(
 school text NOT NULL,academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),semester smallint NOT NULL CHECK(semester IN (1,2)),
 assessment uuid NOT NULL,variant text NOT NULL CHECK(length(variant) BETWEEN 1 AND 16),
 kind text NOT NULL CHECK(kind IN ('student-pdf','key-pdf','student-docx','key-docx')),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),content bytea NOT NULL CHECK(octet_length(content) BETWEEN 8 AND 10485760),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,academic_year,semester,assessment,variant,kind)
);
REVOKE ALL ON public.hani_teacher_assessment_events,public.hani_teacher_assessment_artifacts FROM PUBLIC;
