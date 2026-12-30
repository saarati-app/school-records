-- Private append-only remedial session evidence. No grade changes.
CREATE TABLE IF NOT EXISTS public.hani_remedial_evidence (
 id uuid PRIMARY KEY,
 school text NOT NULL,
 academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),
 semester smallint NOT NULL CHECK(semester IN (1,2)),
 teacher text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 student text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 plan uuid NOT NULL,
 session_revision integer NOT NULL CHECK(session_revision BETWEEN 1 AND 100),
 input_sha256 text NOT NULL CHECK(input_sha256 ~ '^[a-f0-9]{64}$'),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 pages smallint NOT NULL CHECK(pages BETWEEN 1 AND 3),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 8 AND 5242880),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(school,academic_year,semester,plan,session_revision)
 REFERENCES public.hani_teacher_assessment_events(school,academic_year,semester,record_id,revision) ON DELETE RESTRICT,
 UNIQUE(school,academic_year,semester,teacher,student,plan,session_revision)
);
REVOKE ALL ON public.hani_remedial_evidence FROM PUBLIC;
