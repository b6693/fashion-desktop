import type { BackupKind } from '../../domain/backup/Backup';

// Backups of the database (D-08, docs/00-architecture.md §11; capability canBackupLocally). The backup
// folder comes from AppSettingsService; "appData" is the program's own folder (before a migration, or a
// safety backup when the backup folder is not available). Failures: FILE_ERROR with details.reason.

export interface BackupManifest {
  readonly folderName: string;
  readonly appVersion: string;
  readonly schemaVersion: number;
  readonly createdAt: string;
  readonly kind: BackupKind;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export type BackupTarget = 'backupFolder' | 'appData';

export interface BackupService {
  /** The backup folder is chosen and reachable now (an external drive may be unplugged). */
  isAvailable(): Promise<boolean>;
  create(target: BackupTarget, options: { readonly kind: BackupKind; readonly folderName: string; readonly createdAt: string; readonly appVersion: string }): Promise<BackupManifest>;
  /** D-08: keeps the newest backups made by the program; returns the removed folder names. */
  prune(target: BackupTarget, keep: number): Promise<readonly string[]>;
}
