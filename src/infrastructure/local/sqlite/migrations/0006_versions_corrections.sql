-- 0006_versions_corrections – stage 5 (docs/03-data-model.md §17–19). Decisions: D-04, D-05, D-11, D-14, D-23, D-27.
-- D-04: no corrections table – the mark lives on the working table cell and is copied into versions.
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

ALTER TABLE working_table_values ADD COLUMN correction_type TEXT
  CHECK (correction_type IS NULL OR correction_type IN ('factory_deviation', 'professional_change'));
ALTER TABLE working_table_values ADD COLUMN correction_note TEXT;

CREATE TABLE measurement_versions (
  id                  TEXT PRIMARY KEY NOT NULL,
  model_id            TEXT NOT NULL REFERENCES models (id) ON DELETE RESTRICT,
  -- D-14: automatic, the highest existing number + 1.
  version_number      INTEGER NOT NULL CHECK (version_number >= 1),
  status              TEXT NOT NULL
                      CHECK (status IN ('draft', 'sent_for_sample', 'awaiting_corrections', 'approved', 'sent_to_production')),
  notes               TEXT,
  -- Copies taken at creation, so later changes in the model do not change the version (BR-13).
  base_size_id        TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  base_size_label     TEXT NOT NULL,
  model_name_snapshot TEXT NOT NULL,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL,
  UNIQUE (model_id, version_number)
) STRICT;

CREATE INDEX ix_measurement_versions_status ON measurement_versions (status);

-- D-23: a version is never deleted; only status, notes and updated_at change.
CREATE TRIGGER trg_measurement_versions_no_delete BEFORE DELETE ON measurement_versions
BEGIN
  SELECT RAISE(ABORT, 'measurement_versions cannot be deleted');
END;

CREATE TRIGGER trg_measurement_versions_frozen
BEFORE UPDATE OF id, model_id, version_number, base_size_id, base_size_label, model_name_snapshot, created_at
ON measurement_versions
BEGIN
  SELECT RAISE(ABORT, 'measurement_versions snapshot fields are immutable');
END;

CREATE TABLE version_values (
  id                        TEXT PRIMARY KEY NOT NULL,
  version_id                TEXT NOT NULL REFERENCES measurement_versions (id) ON DELETE CASCADE,
  -- RESTRICT keeps a parameter or size that a version uses from being deleted (BR-19, BR-07).
  source_model_parameter_id TEXT NOT NULL REFERENCES model_parameters (id) ON DELETE RESTRICT,
  letter_snapshot           TEXT NOT NULL,
  parameter_name_snapshot   TEXT NOT NULL,
  parameter_sort_order      INTEGER NOT NULL,
  size_id                   TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  size_label_snapshot       TEXT NOT NULL,
  size_sort_order           INTEGER NOT NULL,
  -- The final value at creation, full precision (D-16).
  value                     REAL NOT NULL,
  correction_type           TEXT CHECK (correction_type IS NULL OR correction_type IN ('factory_deviation', 'professional_change')),
  correction_note           TEXT,
  created_at                TEXT NOT NULL,
  updated_at                TEXT NOT NULL,
  UNIQUE (version_id, source_model_parameter_id, size_id)
) STRICT;

CREATE INDEX ix_version_values_parameter ON version_values (source_model_parameter_id);
CREATE INDEX ix_version_values_size ON version_values (size_id);

-- A snapshot is frozen (.claude/rules/database.md).
CREATE TRIGGER trg_version_values_no_update BEFORE UPDATE ON version_values
BEGIN
  SELECT RAISE(ABORT, 'version_values is immutable');
END;

CREATE TRIGGER trg_version_values_no_delete BEFORE DELETE ON version_values
BEGIN
  SELECT RAISE(ABORT, 'version_values cannot be deleted');
END;
