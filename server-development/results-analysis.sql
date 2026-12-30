-- Additive private manager-only evidence; no edits to official grades.
CREATE TABLE IF NOT EXISTS public.hani_results_analysis_uploads(
 id uuid PRIMARY KEY, school text NOT NULL, academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),semester smallint NOT NULL CHECK(semester IN (1,2)),
 period text NOT NULL CHECK(period IN ('one','two','semester','compare')),
 kind text NOT NULL DEFAULT 'source' CHECK(kind IN ('source','report')),
 original_name text NOT NULL CHECK(length(original_name) BETWEEN 1 AND 180),
 mime text NOT NULL CHECK(mime IN ('application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel')),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),content bytea NOT NULL CHECK(octet_length(content) BETWEEN 8 AND 10485760),
 reviewed_rows jsonb NOT NULL CHECK(jsonb_typeof(reviewed_rows)='array'),
 report_meta jsonb,
 reviewed_by text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='source' AND period<>'compare' AND report_meta IS NULL AND jsonb_array_length(reviewed_rows) BETWEEN 1 AND 1000) OR (kind='report' AND mime='application/pdf' AND jsonb_array_length(reviewed_rows)=0 AND report_meta IS NOT NULL AND jsonb_typeof(report_meta)='object')),
 UNIQUE(school,academic_year,semester,period,kind,sha256)
);
CREATE INDEX IF NOT EXISTS hani_results_analysis_scope ON public.hani_results_analysis_uploads(school,academic_year,semester,period);
REVOKE ALL ON public.hani_results_analysis_uploads FROM PUBLIC;
