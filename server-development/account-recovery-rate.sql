-- Bounded per-action counters. No account names, addresses or proof material.
BEGIN;
CREATE TABLE IF NOT EXISTS public.hani_account_recovery_rate (
  action text PRIMARY KEY CHECK (action IN ('enroll','recover','username')),
  started_at timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 120)
);
COMMIT;

