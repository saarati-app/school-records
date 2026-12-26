-- Additive link and immutable source fingerprints for temporary coverage.
-- Existing grant rows and receipts remain immutable; both new columns start NULL.
ALTER TABLE public.hani_school_authority_grants
 ADD COLUMN IF NOT EXISTS replacement_for uuid,
 ADD COLUMN IF NOT EXISTS replacement_absence_fingerprints text[];
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.hani_school_authority_grants'::regclass AND conname='hani_authority_replacement_parent') THEN
  ALTER TABLE public.hani_school_authority_grants ADD CONSTRAINT hani_authority_replacement_parent FOREIGN KEY(replacement_for) REFERENCES public.hani_school_authority_grants(id);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.hani_school_authority_grants'::regclass AND conname='hani_authority_replacement_not_self') THEN
  ALTER TABLE public.hani_school_authority_grants ADD CONSTRAINT hani_authority_replacement_not_self CHECK(replacement_for IS NULL OR replacement_for<>id);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.hani_school_authority_grants'::regclass AND conname='hani_authority_replacement_source') THEN
  ALTER TABLE public.hani_school_authority_grants ADD CONSTRAINT hani_authority_replacement_source CHECK(
   (replacement_for IS NULL AND replacement_absence_fingerprints IS NULL) OR
   (replacement_for IS NOT NULL AND replacement_absence_fingerprints IS NOT NULL
    AND array_ndims(replacement_absence_fingerprints)=1 AND cardinality(replacement_absence_fingerprints) BETWEEN 1 AND 366
    AND array_position(replacement_absence_fingerprints,NULL) IS NULL
    AND array_to_string(replacement_absence_fingerprints,',') ~ '^[a-f0-9]{64}(,[a-f0-9]{64})*$'));
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS hani_authority_replacement ON public.hani_school_authority_grants(replacement_for) WHERE replacement_for IS NOT NULL;
