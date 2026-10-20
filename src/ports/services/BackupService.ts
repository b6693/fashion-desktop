// Interface only. Implemented in stage 9 (backup policy: D-08).

export type BackupKind = 'manual' | 'automatic' | 'pre_restore' | 'pre_migration';

export interface BackupResult {
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly checksumSha256: string;
}

export interface BackupService {
  createBackup(options: { readonly kind: BackupKind; readonly includeFiles: boolean }): Promise<BackupResult>;
  verifyBackup(fileName: string): Promise<boolean>;
}
