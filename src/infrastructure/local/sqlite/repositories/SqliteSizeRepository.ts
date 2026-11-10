import type { ModelSize, ModelSizeSource } from '../../../../domain/sizes/ModelSize';
import type { Size, SizeType } from '../../../../domain/sizes/Size';
import type { SizeSet, SizeSetItem } from '../../../../domain/sizes/SizeSet';
import type {
  ModelSizeRepository,
  ModelSizeView,
  SizeRepository,
  SizeSetDetail,
  SizeSetItemView,
  SizeSetRepository,
  SizeWithUsage,
} from '../../../../ports/repositories/SizeRepository';
import type { SqlExecutor, SqlRow } from '../SqlExecutor';
import { asNumber, asText, asTextOrNull, asTime, asUuid } from './rows';

// Sizes, size sets and model sizes (docs/03-data-model.md §6–9).

const toSize = (row: SqlRow): Size => ({
  id: asUuid(row['id']),
  label: asText(row['label']),
  sortOrder: asNumber(row['sort_order']),
  sizeType: row['size_type'] as SizeType,
  isActive: row['is_active'] === 1,
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

// Every table that references a size (BR-18: a used size is deactivated, never deleted).
const SIZE_SELECT = `
  SELECT z.*,
    (SELECT COUNT(*) FROM size_set_items i WHERE i.size_id = z.id)
    + (SELECT COUNT(*) FROM model_sizes ms WHERE ms.size_id = z.id)
    + (SELECT COUNT(*) FROM models m WHERE m.base_size_id = z.id)
    + (SELECT COUNT(*) FROM size_sets ss WHERE ss.default_base_size_id = z.id)
    + (SELECT COUNT(*) FROM range_grading_rules r WHERE r.from_size_id = z.id OR r.to_size_id = z.id)
    + (SELECT COUNT(*) FROM manual_grading_rules r WHERE r.from_size_id = z.id OR r.to_size_id = z.id)
    + (SELECT COUNT(*) FROM version_values x WHERE x.size_id = z.id)
    + (SELECT COUNT(*) FROM measurement_versions v WHERE v.base_size_id = z.id)
    + (SELECT COUNT(*) FROM master_models mm WHERE mm.base_size_id = z.id)
    + (SELECT COUNT(*) FROM master_range_grading_rules r WHERE r.from_size_id = z.id OR r.to_size_id = z.id)
    + (SELECT COUNT(*) FROM master_manual_grading_rules r WHERE r.from_size_id = z.id OR r.to_size_id = z.id) AS usage_count
  FROM sizes z`;

const withUsage = (row: SqlRow): SizeWithUsage => ({ ...toSize(row), usageCount: asNumber(row['usage_count']) });

export class SqliteSizeRepository implements SizeRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<SizeWithUsage[]> {
    return (await this.db.select(`${SIZE_SELECT} ORDER BY z.sort_order, z.label`)).map(withUsage);
  }

  async get(id: string): Promise<SizeWithUsage | null> {
    const [row] = await this.db.select(`${SIZE_SELECT} WHERE z.id = ?`, [id]);
    return row ? withUsage(row) : null;
  }

  async findByLabel(sizeType: SizeType, label: string): Promise<Size | null> {
    const [row] = await this.db.select('SELECT * FROM sizes WHERE size_type = ? AND label = ? COLLATE NOCASE', [sizeType, label.trim()]);
    return row ? toSize(row) : null;
  }

  async insert(size: Size): Promise<void> {
    await this.db.execute(
      'INSERT INTO sizes (id, label, sort_order, size_type, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [size.id, size.label, size.sortOrder, size.sizeType, size.isActive ? 1 : 0, size.createdAt, size.updatedAt],
    );
  }

  async update(size: Size): Promise<void> {
    await this.db.execute('UPDATE sizes SET label = ?, sort_order = ?, size_type = ?, is_active = ?, updated_at = ? WHERE id = ?', [
      size.label,
      size.sortOrder,
      size.sizeType,
      size.isActive ? 1 : 0,
      size.updatedAt,
      size.id,
    ]);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM sizes WHERE id = ?', [id]);
  }
}

const toSet = (row: SqlRow): SizeSet => ({
  id: asUuid(row['id']),
  name: asText(row['name']),
  defaultBaseSizeId: row['default_base_size_id'] === null ? null : asUuid(row['default_base_size_id']),
  notes: asTextOrNull(row['notes']),
  isActive: row['is_active'] === 1,
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const toItemView = (row: SqlRow): SizeSetItemView => ({
  id: asUuid(row['id']),
  sizeSetId: asUuid(row['size_set_id']),
  sizeId: asUuid(row['size_id']),
  sortOrder: asNumber(row['sort_order']),
  isActive: row['is_active'] === 1,
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
  label: asText(row['label']),
  sizeType: row['size_type'] as SizeType,
  sizeIsActive: row['size_is_active'] === 1,
});

const SET_SELECT = `
  SELECT ss.*, b.label AS default_base_size_label,
    (SELECT COUNT(*) FROM models m WHERE m.initial_size_set_id = ss.id)
    + (SELECT COUNT(*) FROM master_models mm WHERE mm.size_set_id = ss.id) AS usage_count
  FROM size_sets ss
  LEFT JOIN sizes b ON b.id = ss.default_base_size_id`;

const ITEM_SELECT = `
  SELECT i.*, z.label, z.size_type, z.is_active AS size_is_active
  FROM size_set_items i JOIN sizes z ON z.id = i.size_id`;

export class SqliteSizeSetRepository implements SizeSetRepository {
  constructor(private readonly db: SqlExecutor) {}

  private detail(row: SqlRow, items: readonly SizeSetItemView[]): SizeSetDetail {
    return {
      ...toSet(row),
      items,
      defaultBaseSizeLabel: asTextOrNull(row['default_base_size_label']),
      usageCount: asNumber(row['usage_count']),
    };
  }

  async list(): Promise<SizeSetDetail[]> {
    const sets = await this.db.select(`${SET_SELECT} ORDER BY ss.name COLLATE NOCASE`);
    const items = (await this.db.select(`${ITEM_SELECT} ORDER BY i.size_set_id, i.sort_order`)).map(toItemView);
    return sets.map((row) => this.detail(row, items.filter((item) => item.sizeSetId === row['id'])));
  }

  async get(id: string): Promise<SizeSetDetail | null> {
    const [row] = await this.db.select(`${SET_SELECT} WHERE ss.id = ?`, [id]);
    if (!row) return null;
    const items = (await this.db.select(`${ITEM_SELECT} WHERE i.size_set_id = ? ORDER BY i.sort_order`, [id])).map(toItemView);
    return this.detail(row, items);
  }

  async findByName(name: string): Promise<SizeSet | null> {
    const [row] = await this.db.select('SELECT * FROM size_sets WHERE name = ? COLLATE NOCASE', [name.trim()]);
    return row ? toSet(row) : null;
  }

  async insert(set: SizeSet): Promise<void> {
    await this.db.execute(
      `INSERT INTO size_sets (id, name, default_base_size_id, notes, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [set.id, set.name, set.defaultBaseSizeId, set.notes, set.isActive ? 1 : 0, set.createdAt, set.updatedAt],
    );
  }

  async update(set: SizeSet): Promise<void> {
    await this.db.execute(
      'UPDATE size_sets SET name = ?, default_base_size_id = ?, notes = ?, is_active = ?, updated_at = ? WHERE id = ?',
      [set.name, set.defaultBaseSizeId, set.notes, set.isActive ? 1 : 0, set.updatedAt, set.id],
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM size_sets WHERE id = ?', [id]);
  }

  async replaceItems(sizeSetId: string, items: readonly SizeSetItem[]): Promise<void> {
    await this.db.execute('DELETE FROM size_set_items WHERE size_set_id = ?', [sizeSetId]);
    for (const item of items) {
      await this.db.execute(
        `INSERT INTO size_set_items (id, size_set_id, size_id, sort_order, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [item.id, item.sizeSetId, item.sizeId, item.sortOrder, item.isActive ? 1 : 0, item.createdAt, item.updatedAt],
      );
    }
  }
}

const MODEL_SIZE_SELECT = `
  SELECT ms.*, z.label, z.size_type, z.sort_order AS general_order
  FROM model_sizes ms JOIN sizes z ON z.id = ms.size_id`;

const toModelSizeView = (row: SqlRow): ModelSizeView => ({
  id: asUuid(row['id']),
  modelId: asUuid(row['model_id']),
  sizeId: asUuid(row['size_id']),
  sortOrder: asNumber(row['sort_order']),
  isActive: row['is_active'] === 1,
  source: row['source'] === null ? null : (row['source'] as ModelSizeSource),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
  label: asText(row['label']),
  sizeType: row['size_type'] as SizeType,
  generalOrder: asNumber(row['general_order']),
});

export class SqliteModelSizeRepository implements ModelSizeRepository {
  constructor(private readonly db: SqlExecutor) {}

  async listByModel(modelId: string): Promise<ModelSizeView[]> {
    return (await this.db.select(`${MODEL_SIZE_SELECT} WHERE ms.model_id = ? ORDER BY ms.sort_order`, [modelId])).map(toModelSizeView);
  }

  async get(id: string): Promise<ModelSizeView | null> {
    const [row] = await this.db.select(`${MODEL_SIZE_SELECT} WHERE ms.id = ?`, [id]);
    return row ? toModelSizeView(row) : null;
  }

  async insert(s: ModelSize): Promise<void> {
    await this.db.execute(
      `INSERT INTO model_sizes (id, model_id, size_id, sort_order, is_active, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [s.id, s.modelId, s.sizeId, s.sortOrder, s.isActive ? 1 : 0, s.source, s.createdAt, s.updatedAt],
    );
  }

  // model_id and size_id never change; a different size is a new row (BR-06).
  async update(s: ModelSize): Promise<void> {
    await this.db.execute('UPDATE model_sizes SET sort_order = ?, is_active = ?, source = ?, updated_at = ? WHERE id = ?', [
      s.sortOrder,
      s.isActive ? 1 : 0,
      s.source,
      s.updatedAt,
      s.id,
    ]);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM model_sizes WHERE id = ?', [id]);
  }
}
