-- 0003_sizes – stage 2 (docs/03-data-model.md §4, §6–9). Decisions: D-19, D-20.
-- No initial sizes: the user enters her own in Settings (decided 2026-10-20).
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE sizes (
  id         TEXT PRIMARY KEY NOT NULL,
  label      TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 20 AND label = trim(label)),
  -- General order across all sizes; REAL leaves room for inserting between sizes (D-15).
  sort_order REAL NOT NULL,
  size_type  TEXT NOT NULL DEFAULT 'other' CHECK (size_type IN ('numeric', 'letter', 'age', 'other')),
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- "XS" and "xs" of the same type are the same size.
CREATE UNIQUE INDEX ux_sizes_type_label ON sizes (size_type, label COLLATE NOCASE);
CREATE INDEX ix_sizes_sort ON sizes (sort_order);

CREATE TABLE size_sets (
  id                   TEXT PRIMARY KEY NOT NULL,
  name                 TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100 AND name = trim(name)),
  -- Must be one of the set's sizes (checked by the service).
  default_base_size_id TEXT REFERENCES sizes (id) ON DELETE RESTRICT,
  notes                TEXT,
  is_active            INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX ux_size_sets_name ON size_sets (name COLLATE NOCASE);
CREATE INDEX ix_size_sets_default_base ON size_sets (default_base_size_id);

CREATE TABLE size_set_items (
  id          TEXT PRIMARY KEY NOT NULL,
  size_set_id TEXT NOT NULL REFERENCES size_sets (id) ON DELETE CASCADE,
  size_id     TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  sort_order  INTEGER NOT NULL,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  UNIQUE (size_set_id, size_id),
  UNIQUE (size_set_id, sort_order)
) STRICT;

CREATE INDEX ix_size_set_items_size ON size_set_items (size_id);

CREATE TABLE model_sizes (
  id         TEXT PRIMARY KEY NOT NULL,
  model_id   TEXT NOT NULL REFERENCES models (id) ON DELETE CASCADE,
  size_id    TEXT NOT NULL REFERENCES sizes (id) ON DELETE RESTRICT,
  -- Order inside the model, contiguous 1..n (service); drives grading [BP §34.1].
  sort_order INTEGER NOT NULL,
  -- D-19: an inactive size keeps its working table cells hidden (stage 4).
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  source     TEXT CHECK (source IS NULL OR source IN ('size_set', 'manual', 'historical_import')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (model_id, size_id),
  -- Target of the composite foreign key from working_table_values (stage 4).
  UNIQUE (id, model_id)
) STRICT;

CREATE INDEX ix_model_sizes_model_sort ON model_sizes (model_id, sort_order);
CREATE INDEX ix_model_sizes_size ON model_sizes (size_id);

-- D-20: nullable – models created in stage 1 have no sizes; creation requires them from now on (service).
ALTER TABLE models ADD COLUMN initial_size_set_id TEXT REFERENCES size_sets (id) ON DELETE RESTRICT;
ALTER TABLE models ADD COLUMN base_size_id TEXT REFERENCES sizes (id) ON DELETE RESTRICT;

CREATE INDEX ix_models_initial_size_set ON models (initial_size_set_id);
CREATE INDEX ix_models_base_size ON models (base_size_id);
