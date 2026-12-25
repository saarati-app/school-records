-- Additive director portfolio: no change to teacher or signed records.
CREATE TABLE IF NOT EXISTS public.hani_director_portfolio_evidence(
 id uuid PRIMARY KEY, school text NOT NULL,
 director text NOT NULL REFERENCES public.hani_sign_accounts(id) ON DELETE RESTRICT,
 school_year text NOT NULL CHECK(school_year ~ '^[0-9]{4}-[0-9]{4}$'),
 academic_year text NOT NULL, semester integer NOT NULL CHECK(semester BETWEEN 1 AND 2),
 category integer NOT NULL CHECK(category BETWEEN 1 AND 19),
 subcategory integer NOT NULL CHECK(subcategory BETWEEN 1 AND 9),
 title text NOT NULL CHECK(length(title)<=160),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 180),
 mime text NOT NULL CHECK(mime IN ('image/png','image/jpeg','application/pdf')),
 sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 5242880),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hani_director_portfolio_scope ON public.hani_director_portfolio_evidence(school,director,school_year,category,subcategory,created_at);
REVOKE ALL ON public.hani_director_portfolio_evidence FROM PUBLIC;
