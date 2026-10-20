import type { Season, SeasonStatus } from '../../../../domain/seasons/Season';
import type { SeasonRepository, SeasonSummary } from '../../../../ports/repositories/SeasonRepository';
import type { SqlExecutor, SqlRow, SqlValue } from '../SqlExecutor';
import { asNumber, asNumberOrNull, asText, asTextOrNull, asTime, asUuid } from './rows';

const SUMMARY_SELECT = `
  SELECT s.*, c.name AS client_name,
         (SELECT COUNT(*) FROM models m WHERE m.season_id = s.id) AS model_count
  FROM seasons s JOIN clients c ON c.id = s.client_id`;

const toSeason = (row: SqlRow): Season => ({
  id: asUuid(row['id']),
  clientId: asUuid(row['client_id']),
  name: asText(row['name']),
  code: asTextOrNull(row['code']),
  year: asNumberOrNull(row['year']),
  status: row['status'] as SeasonStatus,
  startDate: asTextOrNull(row['start_date']),
  endDate: asTextOrNull(row['end_date']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const toSummary = (row: SqlRow): SeasonSummary => ({
  ...toSeason(row),
  clientName: asText(row['client_name']),
  modelCount: asNumber(row['model_count']),
});

const params = (s: Season): SqlValue[] => [s.name, s.code, s.year, s.status, s.startDate, s.endDate, s.updatedAt, s.id];

export class SqliteSeasonRepository implements SeasonRepository {
  constructor(private readonly db: SqlExecutor) {}

  async listByClient(clientId: string): Promise<SeasonSummary[]> {
    const rows = await this.db.select(
      `${SUMMARY_SELECT} WHERE s.client_id = ? ORDER BY s.year IS NULL, s.year DESC, s.name COLLATE NOCASE`,
      [clientId],
    );
    return rows.map(toSummary);
  }

  async get(id: string): Promise<SeasonSummary | null> {
    const [row] = await this.db.select(`${SUMMARY_SELECT} WHERE s.id = ?`, [id]);
    return row ? toSummary(row) : null;
  }

  async findByName(clientId: string, name: string): Promise<Season | null> {
    const [row] = await this.db.select('SELECT * FROM seasons WHERE client_id = ? AND name = ?', [clientId, name.trim()]);
    return row ? toSeason(row) : null;
  }

  async insert(s: Season): Promise<void> {
    await this.db.execute(
      `INSERT INTO seasons (name, code, year, status, start_date, end_date, updated_at, id, client_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...params(s), s.clientId, s.createdAt],
    );
  }

  async update(s: Season): Promise<void> {
    // client_id is never updated (docs/03-data-model.md §3).
    await this.db.execute(
      `UPDATE seasons SET name = ?, code = ?, year = ?, status = ?, start_date = ?, end_date = ?, updated_at = ?
       WHERE id = ?`,
      params(s),
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM seasons WHERE id = ?', [id]);
  }
}
