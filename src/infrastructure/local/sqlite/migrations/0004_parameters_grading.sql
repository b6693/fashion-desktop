-- 0004_parameters_grading – stage 3 (docs/03-data-model.md §10, §11, §14, §15). Decisions: D-15, D-16.
-- No calculation yet (stage 4). No initial library entries.
-- model_parameters: source_master_parameter_id and source_model_parameter_id are added in stage 6.
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE parameter_dictionary (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100 AND name = trim(name)),
  description TEXT,
  -- D-16: centimetres only in the MVP.
  unit        TEXT NOT NULL DEFAULT 'cm' CHECK (unit IN ('cm')),
  category    TEXT,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX ux_parameter_dictionary_name ON parameter_dictionary (name COLLATE NOCASE);

CREATE TABLE model_parameters (
  id              TEXT PRIMARY KEY NOT NULL,
  model_id        TEXT NOT NULL REFERENCES models (id) ON DELETE CASCADE,
  -- A label only; a duplicate letter is allowed after explicit confirmation [BP §38.10] – no UNIQUE.
  letter          TEXT NOT NULL CHECK (length(letter) BETWEEN 1 AND 5 AND letter = trim(letter)),
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200 AND name = trim(name)),
  dictionary_id   TEXT REFERENCES parameter_dictionary (id) ON DELETE RESTRICT,
  sort_order      INTEGER NOT NULL,
  source          TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'master', 'duplicate', 'historical_import')),
  -- Full precision (D-16); required for calculation, checked by the integrity check (BR-08d).
  base_value      REAL,
  grading_method  TEXT CHECK (grading_method IS NULL OR grading_method IN ('fixed', 'range', 'manual')),
  fixed_increment REAL,
  notes           TEXT,
  -- Soft delete for a parameter used in a version or correction (BR-19, stage 5).
  removed_at      TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  -- Target of composite foreign keys (working table, stage 4).
  UNIQUE (id, model_id)
) STRICT;

CREATE INDEX ix_model_parameters_model_sort ON model_parameters (model_id, sort_order);
CREATE INDEX ix_model_parameters_dictionary ON model_parameters (dictionary_id);

CREATE TABLE range_grading_rules (
  id                 TEXT PRIMARY KEY NOT NULL,
  model_parameter_id TEXT NOT NULL REFERENCES model_parameters (id) ON DELETE CASCADE,
  -- Bounds may be sizes outside the model; compared by sizes.sort_order (D-15).
  from_size_id       TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  to_size_id         TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  increment          REAL NOT NULL,
  sort_order         INTEGER,
  notes              TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  CHECK (from_size_id <> to_size_id),
  UNIQUE (model_parameter_id, from_size_id, to_size_id)
) STRICT;

CREATE INDEX ix_range_rules_from ON range_grading_rules (from_size_id);
CREATE INDEX ix_range_rules_to ON range_grading_rules (to_size_id);

CREATE TABLE manual_grading_rules (
  id                 TEXT PRIMARY KEY NOT NULL,
  model_parameter_id TEXT NOT NULL REFERENCES model_parameters (id) ON DELETE CASCADE,
  from_size_id       TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  to_size_id         TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  increment          REAL NOT NULL,
  sort_order         INTEGER,
  notes              TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  CHECK (from_size_id <> to_size_id),
  UNIQUE (model_parameter_id, from_size_id, to_size_id)
) STRICT;

CREATE INDEX ix_manual_rules_from ON manual_grading_rules (from_size_id);
CREATE INDEX ix_manual_rules_to ON manual_grading_rules (to_size_id);
