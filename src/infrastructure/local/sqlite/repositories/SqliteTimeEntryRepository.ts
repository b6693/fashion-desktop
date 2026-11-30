import type { TimeEntry, WorkType } from '../../../../domain/timeEntries/TimeEntry';
import type { ActiveTimeEntry, ModelWorkTotal, TimeEntryRepository, WorkTimeRange } from '../../../../ports/repositories/TimeEntryRepository';
import type { SqlExecutor, SqlRow, SqlValue } from '../SqlExecutor';
import { asNumber, asNumberOrNull, asText, asTextOrNull, asTime, asTimeOrNull, asUuid } from './rows';

// Time entries (docs/03-data-model.md §24). One running timer is enforced by ux_time_entries_active (D-21).

const toEntry = (row: SqlRow): TimeEntry => ({
  id: asUuid(row['id']),
  modelId: asUuid(row['model_id']),
  startedAt: asTime(row['started_at']),
  endedAt: asTimeOrNull(row['ended_at']),
  durationMinutes: asNumberOrNull(row['duration_minutes']),
  workType: row['work_type'] === null ? null : (row['work_type'] as WorkType),
  note: asTextOrNull(row['note']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

export class SqliteTimeEntryRepository implements TimeEntryRepository {
  constructor(private readonly db: SqlExecutor) {}

  async listByModel(modelId: string): Promise<TimeEntry[]> {
    return (await this.db.select('SELECT * FROM time_entries WHERE model_id = ? ORDER BY started_at DESC, rowid DESC', [modelId])).map(toEntry);
  }

  async get(id: string): Promise<TimeEntry | null> {
    const [row] = await this.db.select('SELECT * FROM time_entries WHERE id = ?', [id]);
    return row ? toEntry(row) : null;
  }

  async getActive(): Promise<ActiveTimeEntry | null> {
    const [row] = await this.db.select(
      `SELECT t.*, m.name AS model_name, c.name AS client_name
       FROM time_entries t JOIN models m ON m.id = t.model_id JOIN clients c ON c.id = m.client_id
       WHERE t.ended_at IS NULL LIMIT 1`,
    );
    return row ? { ...toEntry(row), modelName: asText(row['model_name']), clientName: asText(row['client_name']) } : null;
  }

  async totalsByModel(range: WorkTimeRange): Promise<ModelWorkTotal[]> {
    const where = ['t.ended_at IS NOT NULL'];
    const values: SqlValue[] = [];
    if (range.from !== null) {
      where.push('t.started_at >= ?');
      values.push(range.from);
    }
    if (range.to !== null) {
      where.push('t.started_at < ?');
      values.push(range.to);
    }
    const rows = await this.db.select(
      `SELECT t.model_id, m.client_id, SUM(t.duration_minutes) AS minutes
       FROM time_entries t JOIN models m ON m.id = t.model_id
       WHERE ${where.join(' AND ')}
       GROUP BY t.model_id, m.client_id`,
      values,
    );
    return rows.map((row) => ({ modelId: asText(row['model_id']), clientId: asText(row['client_id']), minutes: asNumber(row['minutes']) }));
  }

  async insert(e: TimeEntry): Promise<void> {
    await this.db.execute(
      `INSERT INTO time_entries (id, model_id, started_at, ended_at, duration_minutes, work_type, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [e.id, e.modelId, e.startedAt, e.endedAt, e.durationMinutes, e.workType, e.note, e.createdAt, e.updatedAt],
    );
  }

  async update(e: TimeEntry): Promise<void> {
    await this.db.execute(
      'UPDATE time_entries SET started_at = ?, ended_at = ?, duration_minutes = ?, work_type = ?, note = ?, updated_at = ? WHERE id = ?',
      [e.startedAt, e.endedAt, e.durationMinutes, e.workType, e.note, e.updatedAt, e.id],
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM time_entries WHERE id = ?', [id]);
  }
}
