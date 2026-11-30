-- 0013_monthly_billing – monthly charges of a client (D-42; docs/03-data-model.md §2, §23).
-- Existing clients are billed per model; existing charges have no month.
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

ALTER TABLE clients ADD COLUMN billing_type TEXT NOT NULL DEFAULT 'per_model' CHECK (billing_type IN ('per_model', 'monthly'));

-- YYYY-MM, month 01–12.
ALTER TABLE payments ADD COLUMN billing_month TEXT
  CHECK (billing_month IS NULL OR (billing_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]' AND substr(billing_month, 6, 2) BETWEEN '01' AND '12'));
