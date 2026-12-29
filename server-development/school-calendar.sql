-- Explicit staged migration. Existing reviewed evidence and signed records remain untouched.
CREATE TABLE IF NOT EXISTS hani_school_calendar_events (
 school text NOT NULL,id uuid NOT NULL,request_id uuid NOT NULL,request_digest text NOT NULL CHECK(request_digest ~ '^[a-f0-9]{64}$'),kind text NOT NULL CHECK(kind IN ('official','extended','weather','water','electricity','maintenance','other')),
 from_day date NOT NULL,to_day date NOT NULL CHECK(to_day>=from_day AND to_day-from_day<=366),
 reason text NOT NULL CHECK(length(reason) BETWEEN 1 AND 1000),decision_reference text NOT NULL DEFAULT '' CHECK(length(decision_reference)<=250),recipient text NOT NULL DEFAULT '' CHECK(length(recipient)<=250),nonworking boolean NOT NULL,day_mode text NOT NULL DEFAULT 'legacy-review',
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','active','revoked')),revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 created_by text NOT NULL REFERENCES hani_sign_accounts(id),created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,id),UNIQUE(school,request_id)
);
-- Existing prototype rows retain their original semantics and are explicitly marked for review.
ALTER TABLE hani_school_calendar_events ADD COLUMN IF NOT EXISTS day_mode text NOT NULL DEFAULT 'legacy-review';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='hani_school_calendar_events'::regclass AND conname='hani_calendar_day_mode_check') THEN
  ALTER TABLE hani_school_calendar_events ADD CONSTRAINT hani_calendar_day_mode_check CHECK(day_mode='legacy-review' OR (day_mode='holiday' AND nonworking AND kind IN ('official','extended')) OR (day_mode='remote' AND NOT nonworking AND kind IN ('weather','water','electricity','maintenance')) OR (day_mode='incident' AND NOT nonworking AND kind NOT IN ('official','extended')));
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS hani_school_calendar_event_days ON hani_school_calendar_events(school,from_day,to_day,state);
CREATE TABLE IF NOT EXISTS hani_school_calendar_files (
 school text NOT NULL,event_id uuid NOT NULL,id uuid NOT NULL,name text NOT NULL,media_type text NOT NULL CHECK(media_type IN ('application/pdf','image/png','image/jpeg')),
 byte_digest text NOT NULL CHECK(byte_digest ~ '^[a-f0-9]{64}$'),source_bytes bytea NOT NULL CHECK(octet_length(source_bytes) BETWEEN 8 AND 2097152),
 PRIMARY KEY(school,event_id,id),FOREIGN KEY(school,event_id) REFERENCES hani_school_calendar_events(school,id)
);
CREATE TABLE IF NOT EXISTS hani_school_calendar_audit (
 school text NOT NULL,event_id uuid NOT NULL,revision integer NOT NULL,actor text NOT NULL REFERENCES hani_sign_accounts(id),action text NOT NULL CHECK(action IN ('create','activate','revoke')),reason text NOT NULL,at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,event_id,revision),FOREIGN KEY(school,event_id) REFERENCES hani_school_calendar_events(school,id)
);
CREATE TABLE IF NOT EXISTS hani_school_calendar_deferrals (
 school text NOT NULL,reminder_id text NOT NULL,original_due date NOT NULL,original_year text NOT NULL,original_semester integer NOT NULL CHECK(original_semester IN (1,2)),original_term_revision integer NOT NULL CHECK(original_term_revision>0),event_id uuid NOT NULL,
 effective_due date,effective_year text,effective_semester integer CHECK(effective_semester IN (1,2)),effective_term_revision integer CHECK(effective_term_revision>0),rule_digest text NOT NULL CHECK(rule_digest ~ '^[a-f0-9]{64}$'),snapshot jsonb NOT NULL,history jsonb NOT NULL DEFAULT '[]'::jsonb,revoked boolean NOT NULL DEFAULT false,
 CHECK((effective_due IS NULL AND effective_year IS NULL AND effective_semester IS NULL AND effective_term_revision IS NULL) OR (effective_due IS NOT NULL AND effective_year IS NOT NULL AND effective_semester IS NOT NULL AND effective_term_revision IS NOT NULL)),PRIMARY KEY(school,reminder_id,original_due),FOREIGN KEY(school,event_id) REFERENCES hani_school_calendar_events(school,id)
);
REVOKE ALL ON hani_school_calendar_events,hani_school_calendar_files,hani_school_calendar_audit,hani_school_calendar_deferrals FROM PUBLIC;
