BEGIN;
DO $$ BEGIN
 IF current_database() <> 'hani_acceptance' OR NOT EXISTS (SELECT 1 FROM hani_sign_accounts WHERE school='hani-acceptance-synthetic') OR EXISTS (SELECT 1 FROM hani_sign_accounts WHERE school IS DISTINCT FROM 'hani-acceptance-synthetic') THEN
 RAISE EXCEPTION 'Disposable synthetic acceptance database required';
 END IF;
END $$;
-- Candidate only. Do not apply to live without reviewed migration and independent rollback.
-- Single set of canonical raw-source tables; no duplication of official staff ledger.
-- Immutable number-to-account bindings. Codes are never recycled when an account is inactive.
CREATE TABLE hani_hodoor_v2_binding (
 school text NOT NULL,
 code integer NOT NULL CHECK(code>0),
 teacher text NOT NULL REFERENCES hani_sign_accounts(id),
 PRIMARY KEY(school,code),
 UNIQUE(school,teacher)
);
-- Local allocator fingerprint prevents reassignment after restoring/replacing the local registry.
CREATE TABLE hani_hodoor_v2_binding_registry (
 school text PRIMARY KEY,
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$')
);
CREATE TABLE hani_hodoor_v2_batch (
 school text NOT NULL,
 batch_key text NOT NULL CHECK(batch_key ~ '^[a-f0-9]{64}$'),
 attendance_digest text NOT NULL CHECK(attendance_digest ~ '^[a-f0-9]{64}$'),
 permission_digest text NOT NULL CHECK(permission_digest ~ '^[a-f0-9]{64}$'),
 from_day date NOT NULL, to_day date NOT NULL CHECK(to_day>=from_day),
 imported_by text NOT NULL REFERENCES hani_sign_accounts(id),
 imported_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,batch_key),
 UNIQUE(school,attendance_digest,permission_digest,from_day,to_day)
);
CREATE TABLE hani_hodoor_v2_revision (
 school text NOT NULL,
 record_key text NOT NULL CHECK(record_key ~ '^[a-f0-9]{64}$'),
 source_version text NOT NULL CHECK(source_version ~ '^[a-f0-9]{64}$'),
 teacher text NOT NULL REFERENCES hani_sign_accounts(id),
 day date NOT NULL,
 source_type text NOT NULL CHECK(source_type IN ('attendance','permission')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 batch_key text NOT NULL,
 imported_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,record_key,source_version),
 FOREIGN KEY(school,batch_key) REFERENCES hani_hodoor_v2_batch(school,batch_key)
);
CREATE TABLE hani_hodoor_v2_current (
 school text NOT NULL,record_key text NOT NULL,source_version text NOT NULL,
 PRIMARY KEY(school,record_key),
 FOREIGN KEY(school,record_key,source_version) REFERENCES hani_hodoor_v2_revision(school,record_key,source_version)
);
CREATE TABLE hani_hodoor_v2_review (
 school text NOT NULL,event_key text NOT NULL CHECK(event_key ~ '^[a-f0-9]{64}$'),
 source_version text NOT NULL CHECK(source_version ~ '^[a-f0-9]{64}$'),
 teacher text NOT NULL REFERENCES hani_sign_accounts(id),
 day date NOT NULL,
 decision text NOT NULL CHECK(decision IN ('accepted','rejected','documented')),
 evidence_ref text NOT NULL CHECK(length(evidence_ref) BETWEEN 1 AND 128),
 reviewed_by text NOT NULL REFERENCES hani_sign_accounts(id),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,event_key,source_version)
);
-- Teacher declaration and manager verification are distinct revisions.
CREATE TABLE hani_hodoor_v2_portal (
 school text NOT NULL,
 teacher text NOT NULL REFERENCES hani_sign_accounts(id),
 day date NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 status text NOT NULL CHECK(status IN ('reported','not-raised','verified','not-verified')),
 evidence_ref text NOT NULL CHECK(length(evidence_ref) BETWEEN 1 AND 128),
 actor text NOT NULL REFERENCES hani_sign_accounts(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,teacher,day,revision)
);
CREATE TABLE hani_hodoor_v2_draft_stage (
 school text NOT NULL,teacher text NOT NULL REFERENCES hani_sign_accounts(id),
 financial_year integer NOT NULL CHECK(financial_year BETWEEN 2020 AND 2200),
 threshold_hours integer NOT NULL CHECK(threshold_hours BETWEEN 2 AND 7),
 state text NOT NULL CHECK(state IN ('draft','needs-review','closed')),
 source_digest text NOT NULL CHECK(source_digest ~ '^[a-f0-9]{64}$'),
 crossed_day date NOT NULL, crossed_minutes integer NOT NULL CHECK(crossed_minutes>=threshold_hours*60),
 PRIMARY KEY(school,teacher,financial_year,threshold_hours)
);
CREATE INDEX hani_hodoor_v2_revision_school_day ON hani_hodoor_v2_revision(school,day,teacher);
REVOKE ALL ON hani_hodoor_v2_binding_registry,hani_hodoor_v2_binding,hani_hodoor_v2_batch,hani_hodoor_v2_revision,hani_hodoor_v2_current,hani_hodoor_v2_review,hani_hodoor_v2_portal,hani_hodoor_v2_draft_stage FROM PUBLIC;

COMMIT;
