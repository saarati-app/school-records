-- Additive, manager-only administrative reference archive. No original files are rewritten.
CREATE TABLE IF NOT EXISTS public.hani_administration_request_files(
 id uuid PRIMARY KEY, school text NOT NULL, academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'), semester smallint NOT NULL CHECK(semester IN (1,2)),
 original_name text NOT NULL CHECK(length(original_name) BETWEEN 1 AND 180), display_name text NOT NULL CHECK(length(display_name) BETWEEN 1 AND 180),
 mime text NOT NULL CHECK(mime IN ('application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel')),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'), content bytea NOT NULL CHECK(octet_length(content) BETWEEN 8 AND 10485760),
 uploaded_by text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT now(), revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 UNIQUE(school,academic_year,semester,sha256)
);
CREATE INDEX IF NOT EXISTS hani_administration_request_scope ON public.hani_administration_request_files(school,academic_year,semester,created_at DESC);
REVOKE ALL ON public.hani_administration_request_files FROM PUBLIC;
