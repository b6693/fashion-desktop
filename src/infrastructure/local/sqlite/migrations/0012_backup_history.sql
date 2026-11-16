-- 0012_backup_history – stage 9 (docs/03-data-model.md §26). Decision: D-08.
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE backup_history (
  id              TEXT PRIMARY KEY NOT NULL,
  operation       TEXT NOT NULL CHECK (operation IN ('backup', 'restore')),
  kind            TEXT NOT NULL CHECK (kind IN ('manual', 'automatic', 'pre_restore', 'pre_migration')),
  status          TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  -- The backup folder name inside the backup folder – never an absolute path.
  file_name       TEXT CHECK (file_name IS NULL OR (instr(file_name, '/') = 0 AND instr(file_name, char(92)) = 0 AND instr(file_name, ':') = 0)),
  includes_files  INTEGER NOT NULL DEFAULT 0 CHECK (includes_files IN (0, 1)),
  size_bytes      INTEGER,
  schema_version  INTEGER NOT NULL,
  app_version     TEXT NOT NULL,
  checksum_sha256 TEXT,
  error_message   TEXT,
  started_at      TEXT NOT NULL,
  finished_at     TEXT
) STRICT;

CREATE INDEX ix_backup_history_started ON backup_history (started_at);
