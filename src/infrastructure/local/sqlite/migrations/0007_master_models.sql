-- 0007_master_models – stage 6 (docs/03-data-model.md §4, §11, §12, §13, §16). Decisions: D-14, D-17, D-18, D-30.
-- models gets its source columns with ADD COLUMN; the pairing with source_type is enforced by triggers
-- instead of a CHECK, so the models table (with its data and many foreign keys) is not rebuilt.
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE master_models (
  id                    TEXT PRIMARY KEY NOT NULL,
  -- Shared by every version of the same master (D-17).
  family_id             TEXT NOT NULL,
  previous_version_id   TEXT REFERENCES master_models (id) ON DELETE RESTRICT,
  name                  TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200 AND name = trim(name)),
  model_type_id         TEXT NOT NULL REFERENCES model_types (id) ON DELETE RESTRICT,
  category_id           TEXT REFERENCES model_categories (id) ON DELETE RESTRICT,
  -- D-14: automatic, the highest number in the family + 1.
  version_number        INTEGER NOT NULL CHECK (version_number >= 1),
  status                TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  size_set_id           TEXT NOT NULL REFERENCES size_sets (id) ON DELETE RESTRICT,
  base_size_id          TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  created_from_model_id TEXT REFERENCES models (id) ON DELETE RESTRICT,
  notes                 TEXT,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL,
  UNIQUE (family_id, version_number)
) STRICT;

CREATE INDEX ix_master_models_status ON master_models (status);
CREATE INDEX ix_master_models_type ON master_models (model_type_id);
CREATE INDEX ix_master_models_category ON master_models (category_id);
CREATE INDEX ix_master_models_size_set ON master_models (size_set_id);
CREATE INDEX ix_master_models_base_size ON master_models (base_size_id);
CREATE INDEX ix_master_models_created_from ON master_models (created_from_model_id);
CREATE INDEX ix_master_models_previous ON master_models (previous_version_id);

-- D-17: the structure of a master is fixed once it is created.
CREATE TRIGGER trg_master_models_frozen
BEFORE UPDATE OF id, family_id, previous_version_id, model_type_id, category_id, version_number, size_set_id, base_size_id,
                 created_from_model_id, created_at
ON master_models
BEGIN
  SELECT RAISE(ABORT, 'master_models structure fields are immutable');
END;

CREATE TABLE master_model_parameters (
  id              TEXT PRIMARY KEY NOT NULL,
  master_model_id TEXT NOT NULL REFERENCES master_models (id) ON DELETE CASCADE,
  letter          TEXT NOT NULL CHECK (length(letter) BETWEEN 1 AND 5 AND letter = trim(letter)),
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200 AND name = trim(name)),
  dictionary_id   TEXT REFERENCES parameter_dictionary (id) ON DELETE RESTRICT,
  sort_order      INTEGER NOT NULL,
  base_value      REAL,
  -- [BP §11] required for an active master – enforced by the service.
  grading_method  TEXT CHECK (grading_method IS NULL OR grading_method IN ('fixed', 'range', 'manual')),
  fixed_increment REAL,
  notes           TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
) STRICT;

CREATE INDEX ix_master_parameters_master_sort ON master_model_parameters (master_model_id, sort_order);
CREATE INDEX ix_master_parameters_dictionary ON master_model_parameters (dictionary_id);

CREATE TABLE master_range_grading_rules (
  id                        TEXT PRIMARY KEY NOT NULL,
  master_model_parameter_id TEXT NOT NULL REFERENCES master_model_parameters (id) ON DELETE CASCADE,
  from_size_id              TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  to_size_id                TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  increment                 REAL NOT NULL,
  sort_order                INTEGER,
  notes                     TEXT,
  created_at                TEXT NOT NULL,
  updated_at                TEXT NOT NULL,
  CHECK (from_size_id <> to_size_id),
  UNIQUE (master_model_parameter_id, from_size_id, to_size_id)
) STRICT;

CREATE INDEX ix_master_range_rules_from ON master_range_grading_rules (from_size_id);
CREATE INDEX ix_master_range_rules_to ON master_range_grading_rules (to_size_id);

CREATE TABLE master_manual_grading_rules (
  id                        TEXT PRIMARY KEY NOT NULL,
  master_model_parameter_id TEXT NOT NULL REFERENCES master_model_parameters (id) ON DELETE CASCADE,
  from_size_id              TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  to_size_id                TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  increment                 REAL NOT NULL,
  sort_order                INTEGER,
  notes                     TEXT,
  created_at                TEXT NOT NULL,
  updated_at                TEXT NOT NULL,
  CHECK (from_size_id <> to_size_id),
  UNIQUE (master_model_parameter_id, from_size_id, to_size_id)
) STRICT;

CREATE INDEX ix_master_manual_rules_from ON master_manual_grading_rules (from_size_id);
CREATE INDEX ix_master_manual_rules_to ON master_manual_grading_rules (to_size_id);

-- Model sources (BR-02, BR-03).
ALTER TABLE models ADD COLUMN source_master_model_id TEXT REFERENCES master_models (id) ON DELETE RESTRICT;
ALTER TABLE models ADD COLUMN source_model_id TEXT REFERENCES models (id) ON DELETE RESTRICT;

CREATE INDEX ix_models_source_master ON models (source_master_model_id);
CREATE INDEX ix_models_source_model ON models (source_model_id);

-- docs/03-data-model.md §4 CHECK, as triggers: the source columns match source_type.
CREATE TRIGGER trg_models_source_insert BEFORE INSERT ON models
WHEN (NEW.source_type = 'master') <> (NEW.source_master_model_id IS NOT NULL)
  OR (NEW.source_type = 'duplicate') <> (NEW.source_model_id IS NOT NULL)
  OR NEW.source_model_id = NEW.id
BEGIN
  SELECT RAISE(ABORT, 'models source columns do not match source_type');
END;

-- docs/03-data-model.md §4: client, source type and sources never change.
CREATE TRIGGER trg_models_source_frozen BEFORE UPDATE OF source_type, source_master_model_id, source_model_id ON models
WHEN NEW.source_type IS NOT OLD.source_type
  OR NEW.source_master_model_id IS NOT OLD.source_master_model_id
  OR NEW.source_model_id IS NOT OLD.source_model_id
BEGIN
  SELECT RAISE(ABORT, 'models source columns are immutable');
END;

ALTER TABLE model_parameters ADD COLUMN source_master_parameter_id TEXT
  REFERENCES master_model_parameters (id) ON DELETE SET NULL;
ALTER TABLE model_parameters ADD COLUMN source_model_parameter_id TEXT
  REFERENCES model_parameters (id) ON DELETE SET NULL;

CREATE INDEX ix_model_parameters_source_master ON model_parameters (source_master_parameter_id);
CREATE INDEX ix_model_parameters_source_model ON model_parameters (source_model_parameter_id);
