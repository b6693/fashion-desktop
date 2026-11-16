import { invoke } from '@tauri-apps/api/core';
import type { AppSettingsService } from '../../../ports/services/AppSettingsService';
import type { BackupManifest, BackupService, BackupTarget } from '../../../ports/services/BackupService';
import type { BackupKind } from '../../../domain/backup/Backup';
import { AppErrorException, appError } from '../../../shared/AppError';
import { backupInvoke } from './backupInvoke';

// D-08: backups into the backup folder of this computer (device settings), or the program's own folder
// (%APPDATA%\com.middatova.app\backups) before a migration and as a safety copy when the drive is unplugged.

export class TauriBackupService implements BackupService {
  constructor(
    private readonly settings: AppSettingsService,
    private readonly appDataBackups: string,
  ) {}

  private async dir(target: BackupTarget): Promise<string> {
    if (target === 'appData') return this.appDataBackups;
    const dir = (await this.settings.getDeviceSettings()).backupDir;
    if (!dir) throw new AppErrorException(appError('VALIDATION_FAILED', 'backup_dir_not_set', { reason: 'backup_dir_not_set' }));
    return dir;
  }

  async isAvailable(): Promise<boolean> {
    const dir = (await this.settings.getDeviceSettings()).backupDir;
    return dir ? invoke<boolean>('backup_dir_available', { dir }) : false;
  }

  async create(target: BackupTarget, options: { kind: BackupKind; folderName: string; createdAt: string; appVersion: string }): Promise<BackupManifest> {
    // Only the program's own folder is created on demand; an unplugged drive stays an error.
    return backupInvoke<BackupManifest>('backup_create', {
      dir: await this.dir(target),
      folderName: options.folderName,
      kind: options.kind,
      appVersion: options.appVersion,
      createdAt: options.createdAt,
      createDir: target === 'appData',
    });
  }

  async prune(target: BackupTarget, keep: number): Promise<readonly string[]> {
    return backupInvoke<string[]>('backup_prune', { dir: await this.dir(target), keep });
  }
}
