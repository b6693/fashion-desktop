-- 0001_init – stage 0 infrastructure only (docs/03-data-model.md §25).
-- Portable application settings. Device-specific paths are NOT stored here (device-settings.json, stage 7).
-- Released migrations are never edited; changes go into a new numbered migration.
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE application_settings (
  key        TEXT PRIMARY KEY NOT NULL,
  value      TEXT NOT NULL CHECK (json_valid(value)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
