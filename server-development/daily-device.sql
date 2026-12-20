-- Additive, synthetic pilot; application grants applied explicitly by migration.
CREATE TABLE public.hani_document_numbers (
 school text NOT NULL, reference text NOT NULL, number bigint NOT NULL CHECK(number>0),
 creator text NOT NULL REFERENCES public.hani_sign_accounts(id), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,reference), UNIQUE(school,number)
);
CREATE TABLE public.hani_push_keys (
 singleton boolean PRIMARY KEY CHECK(singleton), public_key text NOT NULL, private_key text NOT NULL
);
CREATE TABLE public.hani_push_devices (
 endpoint_hash text PRIMARY KEY CHECK(length(endpoint_hash)=64), account text NOT NULL REFERENCES public.hani_sign_accounts(id),
 school text NOT NULL, subscription jsonb NOT NULL, sent jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), next_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.hani_document_numbers,public.hani_push_keys,public.hani_push_devices FROM PUBLIC;
