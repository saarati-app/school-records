-- Additive exam-control tables; no copy of existing roster or signed records.
CREATE TABLE IF NOT EXISTS public.hani_exam_control_schedules(
 school text NOT NULL,
 academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),
 semester smallint NOT NULL CHECK(semester IN (1,2)),
 round text NOT NULL CHECK(round IN ('first','alternate','second') AND (round<>'second' OR semester=2)),
 source_name text NOT NULL CHECK(length(source_name) BETWEEN 1 AND 180),
 source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[a-f0-9]{64}$'),
 source_pdf bytea NOT NULL CHECK(octet_length(source_pdf) BETWEEN 8 AND 10485760),
 parsed_rows jsonb NOT NULL CHECK(jsonb_typeof(parsed_rows)='array' AND jsonb_array_length(parsed_rows)>0),
 parser_version integer NOT NULL CHECK(parser_version>0),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 approved_by text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 approved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,academic_year,semester,round)
);
REVOKE ALL ON public.hani_exam_control_schedules FROM PUBLIC;
CREATE TABLE IF NOT EXISTS public.hani_exam_control_setup(
 school text NOT NULL,
 academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),
 semester smallint NOT NULL CHECK(semester IN (1,2)),
 round text NOT NULL CHECK(round IN ('first','alternate','second') AND (round<>'second' OR semester=2)),
 schedule_revision integer NOT NULL CHECK(schedule_revision>0),
 configuration jsonb NOT NULL CHECK(jsonb_typeof(configuration)='object'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 approved_by text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 approved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,academic_year,semester,round),
 FOREIGN KEY(school,academic_year,semester,round)
 REFERENCES public.hani_exam_control_schedules(school,academic_year,semester,round) ON DELETE RESTRICT
);
REVOKE ALL ON public.hani_exam_control_setup FROM PUBLIC;

-- Confidential exam question PDF submission history. One immutable content
-- revision per assigned local model; only manager review columns change.
CREATE TABLE IF NOT EXISTS public.hani_exam_question_files(
 school text NOT NULL,
 academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),
 semester smallint NOT NULL CHECK(semester IN (1,2)),
 record text NOT NULL REFERENCES public.hani_sign_records(id) ON DELETE RESTRICT,
 task_code text NOT NULL CHECK(task_code ~ '^question:[a-f0-9]{64}$'),
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 20),
 original_name text NOT NULL CHECK(length(original_name) BETWEEN 5 AND 180),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 8 AND 10485760),
 uploaded_by text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 uploaded_at timestamptz NOT NULL DEFAULT now(),
 decision text NOT NULL DEFAULT 'pending' CHECK(decision IN ('pending','accepted','rejected')),
 reviewed_by text REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 reviewed_at timestamptz,
 review_note text,
 CHECK((decision='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL) OR (decision<>'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_note IS NOT NULL)),
 PRIMARY KEY(school,academic_year,semester,record,task_code,revision)
);
REVOKE ALL ON public.hani_exam_question_files FROM PUBLIC;
