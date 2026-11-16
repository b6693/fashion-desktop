-- 0011_product_files – stage 8ג (docs/03-data-model.md §21, §22, §22א). Decisions: D-06, D-09.
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE product_files (
  id                       TEXT PRIMARY KEY NOT NULL,
  client_id                TEXT NOT NULL REFERENCES clients (id) ON DELETE RESTRICT,
  season_id                TEXT NOT NULL,
  name                     TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200 AND name = trim(name)),
  status                   TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'completed', 'archived')),
  notes                    TEXT,
  -- D-09: an existing workspace folder; the program never creates one.
  folder_file_reference_id TEXT REFERENCES file_references (id) ON DELETE SET NULL,
  created_at               TEXT NOT NULL,
  updated_at               TEXT NOT NULL,
  FOREIGN KEY (season_id, client_id) REFERENCES seasons (id, client_id) ON DELETE RESTRICT
) STRICT;

CREATE UNIQUE INDEX ux_product_files_season_name ON product_files (season_id, name COLLATE NOCASE);
CREATE INDEX ix_product_files_client ON product_files (client_id);
CREATE INDEX ix_product_files_status ON product_files (status);
CREATE INDEX ix_product_files_folder ON product_files (folder_file_reference_id);

CREATE TABLE product_file_models (
  id              TEXT PRIMARY KEY NOT NULL,
  product_file_id TEXT NOT NULL REFERENCES product_files (id) ON DELETE CASCADE,
  model_id        TEXT NOT NULL REFERENCES models (id) ON DELETE CASCADE,
  sort_order      INTEGER NOT NULL,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  -- D-06: one product file per model.
  UNIQUE (model_id)
) STRICT;

CREATE INDEX ix_product_file_models_file ON product_file_models (product_file_id, sort_order);

CREATE TABLE product_file_files (
  id                TEXT PRIMARY KEY NOT NULL,
  product_file_id   TEXT NOT NULL REFERENCES product_files (id) ON DELETE CASCADE,
  file_reference_id TEXT NOT NULL REFERENCES file_references (id) ON DELETE RESTRICT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  UNIQUE (product_file_id, file_reference_id)
) STRICT;

CREATE INDEX ix_product_file_files_reference ON product_file_files (file_reference_id);
