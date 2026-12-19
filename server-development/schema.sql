-- Development schema only. Never run against production automatically.
CREATE TABLE hani_sign_accounts(id text PRIMARY KEY,school text NOT NULL,role text NOT NULL CHECK(role IN ('manager','teacher','supervisor','parent','student')),active boolean NOT NULL DEFAULT true);
CREATE TABLE hani_sign_records(id text PRIMARY KEY,school text NOT NULL,version integer NOT NULL CHECK(version>0),state jsonb NOT NULL,CHECK(state->>'id'=id AND state->>'school'=school AND (state->>'version')::integer=version));
CREATE TABLE hani_sign_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,record text NOT NULL REFERENCES hani_sign_records(id),school text NOT NULL,actor text NOT NULL,action text NOT NULL,version integer NOT NULL,at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON hani_sign_accounts,hani_sign_records,hani_sign_audit FROM PUBLIC;

CREATE TABLE hani_sign_parent_links(parent text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,student text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,school text NOT NULL,approved_by text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,PRIMARY KEY(parent,student));
CREATE TABLE hani_sign_receipts(record text NOT NULL REFERENCES hani_sign_records(id) ON DELETE CASCADE,actor text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,version integer NOT NULL,viewed_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(record,actor,version));
REVOKE ALL ON hani_sign_parent_links,hani_sign_receipts FROM PUBLIC;

CREATE TABLE hani_sign_pdf_archive(record text NOT NULL REFERENCES hani_sign_records(id),version integer NOT NULL CHECK(version>0),approval_digest text NOT NULL,byte_digest text NOT NULL,pdf bytea NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(record,version),CHECK(octet_length(pdf)>0));
REVOKE ALL ON hani_sign_pdf_archive FROM PUBLIC;
