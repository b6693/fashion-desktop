import type { BackupManifest } from './BackupService';

// Restoring a backup (BR-17, docs/00-architecture.md §11; capability canRestoreLocally). The handle comes
// from DialogService.pickFolder. Failures: FILE_ERROR with details.reason (backup_damaged, backup_too_new…).

/** What the backup holds – shown in the restore summary (AT-21). */
export interface BackupCounts {
  readonly clients: number;
  readonly models: number;
  readonly versions: number;
}

export interface VerifiedBackup extends BackupManifest {
  readonly counts: BackupCounts;
}

export interface RestoreService {
  /** Checks the backup without changing anything; returns it with its row counts. */
  verify(handle: string): Promise<VerifiedBackup>;
  /** Checks again and replaces the database. The safety backup is made by the use case before. */
  restore(handle: string): Promise<BackupManifest>;
  /** Starts the program again on the restored database (migrations run as on every start). */
  restart(): Promise<void>;
}
