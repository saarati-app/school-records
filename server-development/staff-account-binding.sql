-- Additive, only after approved backup/migration on the isolated pilot.
CREATE TABLE IF NOT EXISTS hani_staff_account_bindings(
 school text NOT NULL,
 source_staff_id text NOT NULL CHECK(length(source_staff_id) BETWEEN 1 AND 128),
 account text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE RESTRICT,
 bound_by text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE RESTRICT,
 bound_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,source_staff_id), UNIQUE(school,account)
);
REVOKE ALL ON hani_staff_account_bindings FROM PUBLIC;
