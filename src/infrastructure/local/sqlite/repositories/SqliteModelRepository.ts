import type { Model, ModelSourceType, ModelStatus } from '../../../../domain/models/Model';
import type { ModelListFilter, ModelRepository, ModelSummary } from '../../../../ports/repositories/ModelRepository';
import type { SqlExecutor, SqlRow, SqlValue } from '../SqlExecutor';
import { asText, asTextOrNull, asTime, asTimeOrNull, asUuid, containsPattern } from './rows';

const SUMMARY_SELECT = `
  SELECT m.*, c.name AS client_name, s.name AS season_name, t.name AS model_type_name, g.name AS category_name
  FROM models m
  JOIN clients c ON c.id = m.client_id
  JOIN seasons s ON s.id = m.season_id
  JOIN model_types t ON t.id = m.model_type_id
  LEFT JOIN model_categories g ON g.id = m.category_id`;

const toModel = (row: SqlRow): Model => ({
  id: asUuid(row['id']),
  clientId: asUuid(row['client_id']),
  seasonId: asUuid(row['season_id']),
  name: asText(row['name']),
  modelNumber: asTextOrNull(row['model_number']),
  status: row['status'] as ModelStatus,
  modelTypeId: asUuid(row['model_type_id']),
  categoryId: row['category_id'] === null ? null : asUuid(row['category_id']),
  sourceType: row['source_type'] as ModelSourceType,
  notes: asTextOrNull(row['notes']),
  archivedAt: asTimeOrNull(row['archived_at']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const toSummary = (row: SqlRow): ModelSummary => ({
  ...toModel(row),
  clientName: asText(row['client_name']),
  seasonName: asText(row['season_name']),
  modelTypeName: asText(row['model_type_name']),
  categoryName: asTextOrNull(row['category_name']),
});

// Editable columns; client_id and source_type are fixed after creation (docs/03-data-model.md §4).
const params = (m: Model): SqlValue[] => [
  m.seasonId,
  m.name,
  m.modelNumber,
  m.status,
  m.modelTypeId,
  m.categoryId,
  m.notes,
  m.archivedAt,
  m.updatedAt,
  m.id,
];

export class SqliteModelRepository implements ModelRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(filter: ModelListFilter): Promise<ModelSummary[]> {
    const where: string[] = [];
    const values: SqlValue[] = [];
    const add = (clause: string, ...params: SqlValue[]) => {
      where.push(clause);
      values.push(...params);
    };
    if (filter.clientId) add('m.client_id = ?', filter.clientId);
    if (filter.seasonId) add('m.season_id = ?', filter.seasonId);
    if (filter.modelTypeId) add('m.model_type_id = ?', filter.modelTypeId);
    if (filter.status === 'open') add("m.status <> 'completed'");
    else if (filter.status) add('m.status = ?', filter.status);
    if (!filter.includeArchived) add('m.archived_at IS NULL');
    if (filter.search?.trim()) {
      const pattern = containsPattern(filter.search.trim());
      add("(m.name LIKE ? ESCAPE '\\' OR m.model_number LIKE ? ESCAPE '\\')", pattern, pattern);
    }
    const sql = `${SUMMARY_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY m.updated_at DESC`;
    return (await this.db.select(sql, values)).map(toSummary);
  }

  async get(id: string): Promise<ModelSummary | null> {
    const [row] = await this.db.select(`${SUMMARY_SELECT} WHERE m.id = ?`, [id]);
    return row ? toSummary(row) : null;
  }

  async findByNumber(seasonId: string, modelNumber: string): Promise<Model | null> {
    const [row] = await this.db.select('SELECT * FROM models WHERE season_id = ? AND model_number = ?', [seasonId, modelNumber]);
    return row ? toModel(row) : null;
  }

  async insert(m: Model): Promise<void> {
    await this.db.execute(
      `INSERT INTO models (season_id, name, model_number, status, model_type_id, category_id, notes, archived_at,
                           updated_at, id, client_id, source_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [...params(m), m.clientId, m.sourceType, m.createdAt],
    );
  }

  async update(m: Model): Promise<void> {
    await this.db.execute(
      `UPDATE models SET season_id = ?, name = ?, model_number = ?, status = ?, model_type_id = ?, category_id = ?,
                         notes = ?, archived_at = ?, updated_at = ?
       WHERE id = ?`,
      params(m),
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM models WHERE id = ?', [id]);
  }

  async countOpen(): Promise<number> {
    const [row] = await this.db.select(
      "SELECT COUNT(*) AS n FROM models WHERE archived_at IS NULL AND status <> 'completed'",
    );
    return Number(row?.['n'] ?? 0);
  }
}
