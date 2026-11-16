import type { BackupManifest } from '../../../ports/services/BackupService';
import type { RestoreService } from '../../../ports/services/RestoreService';
import { backupInvoke } from './backupInvoke';

// BR-17: checks and restores a backup folder chosen in the dialog; restart = reload the window, which runs
// the start-up again (PRAGMAs, migrations, pending restore record).

export class TauriRestoreService implements RestoreService {
  constructor(private readonly supportedSchema: number) {}

  verify(handle: string): Promise<BackupManifest> {
    return backupInvoke('backup_verify', { path: handle, supportedSchema: this.supportedSchema });
  }

  restore(handle: string): Promise<BackupManifest> {
    return backupInvoke('backup_restore', { path: handle, supportedSchema: this.supportedSchema });
  }

  async restart(): Promise<void> {
    window.location.reload();
  }
}
