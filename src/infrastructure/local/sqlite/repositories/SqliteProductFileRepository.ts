import type { FileReference, FileType, StorageProvider } from '../../../../domain/files/FileReference';
import type { ModelStatus } from '../../../../domain/models/Model';
import type { ProductFile, ProductFileFile, ProductFileModel, ProductFileStatus } from '../../../../domain/productFiles/ProductFile';
import type {
  ProductFileFileView,
  ProductFileListFilter,
  ProductFileModelView,
  ProductFileRepository,
  ProductFileSummary,
} from '../../../../ports/repositories/ProductFileRepository';
import type { SqlExecutor, SqlRow, SqlValue } from '../SqlExecutor';
import { asNumber, asNumberOrNull, asText, asTextOrNull, asTime, asUuid } from './rows';

// Product files, their models and linked files (docs/03-data-model.md §21–22א; D-06, D-09).

const REFERENCE_COLUMNS = (alias: string, prefix: string) =>
  ['id', 'storage_provider', 'storage_key', 'display_name', 'file_type', 'mime_type', 'size_bytes', 'created_at', 'updated_at']
    .map((c) => `${alias}.${c} AS ${prefix}${c}`)
    .join(', ');

const toReference = (row: SqlRow, prefix: string): FileReference => ({
  id: asUuid(row[`${prefix}id`]),
  storageProvider: row[`${prefix}storage_provider`] as StorageProvider,
  storageKey: asText(row[`${prefix}storage_key`]),
  displayName: asText(row[`${prefix}display_name`]),
  fileType: row[`${prefix}file_type`] as FileType,
  mimeType: asTextOrNull(row[`${prefix}mime_type`]),
  sizeBytes: asNumberOrNull(row[`${prefix}size_bytes`]),
  createdAt: asTime(row[`${prefix}created_at`]),
  updatedAt: asTime(row[`${prefix}updated_at`]),
});

const SUMMARY_SELECT = `
  SELECT p.*, c.name AS client_name, s.name AS season_name,
         (SELECT COUNT(*) FROM product_file_models l WHERE l.product_file_id = p.id) AS model_count,
         ${REFERENCE_COLUMNS('f', 'f_')}
  FROM product_files p
  JOIN clients c ON c.id = p.client_id
  JOIN seasons s ON s.id = p.season_id
  LEFT JOIN file_references f ON f.id = p.folder_file_reference_id`;

const toProductFile = (row: SqlRow): ProductFile => ({
  id: asUuid(row['id']),
  clientId: asUuid(row['client_id']),
  seasonId: asUuid(row['season_id']),
  name: asText(row['name']),
  status: row['status'] as ProductFileStatus,
  notes: asTextOrNull(row['notes']),
  folderFileReferenceId: row['folder_file_reference_id'] === null ? null : asUuid(row['folder_file_reference_id']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const toSummary = (row: SqlRow): ProductFileSummary => ({
  ...toProductFile(row),
  clientName: asText(row['client_name']),
  seasonName: asText(row['season_name']),
  modelCount: asNumber(row['model_count']),
  folder: row['f_id'] === null ? null : toReference(row, 'f_'),
});

const toLink = (row: SqlRow): ProductFileModelView => ({
  id: asUuid(row['id']),
  productFileId: asUuid(row['product_file_id']),
  modelId: asUuid(row['model_id']),
  sortOrder: asNumber(row['sort_order']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
  modelName: asText(row['model_name']),
  modelNumber: asTextOrNull(row['model_number']),
  modelStatus: row['model_status'] as ModelStatus,
});

const FILE_SELECT = `SELECT x.*, ${REFERENCE_COLUMNS('r', 'r_')} FROM product_file_files x JOIN file_references r ON r.id = x.file_reference_id`;

const toFile = (row: SqlRow): ProductFileFileView => ({
  id: asUuid(row['id']),
  productFileId: asUuid(row['product_file_id']),
  fileReferenceId: asUuid(row['file_reference_id']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
  reference: toReference(row, 'r_'),
});

export class SqliteProductFileRepository implements ProductFileRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(filter: ProductFileListFilter): Promise<ProductFileSummary[]> {
    const where: string[] = [];
    const values: SqlValue[] = [];
    if (filter.clientId) {
      where.push('p.client_id = ?');
      values.push(filter.clientId);
    }
    if (filter.seasonId) {
      where.push('p.season_id = ?');
      values.push(filter.seasonId);
    }
    if (filter.status) {
      where.push('p.status = ?');
      values.push(filter.status);
    }
    if (!filter.includeArchived) where.push("p.status <> 'archived'");
    const sql = `${SUMMARY_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY p.name COLLATE NOCASE`;
    return (await this.db.select(sql, values)).map(toSummary);
  }

  async get(id: string): Promise<ProductFileSummary | null> {
    const [row] = await this.db.select(`${SUMMARY_SELECT} WHERE p.id = ?`, [id]);
    return row ? toSummary(row) : null;
  }

  async findByName(seasonId: string, name: string): Promise<ProductFile | null> {
    const [row] = await this.db.select('SELECT * FROM product_files WHERE season_id = ? AND name = ? COLLATE NOCASE', [seasonId, name.trim()]);
    return row ? toProductFile(row) : null;
  }

  async insert(p: ProductFile): Promise<void> {
    await this.db.execute(
      `INSERT INTO product_files (id, client_id, season_id, name, status, notes, folder_file_reference_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.id, p.clientId, p.seasonId, p.name, p.status, p.notes, p.folderFileReferenceId, p.createdAt, p.updatedAt],
    );
  }

  async update(p: ProductFile): Promise<void> {
    await this.db.execute(
      'UPDATE product_files SET season_id = ?, name = ?, status = ?, notes = ?, folder_file_reference_id = ?, updated_at = ? WHERE id = ?',
      [p.seasonId, p.name, p.status, p.notes, p.folderFileReferenceId, p.updatedAt, p.id],
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM product_files WHERE id = ?', [id]);
  }

  async listModels(productFileId: string): Promise<ProductFileModelView[]> {
    const rows = await this.db.select(
      `SELECT l.*, m.name AS model_name, m.model_number AS model_number, m.status AS model_status
       FROM product_file_models l JOIN models m ON m.id = l.model_id
       WHERE l.product_file_id = ? ORDER BY l.sort_order`,
      [productFileId],
    );
    return rows.map(toLink);
  }

  async findByModel(modelId: string): Promise<ProductFileSummary | null> {
    const [row] = await this.db.select(`${SUMMARY_SELECT} WHERE p.id = (SELECT product_file_id FROM product_file_models WHERE model_id = ?)`, [modelId]);
    return row ? toSummary(row) : null;
  }

  async insertModel(l: ProductFileModel): Promise<void> {
    await this.db.execute(
      'INSERT INTO product_file_models (id, product_file_id, model_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [l.id, l.productFileId, l.modelId, l.sortOrder, l.createdAt, l.updatedAt],
    );
  }

  async updateModel(l: ProductFileModel): Promise<void> {
    await this.db.execute('UPDATE product_file_models SET sort_order = ?, updated_at = ? WHERE id = ?', [l.sortOrder, l.updatedAt, l.id]);
  }

  async deleteModel(linkId: string): Promise<void> {
    await this.db.execute('DELETE FROM product_file_models WHERE id = ?', [linkId]);
  }

  async listFiles(productFileId: string): Promise<ProductFileFileView[]> {
    return (await this.db.select(`${FILE_SELECT} WHERE x.product_file_id = ? ORDER BY x.created_at, x.rowid`, [productFileId])).map(toFile);
  }

  async getFile(id: string): Promise<ProductFileFileView | null> {
    const [row] = await this.db.select(`${FILE_SELECT} WHERE x.id = ?`, [id]);
    return row ? toFile(row) : null;
  }

  async insertFile(f: ProductFileFile): Promise<void> {
    await this.db.execute('INSERT INTO product_file_files (id, product_file_id, file_reference_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
      f.id,
      f.productFileId,
      f.fileReferenceId,
      f.createdAt,
      f.updatedAt,
    ]);
  }

  async deleteFile(id: string): Promise<void> {
    await this.db.execute('DELETE FROM product_file_files WHERE id = ?', [id]);
  }
}
