-- 0002_clients_seasons_models – stage 1 (docs/03-data-model.md §2, §3, §4, §4א).
-- Decisions: D-25 (managed value lists), D-28 (uniqueness), D-23 (archived_at).
--
-- models: stage 1 columns only. Added later by new migrations:
--   stage 2: initial_size_set_id, base_size_id
--   stage 6: source_master_model_id, source_model_id + CHECK pairing source_type ↔ source_* (table rebuild)
--   stage 7: folder_file_reference_id
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE clients (
  id           TEXT PRIMARY KEY NOT NULL,
  name         TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200 AND name = trim(name)),
  contact_name TEXT,
  phone        TEXT,
  email        TEXT,
  notes        TEXT,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) STRICT;

-- D-28: client names are unique ignoring case.
CREATE UNIQUE INDEX ux_clients_name ON clients (name COLLATE NOCASE);
CREATE INDEX ix_clients_status ON clients (status);

CREATE TABLE seasons (
  id         TEXT PRIMARY KEY NOT NULL,
  client_id  TEXT NOT NULL REFERENCES clients (id) ON DELETE RESTRICT,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200 AND name = trim(name)),
  code       TEXT,
  year       INTEGER CHECK (year IS NULL OR year BETWEEN 1000 AND 9999),
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'archived')),
  start_date TEXT,
  end_date   TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date),
  UNIQUE (client_id, name),
  -- Target of composite foreign keys (models, later product_files and payments).
  UNIQUE (id, client_id)
) STRICT;

CREATE INDEX ix_seasons_client ON seasons (client_id);
CREATE INDEX ix_seasons_status ON seasons (status);

-- D-25: user-managed value lists, identical structure.
CREATE TABLE model_types (
  id         TEXT PRIMARY KEY NOT NULL,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100 AND name = trim(name)),
  sort_order INTEGER NOT NULL,
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX ux_model_types_name ON model_types (name COLLATE NOCASE);
CREATE INDEX ix_model_types_sort ON model_types (sort_order);

CREATE TABLE model_categories (
  id         TEXT PRIMARY KEY NOT NULL,
  name       TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100 AND name = trim(name)),
  sort_order INTEGER NOT NULL,
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX ux_model_categories_name ON model_categories (name COLLATE NOCASE);
CREATE INDEX ix_model_categories_sort ON model_categories (sort_order);

-- Initial values from the source examples [BP §7]; the user can rename, reorder or deactivate them.
INSERT INTO model_types (id, name, sort_order, is_active, created_at, updated_at) VALUES
  ('5d0f7a3e-1c2b-4e6a-9f10-000000000101', 'סרפן', 1, 1, '2026-10-20T00:00:00.000Z', '2026-10-20T00:00:00.000Z'),
  ('5d0f7a3e-1c2b-4e6a-9f10-000000000102', 'גולף', 2, 1, '2026-10-20T00:00:00.000Z', '2026-10-20T00:00:00.000Z'),
  ('5d0f7a3e-1c2b-4e6a-9f10-000000000103', 'חצאית', 3, 1, '2026-10-20T00:00:00.000Z', '2026-10-20T00:00:00.000Z');

INSERT INTO model_categories (id, name, sort_order, is_active, created_at, updated_at) VALUES
  ('5d0f7a3e-1c2b-4e6a-9f10-000000000201', 'בייבי', 1, 1, '2026-10-20T00:00:00.000Z', '2026-10-20T00:00:00.000Z'),
  ('5d0f7a3e-1c2b-4e6a-9f10-000000000202', 'ילדות', 2, 1, '2026-10-20T00:00:00.000Z', '2026-10-20T00:00:00.000Z'),
  ('5d0f7a3e-1c2b-4e6a-9f10-000000000203', 'נערות', 3, 1, '2026-10-20T00:00:00.000Z', '2026-10-20T00:00:00.000Z');

CREATE TABLE models (
  id            TEXT PRIMARY KEY NOT NULL,
  client_id     TEXT NOT NULL REFERENCES clients (id) ON DELETE RESTRICT,
  season_id     TEXT NOT NULL,
  name          TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200 AND name = trim(name)),
  model_number  TEXT CHECK (model_number IS NULL OR length(model_number) BETWEEN 1 AND 50),
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
                  'draft', 'in_progress', 'awaiting_sample', 'awaiting_corrections',
                  'approved', 'sent_to_production', 'completed')),
  model_type_id TEXT NOT NULL REFERENCES model_types (id) ON DELETE RESTRICT,
  category_id   TEXT REFERENCES model_categories (id) ON DELETE RESTRICT,
  source_type   TEXT NOT NULL CHECK (source_type IN ('scratch', 'master', 'duplicate', 'historical_import')),
  notes         TEXT,
  archived_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  -- The season must belong to the model's client (D-28: moving a model keeps the client).
  FOREIGN KEY (season_id, client_id) REFERENCES seasons (id, client_id) ON DELETE RESTRICT,
  -- Target of the composite foreign key from payments (stage 8).
  UNIQUE (id, client_id)
) STRICT;

-- D-28: model number unique within its season, when given.
CREATE UNIQUE INDEX ux_models_season_number ON models (season_id, model_number) WHERE model_number IS NOT NULL;
CREATE INDEX ix_models_client ON models (client_id);
CREATE INDEX ix_models_season ON models (season_id);
CREATE INDEX ix_models_status ON models (status);
CREATE INDEX ix_models_updated ON models (updated_at);
CREATE INDEX ix_models_archived ON models (archived_at);
CREATE INDEX ix_models_type ON models (model_type_id);
CREATE INDEX ix_models_category ON models (category_id);
