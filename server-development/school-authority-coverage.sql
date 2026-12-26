-- Additive link for temporary coverage. Existing grant rows and receipts remain immutable.
ALTER TABLE public.hani_school_authority_grants ADD COLUMN IF NOT EXISTS replacement_for uuid;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.hani_school_authority_grants'::regclass AND conname='hani_authority_replacement_parent') THEN
  ALTER TABLE public.hani_school_authority_grants ADD CONSTRAINT hani_authority_replacement_parent FOREIGN KEY(replacement_for) REFERENCES public.hani_school_authority_grants(id);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.hani_school_authority_grants'::regclass AND conname='hani_authority_replacement_not_self') THEN
  ALTER TABLE public.hani_school_authority_grants ADD CONSTRAINT hani_authority_replacement_not_self CHECK(replacement_for IS NULL OR replacement_for<>id);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS hani_authority_replacement ON public.hani_school_authority_grants(replacement_for) WHERE replacement_for IS NOT NULL;
