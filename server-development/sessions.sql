-- Separate development session table. Session issuance is server-internal only.
CREATE TABLE hani_sign_sessions(token_hash text PRIMARY KEY,account text NOT NULL REFERENCES hani_sign_accounts(id),expires timestamptz NOT NULL);
REVOKE ALL ON hani_sign_sessions FROM PUBLIC;

CREATE TABLE hani_sign_credentials(account text PRIMARY KEY REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,salt text NOT NULL,secret_hash text NOT NULL,failures integer NOT NULL DEFAULT 0,blocked_until timestamptz);
REVOKE ALL ON hani_sign_credentials FROM PUBLIC;
