import type { LookupItem } from '../../../../domain/lookups/LookupItem';
import type { LookupItemWithUsage, LookupRepository } from '../../../../ports/repositories/LookupRepository';
import type { SqlExecutor, SqlRow } from '../SqlExecutor';
import { asNumber, asText, asTime, asUuid } from './rows';

// One implementation for both value lists (D-25). Table and column names come from this fixed
// map only – never from user input – so building the SQL text from them is safe.
const TABLES = {
  modelTypes: { table: 'model_types', modelColumn: 'model_type_id' },
  modelCategories: { table: 'model_categories', modelColumn: 'category_id' },
} as const;

const toItem = (row: SqlRow): LookupItem => ({
  id: asUuid(row['id']),
  name: asText(row['name']),
  sortOrder: asNumber(row['sort_order']),
  isActive: row['is_active'] === 1,
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

export class SqliteLookupRepository implements LookupRepository {
  private readonly table: string;
  private readonly select: string;

  constructor(
    private readonly db: SqlExecutor,
    kind: keyof typeof TABLES,
  ) {
    const { table, modelColumn } = TABLES[kind];
    this.table = table;
    // Masters use the same column names (model_type_id, category_id).
    this.select = `SELECT l.*, (SELECT COUNT(*) FROM models m WHERE m.${modelColumn} = l.id)
      + (SELECT COUNT(*) FROM master_models mm WHERE mm.${modelColumn} = l.id) AS usage_count FROM ${table} l`;
  }

  private withUsage(row: SqlRow): LookupItemWithUsage {
    return { ...toItem(row), usageCount: asNumber(row['usage_count']) };
  }

  async list(): Promise<LookupItemWithUsage[]> {
    return (await this.db.select(`${this.select} ORDER BY l.sort_order, l.name`)).map((r) => this.withUsage(r));
  }

  async get(id: string): Promise<LookupItemWithUsage | null> {
    const [row] = await this.db.select(`${this.select} WHERE l.id = ?`, [id]);
    return row ? this.withUsage(row) : null;
  }

  async findByName(name: string): Promise<LookupItem | null> {
    const [row] = await this.db.select(`SELECT * FROM ${this.table} WHERE name = ? COLLATE NOCASE`, [name.trim()]);
    return row ? toItem(row) : null;
  }

  async insert(item: LookupItem): Promise<void> {
    await this.db.execute(
      `INSERT INTO ${this.table} (id, name, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [item.id, item.name, item.sortOrder, item.isActive ? 1 : 0, item.createdAt, item.updatedAt],
    );
  }

  async update(item: LookupItem): Promise<void> {
    await this.db.execute(`UPDATE ${this.table} SET name = ?, sort_order = ?, is_active = ?, updated_at = ? WHERE id = ?`, [
      item.name,
      item.sortOrder,
      item.isActive ? 1 : 0,
      item.updatedAt,
      item.id,
    ]);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute(`DELETE FROM ${this.table} WHERE id = ?`, [id]);
  }
}
