-- 0009_payments – stage 8א (docs/03-data-model.md §23). Decisions: D-12, D-22.
-- "Overdue" by due date is calculated for display and never stored (D-22).
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE payments (
  id                     TEXT PRIMARY KEY NOT NULL,
  client_id              TEXT NOT NULL REFERENCES clients (id) ON DELETE RESTRICT,
  season_id              TEXT,
  model_id               TEXT,
  billing_stage          TEXT NOT NULL CHECK (billing_stage IN ('model_sample', 'corrections_done', 'final_delivery', 'other')),
  -- Agorot / cents (D-22).
  amount_minor           INTEGER NOT NULL CHECK (amount_minor > 0),
  currency               TEXT NOT NULL DEFAULT 'ILS' CHECK (currency IN ('ILS', 'USD')),
  charge_date            TEXT,
  due_date               TEXT,
  paid_date              TEXT,
  status                 TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'ready_to_bill', 'paid', 'overdue', 'cancelled')),
  accounting_doc_number  TEXT,
  accounting_doc_url     TEXT,
  accounting_doc_file_id TEXT REFERENCES file_references (id) ON DELETE SET NULL,
  -- Ready for a future document service (D-12); not used in the MVP.
  external_doc_id        TEXT,
  notes                  TEXT,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL,
  CHECK (status <> 'paid' OR paid_date IS NOT NULL),
  CHECK (due_date IS NULL OR charge_date IS NULL OR due_date >= charge_date),
  -- The season and the model belong to the payment's client (BR-21); not enforced while NULL.
  FOREIGN KEY (season_id, client_id) REFERENCES seasons (id, client_id) ON DELETE RESTRICT,
  FOREIGN KEY (model_id, client_id) REFERENCES models (id, client_id) ON DELETE RESTRICT
) STRICT;

CREATE INDEX ix_payments_client ON payments (client_id);
CREATE INDEX ix_payments_season ON payments (season_id);
CREATE INDEX ix_payments_model ON payments (model_id);
CREATE INDEX ix_payments_status ON payments (status);
CREATE INDEX ix_payments_due ON payments (due_date);
CREATE INDEX ix_payments_doc_file ON payments (accounting_doc_file_id);
