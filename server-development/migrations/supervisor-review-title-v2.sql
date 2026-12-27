-- Additive supervisor-review title, no backfill and no rewrite of evidence.
-- Legacy rows retain their exact review_digest. New rows hash declared_title.
ALTER TABLE public.hani_sign_supervisor_reviews
 ADD COLUMN IF NOT EXISTS declared_title text
 CHECK(declared_title IS NULL OR length(declared_title) BETWEEN 1 AND 70);
