import type { BackupManifest } from './BackupService';

// Restoring a backup (BR-17, docs/00-architecture.md §11; capability canRestoreLocally). The handle comes
// from DialogService.pickFolder. Failures: FILE_ERROR with details.reason (backup_damaged, backup_too_new…).

export interface RestoreService {
  /** Checks the backup without changing anything. */
  verify(handle: string): Promise<BackupManifest>;
  /** Checks again and replaces the database. The safety backup is made by the use case before. */
  restore(handle: string): Promise<BackupManifest>;
  /** Starts the program again on the restored database (migrations run as on every start). */
  restart(): Promise<void>;
}
