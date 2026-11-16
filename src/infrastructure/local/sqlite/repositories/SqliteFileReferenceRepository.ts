import type { FileReference, FileType, ModelFile, ModelFileRole, StorageProvider } from '../../../../domain/files/FileReference';
import type { FileReferenceRepository, ModelFileView } from '../../../../ports/repositories/FileReferenceRepository';
import type { SqlExecutor, SqlRow } from '../SqlExecutor';
import { asNumberOrNull, asText, asTextOrNull, asTime, asUuid } from './rows';

// File references and model files (docs/03-data-model.md §5, §5א). Never touches the disk.

const toReference = (row: SqlRow, prefix = ''): FileReference => ({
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

const toView = (row: SqlRow): ModelFileView => ({
  id: asUuid(row['id']),
  modelId: asUuid(row['model_id']),
  fileReferenceId: asUuid(row['file_reference_id']),
  role: row['role'] as ModelFileRole,
  notes: asTextOrNull(row['notes']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
  reference: toReference(row, 'r_'),
});

const VIEW_SELECT = `
  SELECT f.*, r.id AS r_id, r.storage_provider AS r_storage_provider, r.storage_key AS r_storage_key,
         r.display_name AS r_display_name, r.file_type AS r_file_type, r.mime_type AS r_mime_type,
         r.size_bytes AS r_size_bytes, r.created_at AS r_created_at, r.updated_at AS r_updated_at
  FROM model_files f JOIN file_references r ON r.id = f.file_reference_id`;

export class SqliteFileReferenceRepository implements FileReferenceRepository {
  constructor(private readonly db: SqlExecutor) {}

  async getReference(id: string): Promise<FileReference | null> {
    const [row] = await this.db.select('SELECT * FROM file_references WHERE id = ?', [id]);
    return row ? toReference(row) : null;
  }

  async findByKey(storageKey: string): Promise<FileReference | null> {
    const [row] = await this.db.select("SELECT * FROM file_references WHERE storage_provider = 'local' AND storage_key = ?", [storageKey]);
    return row ? toReference(row) : null;
  }

  async insertReference(r: FileReference): Promise<void> {
    await this.db.execute(
      `INSERT INTO file_references (id, storage_provider, storage_key, display_name, file_type, mime_type, size_bytes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.id, r.storageProvider, r.storageKey, r.displayName, r.fileType, r.mimeType, r.sizeBytes, r.createdAt, r.updatedAt],
    );
  }

  async updateReference(r: FileReference): Promise<void> {
    await this.db.execute(
      'UPDATE file_references SET storage_key = ?, display_name = ?, file_type = ?, mime_type = ?, size_bytes = ?, updated_at = ? WHERE id = ?',
      [r.storageKey, r.displayName, r.fileType, r.mimeType, r.sizeBytes, r.updatedAt, r.id],
    );
  }

  async deleteReference(id: string): Promise<void> {
    await this.db.execute('DELETE FROM file_references WHERE id = ?', [id]);
  }

  async countUsage(id: string): Promise<number> {
    const [row] = await this.db.select(
      `SELECT (SELECT COUNT(*) FROM model_files WHERE file_reference_id = ?)
            + (SELECT COUNT(*) FROM models WHERE folder_file_reference_id = ?)
            + (SELECT COUNT(*) FROM payments WHERE accounting_doc_file_id = ?)
            + (SELECT COUNT(*) FROM product_files WHERE folder_file_reference_id = ?)
            + (SELECT COUNT(*) FROM product_file_files WHERE file_reference_id = ?) AS n`,
      [id, id, id, id, id],
    );
    return Number(row?.['n'] ?? 0);
  }

  async listModelFiles(modelId: string): Promise<ModelFileView[]> {
    return (await this.db.select(`${VIEW_SELECT} WHERE f.model_id = ? ORDER BY f.created_at, f.rowid`, [modelId])).map(toView);
  }

  async getModelFile(id: string): Promise<ModelFileView | null> {
    const [row] = await this.db.select(`${VIEW_SELECT} WHERE f.id = ?`, [id]);
    return row ? toView(row) : null;
  }

  async insertModelFile(f: ModelFile): Promise<void> {
    await this.db.execute(
      'INSERT INTO model_files (id, model_id, file_reference_id, role, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [f.id, f.modelId, f.fileReferenceId, f.role, f.notes, f.createdAt, f.updatedAt],
    );
  }

  async updateModelFile(f: ModelFile): Promise<void> {
    await this.db.execute('UPDATE model_files SET role = ?, notes = ?, updated_at = ? WHERE id = ?', [f.role, f.notes, f.updatedAt, f.id]);
  }

  async deleteModelFile(id: string): Promise<void> {
    await this.db.execute('DELETE FROM model_files WHERE id = ?', [id]);
  }

  async getModelFolder(modelId: string): Promise<FileReference | null> {
    const [row] = await this.db.select(
      'SELECT r.* FROM models m JOIN file_references r ON r.id = m.folder_file_reference_id WHERE m.id = ?',
      [modelId],
    );
    return row ? toReference(row) : null;
  }

  async setModelFolder(modelId: string, referenceId: string | null): Promise<void> {
    await this.db.execute('UPDATE models SET folder_file_reference_id = ? WHERE id = ?', [referenceId, modelId]);
  }
}
