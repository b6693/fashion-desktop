-- 0005_working_table – stage 4 (docs/03-data-model.md §17). Decisions: D-16, D-19, D-26.
-- correction_type, correction_note and last_version_id are added in stage 5 (corrections, versions – D-05).
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE working_table_values (
  id                 TEXT PRIMARY KEY NOT NULL,
  model_id           TEXT NOT NULL REFERENCES models (id) ON DELETE CASCADE,
  model_parameter_id TEXT NOT NULL,
  model_size_id      TEXT NOT NULL,
  -- Output of the grading engine, full precision (D-16).
  computed_value     REAL,
  -- The value that counts (BR-11).
  final_value        REAL NOT NULL,
  is_manually_edited INTEGER NOT NULL DEFAULT 0 CHECK (is_manually_edited IN (0, 1)),
  calculated_at      TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  -- Parameter and size belong to the same model as the cell; working data goes with them (CASCADE).
  FOREIGN KEY (model_parameter_id, model_id) REFERENCES model_parameters (id, model_id) ON DELETE CASCADE,
  FOREIGN KEY (model_size_id, model_id) REFERENCES model_sizes (id, model_id) ON DELETE CASCADE,
  UNIQUE (model_parameter_id, model_size_id)
) STRICT;

CREATE INDEX ix_working_table_model ON working_table_values (model_id);
CREATE INDEX ix_working_table_size ON working_table_values (model_size_id);
