-- Additive, review-only; never resets portfolios or mutates original evidence.
-- Apply only via separately reviewed migration with runtime role grants.
CREATE TABLE IF NOT EXISTS public.hani_portfolio_evidence_choices(
 school text NOT NULL, owner text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'), semester smallint NOT NULL CHECK(semester IN (1,2)),
 source_key text NOT NULL CHECK(source_key ~ '^[0-9a-f]{64}$'),
 action text NOT NULL CHECK(action IN ('include','exclude')), pages smallint[] DEFAULT NULL,
 changed_at timestamptz NOT NULL DEFAULT now(),
 CHECK(pages IS NULL OR (cardinality(pages) BETWEEN 1 AND 3 AND 0 < ALL(pages))),
 CHECK(action='include' OR pages IS NULL),
 PRIMARY KEY(school,owner,academic_year,semester,source_key)
);
CREATE TABLE IF NOT EXISTS public.hani_portfolio_evidence_choice_audit(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 school text NOT NULL, owner text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'), semester smallint NOT NULL CHECK(semester IN (1,2)),
 source_key text NOT NULL CHECK(source_key ~ '^[0-9a-f]{64}$'),
 action text NOT NULL CHECK(action IN ('include','exclude')), pages smallint[],
 changed_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.hani_portfolio_evidence_choices FROM PUBLIC;
REVOKE ALL ON public.hani_portfolio_evidence_choice_audit FROM PUBLIC;
