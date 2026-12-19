-- Isolated N07–N09 reviewed evidence migration; never applied automatically to VPS.
CREATE TABLE hani_staff_evidence (
 school text NOT NULL,
 id text NOT NULL CHECK(id ~ '^evidence-[a-f0-9]{64}$'),
 source_type text NOT NULL CHECK(source_type IN ('fares','paper','calendar','manual')),
 teacher text REFERENCES hani_sign_accounts(id),
 from_day date NOT NULL,
 to_day date NOT NULL CHECK(to_day>=from_day AND to_day-from_day<=366),
 details jsonb NOT NULL CHECK(jsonb_typeof(details)='object'),
 file_digest text NOT NULL CHECK(file_digest ~ '^[a-f0-9]{64}$'),
 media_type text NOT NULL CHECK(media_type IN ('image/png','image/jpeg','application/pdf')),
 source_bytes bytea NOT NULL CHECK(octet_length(source_bytes) BETWEEN 8 AND 5242880),
 created_by text NOT NULL REFERENCES hani_sign_accounts(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','reviewed','rejected','revoked')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>=1),
 reviewed_by text REFERENCES hani_sign_accounts(id),
 reviewed_at timestamptz,
 CHECK((source_type='calendar' AND teacher IS NULL) OR (source_type<>'calendar' AND teacher IS NOT NULL)),
 CHECK(source_type<>'paper' OR from_day=to_day),
 CHECK((state='draft' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (state<>'draft' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
 PRIMARY KEY(school,id)
);
CREATE INDEX hani_staff_evidence_scope_day ON hani_staff_evidence(school,from_day,to_day,state);
CREATE TABLE hani_staff_evidence_audit (
 audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 school text NOT NULL,
 evidence text NOT NULL,
 actor text NOT NULL REFERENCES hani_sign_accounts(id),
 action text NOT NULL CHECK(action IN ('create','review','reject','revoke')),
 revision integer NOT NULL CHECK(revision>=1),
 reason text NOT NULL CHECK(length(reason)<=500),
 at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school,evidence,revision),
 FOREIGN KEY(school,evidence) REFERENCES hani_staff_evidence(school,id)
);
REVOKE ALL ON hani_staff_evidence,hani_staff_evidence_audit FROM PUBLIC;
