-- Additive schema for pre-enrolled offline recovery. No plaintext codes.
CREATE TABLE IF NOT EXISTS hani_account_recovery_codes (
  digest text PRIMARY KEY CHECK (digest ~ '^[a-f0-9]{64}$'),
  account text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS hani_account_recovery_codes_account ON hani_account_recovery_codes(account);
