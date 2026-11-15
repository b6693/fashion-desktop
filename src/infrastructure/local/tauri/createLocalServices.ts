import { getName, getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { appDataDir, join } from '@tauri-apps/api/path';
import { AppErrorException, appError } from '../../../shared/AppError';
import type { AppServices } from '../../../application/AppServices';
import { createUseCases } from '../../../application/createUseCases';
import { openDatabase } from '../sqlite/openDatabase';
import { CryptoIdGenerator } from './CryptoIdGenerator';
import { SystemClock } from './SystemClock';
import { TauriLogger } from './TauriLogger';
import { TauriExportService } from './TauriExportService';
import { TauriAppSettingsService } from './TauriAppSettingsService';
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
    const { uow, diagnostics, migration } = await openDatabase(new TauriSqlExecutor(), { databaseLocation, logger });
    const appInfo = { name: await getName(), version: await getVersion() };
    logger.info('application started', { version: appInfo.version, schemaVersion: migration.toVersion });

    const appSettings = new TauriAppSettingsService();
    const useCases = createUseCases({
      uow,
      diagnostics,
      clock: new SystemClock(),
      ids: new CryptoIdGenerator(),
      logger,
      appInfo,
      exportService: new TauriExportService(),
      importService: new TauriImportService(),
      appSettings,
      fileService: new TauriFileService(appSettings),
      dialogService: new TauriDialogService(),
      externalApps: new TauriExternalApplicationService(appSettings),
    });
    await useCases.system.recordAppLaunch();

    return { useCases, capabilities: localCapabilities };
  } catch (cause) {
    logger.error('startup failed', { message: cause instanceof Error ? cause.message : String(cause) });
    throw cause;
  }
};
