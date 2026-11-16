import type { BackupRecord } from '../../domain/backup/Backup';

// backup_history (docs/03-data-model.md §26).

export interface BackupHistoryRepository {
  insert(record: BackupRecord): Promise<void>;
  /** Newest first. */
  list(limit: number): Promise<BackupRecord[]>;
  /** The last successful manual or automatic backup (D-08: the once-a-day rule and the warning). */
  lastSuccessfulBackup(): Promise<BackupRecord | null>;
}
