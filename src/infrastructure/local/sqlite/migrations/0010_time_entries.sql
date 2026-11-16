-- 0010_time_entries – stage 8ב (docs/03-data-model.md §24). Decisions: D-21, D-25.
-- Runs inside a transaction opened by migrate.ts; do not add BEGIN / COMMIT here.

CREATE TABLE time_entries (
  id               TEXT PRIMARY KEY NOT NULL,
  model_id         TEXT NOT NULL REFERENCES models (id) ON DELETE RESTRICT,
  started_at       TEXT NOT NULL,
  -- NULL while the timer runs.
  ended_at         TEXT,
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  work_type        TEXT CHECK (work_type IS NULL OR work_type IN ('drafting', 'size_chart', 'grading', 'sample', 'corrections', 'product_file', 'other')),
  note             TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  CHECK (ended_at IS NULL OR ended_at >= started_at),
  CHECK ((ended_at IS NULL) = (duration_minutes IS NULL))
) STRICT;

CREATE INDEX ix_time_entries_model ON time_entries (model_id);
CREATE INDEX ix_time_entries_started ON time_entries (started_at);
-- D-21: one running timer in the whole program.
CREATE UNIQUE INDEX ux_time_entries_active ON time_entries (ended_at IS NULL) WHERE ended_at IS NULL;
