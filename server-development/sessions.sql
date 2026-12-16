-- Separate development session table. Session issuance is server-internal only.
CREATE TABLE hani_sign_sessions(token_hash text PRIMARY KEY,account text NOT NULL REFERENCES hani_sign_accounts(id),expires timestamptz NOT NULL);
REVOKE ALL ON hani_sign_sessions FROM PUBLIC;
