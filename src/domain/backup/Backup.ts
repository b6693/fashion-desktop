import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';

// Backups (D-08, BR-17; docs/00-architecture.md §11, docs/03-data-model.md §26).

export const BACKUP_KINDS = ['manual', 'automatic', 'pre_restore', 'pre_migration'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];

export const BACKUP_OPERATIONS = ['backup', 'restore'] as const;
export type BackupOperation = (typeof BACKUP_OPERATIONS)[number];

/** D-08 (2026-11-16). */
export const BACKUP_POLICY = { keep: 14, keepPreMigration: 5, autoEveryHours: 24, warnAfterDays: 7 } as const;

export interface BackupRecord {
  readonly id: Uuid;
  readonly operation: BackupOperation;
  readonly kind: BackupKind;
  readonly status: 'success' | 'failed';
  /** The backup folder name – never a path. */
  readonly fileName: string | null;
  readonly includesFiles: boolean;
  readonly sizeBytes: number | null;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly checksumSha256: string | null;
  readonly errorMessage: string | null;
  readonly startedAt: IsoDateTime;
  readonly finishedAt: IsoDateTime | null;
}

/** "MiddaTova-2026-11-16_081530" from a local time stamp "2026-11-16_081530"; names sort by time. */
export const backupFolderName = (localStamp: string): string => `MiddaTova-${localStamp}`;

const HOUR = 3_600_000;

/** D-08: at most once a day – 24 hours after the last successful backup (manual or automatic). */
export const isAutoBackupDue = (lastSuccessAt: IsoDateTime | null, now: IsoDateTime): boolean =>
  lastSuccessAt === null || Date.parse(now) - Date.parse(lastSuccessAt) >= BACKUP_POLICY.autoEveryHours * HOUR;

export type BackupWarning = 'no_folder' | 'never' | 'old' | null;

/** D-08: warn after 7 days without a backup, or when there is data but never a backup / no folder. */
export const backupWarning = (input: { readonly folderSet: boolean; readonly lastSuccessAt: IsoDateTime | null; readonly hasData: boolean; readonly now: IsoDateTime }): BackupWarning => {
  if (!input.hasData) return null;
  if (!input.folderSet) return 'no_folder';
  if (input.lastSuccessAt === null) return 'never';
  return Date.parse(input.now) - Date.parse(input.lastSuccessAt) >= BACKUP_POLICY.warnAfterDays * 24 * HOUR ? 'old' : null;
};
