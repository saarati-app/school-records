-- Additive notification receipts; apply with the existing supervised migration gate.
CREATE TABLE IF NOT EXISTS hani_notification_receipts(
 school text NOT NULL, account text NOT NULL REFERENCES hani_sign_accounts(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('manager','teacher','parent')),
 notification_id text NOT NULL CHECK(notification_id ~ '^[0-9a-f]{64}$'),
 item jsonb NOT NULL CHECK(jsonb_typeof(item)='object'),
 observed_at timestamptz NOT NULL DEFAULT now(), opened_at timestamptz, completed_at timestamptz,
 PRIMARY KEY(school,account,role,notification_id)
);
CREATE INDEX IF NOT EXISTS hani_notification_receipts_history ON hani_notification_receipts(school,account,role,completed_at DESC);
REVOKE ALL ON hani_notification_receipts FROM PUBLIC;
