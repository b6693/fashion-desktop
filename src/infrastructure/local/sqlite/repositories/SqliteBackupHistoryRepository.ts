import type { BackupKind, BackupOperation, BackupRecord } from '../../../../domain/backup/Backup';
import type { BackupHistoryRepository } from '../../../../ports/repositories/BackupHistoryRepository';
import type { SqlExecutor, SqlRow } from '../SqlExecutor';
import { asNumber, asNumberOrNull, asText, asTextOrNull, asTime, asTimeOrNull, asUuid } from './rows';

// backup_history (docs/03-data-model.md §26). Rows are never changed or deleted.

const toRecord = (row: SqlRow): BackupRecord => ({
  id: asUuid(row['id']),
  operation: row['operation'] as BackupOperation,
  kind: row['kind'] as BackupKind,
  status: row['status'] as 'success' | 'failed',
  fileName: asTextOrNull(row['file_name']),
  includesFiles: row['includes_files'] === 1,
  sizeBytes: asNumberOrNull(row['size_bytes']),
  schemaVersion: asNumber(row['schema_version']),
  appVersion: asText(row['app_version']),
  checksumSha256: asTextOrNull(row['checksum_sha256']),
  errorMessage: asTextOrNull(row['error_message']),
  startedAt: asTime(row['started_at']),
  finishedAt: asTimeOrNull(row['finished_at']),
});

export class SqliteBackupHistoryRepository implements BackupHistoryRepository {
  constructor(private readonly db: SqlExecutor) {}

  async insert(r: BackupRecord): Promise<void> {
    await this.db.execute(
      `INSERT INTO backup_history (id, operation, kind, status, file_name, includes_files, size_bytes, schema_version, app_version,
                                   checksum_sha256, error_message, started_at, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.id, r.operation, r.kind, r.status, r.fileName, r.includesFiles ? 1 : 0, r.sizeBytes, r.schemaVersion, r.appVersion, r.checksumSha256, r.errorMessage, r.startedAt, r.finishedAt],
    );
  }

  async list(limit: number): Promise<BackupRecord[]> {
    return (await this.db.select('SELECT * FROM backup_history ORDER BY started_at DESC, rowid DESC LIMIT ?', [limit])).map(toRecord);
  }

  async lastSuccessfulBackup(): Promise<BackupRecord | null> {
    const [row] = await this.db.select(
      "SELECT * FROM backup_history WHERE operation = 'backup' AND status = 'success' AND kind IN ('manual', 'automatic') ORDER BY started_at DESC, rowid DESC LIMIT 1",
    );
    return row ? toRecord(row) : null;
  }
}
