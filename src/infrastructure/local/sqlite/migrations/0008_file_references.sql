-- 0008_file_references – stage 7 (docs/03-data-model.md §4, §5, §5א). Decisions: D-09, D-18, D-38.
-- Files are never stored in the database: a storage key relative to the workspace folder (D-09).
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE file_references (
  id               TEXT PRIMARY KEY NOT NULL,
  storage_provider TEXT NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local')),
  -- Relative, "/" separated; no absolute path, drive letter or "\" (full check, including "..", in the service).
  storage_key      TEXT NOT NULL CHECK (
                     length(storage_key) BETWEEN 1 AND 1000
                     AND storage_key NOT LIKE '%:%'
                     AND storage_key NOT LIKE '/%'
                     AND instr(storage_key, char(92)) = 0),
  display_name     TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 255),
  file_type        TEXT NOT NULL CHECK (file_type IN ('illustrator', 'image', 'pdf', 'spreadsheet', 'folder', 'other')),
  mime_type        TEXT,
  size_bytes       INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  UNIQUE (storage_provider, storage_key)
) STRICT;

CREATE TABLE model_files (
  id                TEXT PRIMARY KEY NOT NULL,
  model_id          TEXT NOT NULL REFERENCES models (id) ON DELETE CASCADE,
  file_reference_id TEXT NOT NULL REFERENCES file_references (id) ON DELETE RESTRICT,
  role              TEXT NOT NULL CHECK (role IN ('illustrator_main', 'cover', 'pdf', 'inspiration', 'attachment', 'import_source')),
  notes             TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  UNIQUE (model_id, file_reference_id)
) STRICT;

CREATE INDEX ix_model_files_model_role ON model_files (model_id, role);
CREATE INDEX ix_model_files_reference ON model_files (file_reference_id);
-- [SYS §12] one cover image and one main Illustrator file per model.
CREATE UNIQUE INDEX ux_model_files_cover ON model_files (model_id) WHERE role = 'cover';
CREATE UNIQUE INDEX ux_model_files_illustrator_main ON model_files (model_id) WHERE role = 'illustrator_main';

-- The model folder (file_type = folder). Removing the reference unlinks the folder; the folder stays on disk.
ALTER TABLE models ADD COLUMN folder_file_reference_id TEXT REFERENCES file_references (id) ON DELETE SET NULL;
CREATE INDEX ix_models_folder ON models (folder_file_reference_id);
