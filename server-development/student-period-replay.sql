-- Optional additive migration; do not enable queue clients until applied and inspected.
CREATE TABLE hani_student_period_replay (
 school text NOT NULL,
 actor text NOT NULL,
 operation_key uuid NOT NULL,
 request_hash text NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,actor,operation_key)
);
REVOKE ALL ON hani_student_period_replay FROM PUBLIC;
