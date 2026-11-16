import type { BackupManifest } from '../../../ports/services/BackupService';
import type { RestoreService, VerifiedBackup } from '../../../ports/services/RestoreService';
import { BACKUP_COUNT_TABLES, toBackupCounts } from '../sqlite/backupCounts';
import { backupInvoke } from './backupInvoke';

// BR-17: checks and restores a backup folder chosen in the dialog; restart = reload the window, which runs
// the start-up again (PRAGMAs, migrations, pending restore record).

export class TauriRestoreService implements RestoreService {
  constructor(private readonly supportedSchema: number) {}

  async verify(handle: string): Promise<VerifiedBackup> {
    const result = await backupInvoke<BackupManifest & { counts: Record<string, number> }>('backup_verify', {
      path: handle,
      supportedSchema: this.supportedSchema,
      countTables: Object.values(BACKUP_COUNT_TABLES),
    });
    return { ...result, counts: toBackupCounts(result.counts) };
  }

  restore(handle: string): Promise<BackupManifest> {
    return backupInvoke('backup_restore', { path: handle, supportedSchema: this.supportedSchema });
  }

  async restart(): Promise<void> {
    window.location.reload();
  }
}
