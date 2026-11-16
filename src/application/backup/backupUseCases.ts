import { BACKUP_POLICY, backupFolderName, backupWarning, isAutoBackupDue, type BackupKind, type BackupRecord } from '../../domain/backup/Backup';
import { AppErrorException, appError, toAppError } from '../../shared/AppError';
import type { IsoDateTime } from '../../shared/time';
import type { UnitOfWork } from '../../ports/UnitOfWork';
import type { AppSettingsService } from '../../ports/services/AppSettingsService';
import type { BackupManifest, BackupService, BackupTarget } from '../../ports/services/BackupService';
import type { Clock } from '../../ports/services/Clock';
import type { DatabaseDiagnostics } from '../../ports/services/DatabaseDiagnostics';
import type { DialogService } from '../../ports/services/DialogService';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { RestoreService } from '../../ports/services/RestoreService';
import type { AppInfo } from '../system/getSystemInfo';
import type { BackupStatus, BackupUseCases, ExitBackupOutcome } from '../UseCases';
import { createRunner, ruleViolation } from '../common/useCaseRunner';

// Backup and restore (D-08, BR-17; docs/02-ui-spec.md §12). Disk work is done by BackupService / RestoreService;
// every backup and restore is recorded in backup_history.

export interface BackupDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  readonly diagnostics: DatabaseDiagnostics;
  readonly appInfo: AppInfo;
  readonly backupService?: BackupService;
  readonly restoreService?: RestoreService;
  readonly dialogService?: DialogService;
  readonly appSettings?: AppSettingsService;
}

/** Portable setting (application_settings): automatic backup when the program closes – on by default (D-08). */
export const AUTO_ON_EXIT_KEY = 'backup.autoOnExit';
const HISTORY_SHOWN = 30;

const unavailable = () => new AppErrorException(appError('CAPABILITY_UNAVAILABLE', 'backup is not available'));
const messageOf = (cause: unknown) => toAppError(cause).message;

export const makeBackupUseCases = (deps: BackupDeps): BackupUseCases => {
  const { uow, clock, ids, logger, diagnostics, appInfo, backupService, restoreService, dialogService, appSettings } = deps;
  const run = createRunner(logger);

  const services = () => {
    if (!backupService || !appSettings) throw unavailable();
    return { backup: backupService, settings: appSettings };
  };

  const record = (fields: Omit<BackupRecord, 'id' | 'includesFiles'>) => uow.run((repos) => repos.backupHistory.insert({ id: ids.newId(), includesFiles: false, ...fields }));

  /** A backup with its history row; a failure is recorded too and rethrown. */
  const backupInto = async (target: BackupTarget, kind: BackupKind): Promise<BackupManifest> => {
    const { backup } = services();
    const startedAt = clock.now();
    const schemaVersion = (await diagnostics.getInfo()).schemaVersion;
    const base = { operation: 'backup' as const, kind, schemaVersion, appVersion: appInfo.version, startedAt };
    try {
      const manifest = await backup.create(target, { kind, folderName: backupFolderName(clock.localStamp()), createdAt: startedAt, appVersion: appInfo.version });
      await record({ ...base, status: 'success', fileName: manifest.folderName, sizeBytes: manifest.sizeBytes, checksumSha256: manifest.sha256, errorMessage: null, finishedAt: clock.now() });
      await backup.prune(target, target === 'appData' ? BACKUP_POLICY.keepPreMigration : BACKUP_POLICY.keep).catch((cause: unknown) => {
        logger.warn('backup prune failed', { message: messageOf(cause) });
        return [];
      });
      logger.info('backup created', { kind, target, sizeBytes: manifest.sizeBytes });
      return manifest;
    } catch (cause) {
      await record({ ...base, status: 'failed', fileName: null, sizeBytes: null, checksumSha256: null, errorMessage: messageOf(cause).slice(0, 500), finishedAt: clock.now() }).catch(() => undefined);
      throw cause;
    }
  };

  const autoOnExit = async () => {
    const setting = await uow.run((repos) => repos.applicationSettings.get(AUTO_ON_EXIT_KEY));
    return setting?.value !== false;
  };

  const status = async (): Promise<BackupStatus> => {
    const settings = appSettings ? await appSettings.getDeviceSettings() : null;
    const folderSet = Boolean(settings?.backupDir);
    const { last, history, hasData } = await uow.run(async (repos) => ({
      last: await repos.backupHistory.lastSuccessfulBackup(),
      history: await repos.backupHistory.list(HISTORY_SHOWN),
      hasData: (await repos.clients.list({})).length > 0,
    }));
    return {
      backupDir: settings?.backupDir ?? null,
      available: folderSet && backupService ? await backupService.isAvailable() : false,
      autoOnExit: await autoOnExit(),
      lastBackupAt: last?.finishedAt ?? last?.startedAt ?? null,
      warning: backupWarning({ folderSet, lastSuccessAt: last?.finishedAt ?? last?.startedAt ?? null, hasData, now: clock.now() }),
      history,
    };
  };

  return {
    status: () => run('backup.status', status),

    chooseFolder: () =>
      run('backup.chooseFolder', async () => {
        const { settings } = services();
        if (!dialogService) throw unavailable();
        const folder = await dialogService.pickFolder('backup');
        if (folder === null) return null;
        await settings.updateDeviceSettings({ backupDir: folder });
        logger.info('backup folder chosen');
        return status();
      }),

    setAutoOnExit: (enabled) =>
      run('backup.setAutoOnExit', async () => {
        await uow.run((repos) => repos.applicationSettings.set(AUTO_ON_EXIT_KEY, enabled, clock.now()));
        return status();
      }),

    backupNow: () =>
      run('backup.backupNow', async () => {
        const { backup, settings } = services();
        if (!(await settings.getDeviceSettings()).backupDir) throw ruleViolation('backup_dir_not_set');
        if (!(await backup.isAvailable())) throw ruleViolation('backup_dir_unavailable');
        return backupInto('backupFolder', 'manual');
      }),

    /** D-08: never blocks closing – every problem ends in "skipped" or "failed". */
    onExit: () =>
      run('backup.onExit', async (): Promise<ExitBackupOutcome> => {
        try {
          if (!backupService || !appSettings || !(await autoOnExit())) return 'skipped';
          if (!(await appSettings.getDeviceSettings()).backupDir || !(await backupService.isAvailable())) return 'skipped';
          const last = await uow.run((repos) => repos.backupHistory.lastSuccessfulBackup());
          if (!isAutoBackupDue(last?.finishedAt ?? last?.startedAt ?? null, clock.now())) return 'skipped';
          await backupInto('backupFolder', 'automatic');
          return 'done';
        } catch (cause) {
          logger.warn('automatic backup failed', { message: messageOf(cause) });
          return 'failed';
        }
      }),

    chooseRestore: () =>
      run('backup.chooseRestore', async () => {
        if (!restoreService || !dialogService) throw unavailable();
        const handle = await dialogService.pickFolder('restore');
        if (handle === null) return null;
        return { handle, manifest: await restoreService.verify(handle) };
      }),

    restore: (handle) =>
      run('backup.restore', async () => {
        const { backup, settings } = services();
        if (!restoreService) throw unavailable();
        // BR-17: a safety backup of the current state first – to the backup folder, or the program's folder.
        const target: BackupTarget = (await settings.getDeviceSettings()).backupDir && (await backup.isAvailable()) ? 'backupFolder' : 'appData';
        await backupInto(target, 'pre_restore');
        const startedAt = clock.now();
        const manifest = await restoreService.restore(handle);
        await settings.updateDeviceSettings({
          setupCompleted: true,
          pendingRestore: {
            folderName: manifest.folderName,
            schemaVersion: manifest.schemaVersion,
            appVersion: manifest.appVersion,
            checksumSha256: manifest.sha256,
            sizeBytes: manifest.sizeBytes,
            startedAt,
            finishedAt: clock.now(),
          },
        });
        logger.info('database restored', { folderName: manifest.folderName, schemaVersion: manifest.schemaVersion });
        await restoreService.restart();
        return manifest;
      }),

    completePendingRestore: () =>
      run('backup.completePendingRestore', async () => {
        const pending = appSettings ? (await appSettings.getDeviceSettings()).pendingRestore : null;
        if (!pending || !appSettings) return false;
        await record({
          operation: 'restore',
          kind: 'manual',
          status: 'success',
          fileName: pending.folderName,
          sizeBytes: pending.sizeBytes,
          schemaVersion: pending.schemaVersion,
          appVersion: pending.appVersion,
          checksumSha256: pending.checksumSha256,
          errorMessage: null,
          startedAt: pending.startedAt as IsoDateTime,
          finishedAt: pending.finishedAt as IsoDateTime,
        });
        await appSettings.updateDeviceSettings({ pendingRestore: null });
        return true;
      }),

    firstRun: () =>
      run('backup.firstRun', async () => {
        if (!appSettings) return { needed: false };
        const settings = await appSettings.getDeviceSettings();
        if (settings.setupCompleted) return { needed: false };
        const hasData = await uow.run(async (repos) => (await repos.clients.list({})).length > 0);
        return { needed: !hasData };
      }),

    completeSetup: () =>
      run('backup.completeSetup', async () => {
        if (appSettings) await appSettings.updateDeviceSettings({ setupCompleted: true });
        return null;
      }),
  };
};
