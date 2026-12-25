-- Additive private manager identity preferences; never part of the school stage snapshot.
CREATE TABLE IF NOT EXISTS public.hani_manager_identity (
  account text PRIMARY KEY REFERENCES public.hani_sign_accounts(id) ON DELETE CASCADE,
  school text NOT NULL,
  revision integer NOT NULL CHECK(revision>0),
  signature jsonb CHECK(signature IS NULL OR jsonb_typeof(signature)='object'),
  stamp_png bytea CHECK(stamp_png IS NULL OR octet_length(stamp_png) BETWEEN 45 AND 320000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.hani_manager_identity FROM PUBLIC;
