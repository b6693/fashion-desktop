import { getName, getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { appDataDir, join } from '@tauri-apps/api/path';
import { backupFolderName } from '../../../domain/backup/Backup';
import { AppErrorException, appError } from '../../../shared/AppError';
import type { AppServices } from '../../../application/AppServices';
import { createUseCases } from '../../../application/createUseCases';
import { openDatabase } from '../sqlite/openDatabase';
import { CryptoIdGenerator } from './CryptoIdGenerator';
import { SystemClock } from './SystemClock';
import { TauriLogger } from './TauriLogger';
import { TauriExportService } from './TauriExportService';
import { WebViewClipboardService } from './WebViewClipboardService';
import { TauriAppSettingsService } from './TauriAppSettingsService';
import { TauriBackupService } from './TauriBackupService';
import { TauriRestoreService } from './TauriRestoreService';
import { registerExitBackup } from './exitBackup';
import { LATEST_SCHEMA_VERSION } from '../sqlite/migrations';
import { TauriDialogService } from './TauriDialogService';
import { TauriExternalApplicationService } from './TauriExternalApplicationService';
import { TauriFileService } from './TauriFileService';
import { TauriImportService } from './TauriImportService';
import { TauriSqlExecutor } from './TauriSqlExecutor';
import { localCapabilities } from './capabilities';

/**
 * Assembles the local (Windows / Tauri) implementation: SQLite bridge → PRAGMAs → migrations →
 * UnitOfWork → use cases. Called only from the composition root (src/main.tsx).
 */
export const createLocalServices = async (): Promise<AppServices> => {
  if (!isTauri()) {
    throw new AppErrorException(
      appError('CAPABILITY_UNAVAILABLE', 'The local services require the desktop application (Tauri).'),
    );
  }

  const logger = new TauriLogger();
  // Same location the Rust host opens (src-tauri/src/lib.rs); shown on screen only.
  const databaseLocation = await join(await appDataDir(), 'data', 'app.db');

  try {
    const appInfo = { name: await getName(), version: await getVersion() };
    const appSettings = new TauriAppSettingsService();
    const clock = new SystemClock();
    const backupService = new TauriBackupService(appSettings, await join(await appDataDir(), 'backups'));
    // BR-17: a backup of the existing database before it is migrated – a failed backup stops the start.
    const beforeMigrate = async (fromVersion: number, toVersion: number) => {
      const manifest = await backupService.create('appData', { kind: 'pre_migration', folderName: backupFolderName(clock.localStamp()), createdAt: clock.now(), appVersion: appInfo.version });
      await backupService.prune('appData', 5).catch(() => undefined);
      logger.info('backup before migration', { fromVersion, toVersion, folderName: manifest.folderName });
    };
    const { uow, diagnostics, migration } = await openDatabase(new TauriSqlExecutor(), { databaseLocation, logger, beforeMigrate });
    logger.info('application started', { version: appInfo.version, schemaVersion: migration.toVersion });

    const useCases = createUseCases({
      uow,
      diagnostics,
      clock,
      ids: new CryptoIdGenerator(),
      logger,
      appInfo,
      exportService: new TauriExportService(),
      importService: new TauriImportService(),
      clipboardService: new WebViewClipboardService(),
      appSettings,
      fileService: new TauriFileService(appSettings),
      dialogService: new TauriDialogService(),
      externalApps: new TauriExternalApplicationService(appSettings),
      backupService,
      restoreService: new TauriRestoreService(LATEST_SCHEMA_VERSION),
    });
    await useCases.system.recordAppLaunch();
    await useCases.backup.completePendingRestore();
    await registerExitBackup(() => useCases.backup.onExit());

    return { useCases, capabilities: localCapabilities };
  } catch (cause) {
    logger.error('startup failed', { message: cause instanceof Error ? cause.message : String(cause) });
    throw cause;
  }
};
