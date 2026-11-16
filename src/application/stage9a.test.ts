import { describe, expect, it } from 'vitest';
import { backupFolderName, backupWarning, isAutoBackupDue, type BackupKind } from '../domain/backup/Backup';
import { AppErrorException, appError } from '../shared/AppError';
import type { IsoDateTime } from '../shared/time';
import type { BackupManifest, BackupService, BackupTarget } from '../ports/services/BackupService';
import type { RestoreService } from '../ports/services/RestoreService';
import { createUseCases } from './createUseCases';
import { FakeWorkspace } from './testing/fakeWorkspace';
import { FakeClock, InMemoryUnitOfWork, SequentialIds, fakeDiagnostics, silentLogger } from './testing/fakes';
import { failure, value } from './testing/setupUseCases';

// Stage 9א – backup and restore use cases with fake services (D-08, BR-17; docs/02-ui-spec.md §12; AT-20 – AT-22).

const at = (iso: string) => iso as IsoDateTime;

describe('backup rules (domain)', () => {
  it('folder names sort by time; the automatic backup is due after 24 hours', () => {
    expect(backupFolderName('2026-11-16_081530')).toBe('MiddaTova-2026-11-16_081530');
    expect(isAutoBackupDue(null, at('2026-11-16T08:00:00.000Z'))).toBe(true);
    expect(isAutoBackupDue(at('2026-11-15T09:00:00.000Z'), at('2026-11-16T08:00:00.000Z'))).toBe(false);
    expect(isAutoBackupDue(at('2026-11-15T08:00:00.000Z'), at('2026-11-16T08:00:00.000Z'))).toBe(true);
  });

  it('warns without a folder, never backed up, or after 7 days – only when there is data', () => {
    const now = at('2026-11-16T08:00:00.000Z');
    expect(backupWarning({ folderSet: false, lastSuccessAt: null, hasData: false, now })).toBeNull();
    expect(backupWarning({ folderSet: false, lastSuccessAt: null, hasData: true, now })).toBe('no_folder');
    expect(backupWarning({ folderSet: true, lastSuccessAt: null, hasData: true, now })).toBe('never');
    expect(backupWarning({ folderSet: true, lastSuccessAt: at('2026-11-10T08:00:00.000Z'), hasData: true, now })).toBeNull();
    expect(backupWarning({ folderSet: true, lastSuccessAt: at('2026-11-09T08:00:00.000Z'), hasData: true, now })).toBe('old');
  });
});

/** Backups in memory: folders per target; restoring returns the manifest of the chosen backup. */
class FakeBackups implements BackupService, RestoreService {
  available = true;
  failCreate = false;
  readonly folders: Record<BackupTarget, string[]> = { backupFolder: [], appData: [] };
  readonly backups = new Map<string, BackupManifest>();
  restored: string[] = [];
  restarts = 0;

  async isAvailable() {
    return this.available;
  }
  async create(target: BackupTarget, o: { kind: BackupKind; folderName: string; createdAt: string; appVersion: string }) {
    if (this.failCreate) throw new AppErrorException(appError('FILE_ERROR', 'disk full', { reason: 'backup_failed' }));
    if (target === 'backupFolder' && !this.available) throw new AppErrorException(appError('FILE_ERROR', 'gone', { reason: 'backup_dir_unavailable' }));
    const manifest: BackupManifest = { folderName: o.folderName, appVersion: o.appVersion, schemaVersion: 12, createdAt: o.createdAt, kind: o.kind, sizeBytes: 4096, sha256: 'ab'.repeat(32) };
    this.folders[target].push(o.folderName);
    this.backups.set(o.folderName, manifest);
    return manifest;
  }
  async prune(target: BackupTarget, keep: number) {
    const sorted = [...this.folders[target]].sort();
    const removed = sorted.slice(0, Math.max(0, sorted.length - keep));
    this.folders[target] = sorted.slice(removed.length);
    return removed;
  }
  async verify(handle: string) {
    const manifest = this.backups.get(handle);
    if (!manifest) throw new AppErrorException(appError('FILE_ERROR', 'no', { reason: 'backup_not_a_backup' }));
    return { ...manifest, counts: { clients: 2, models: 5, versions: 3 } };
  }
  async restore(handle: string) {
    const manifest = await this.verify(handle);
    this.restored.push(handle);
    return manifest;
  }
  async restart() {
    this.restarts += 1;
  }
}

const seed = async (options: { withServices?: boolean } = {}) => {
  const uow = new InMemoryUnitOfWork();
  const clock = new FakeClock('2026-11-16T08:15:30.000Z');
  const workspace = new FakeWorkspace();
  workspace.settings = { workspaceRoot: null, backupDir: 'E:\\גיבויים' };
  const backups = new FakeBackups();
  const services = options.withServices === false ? {} : { backupService: backups, restoreService: backups, dialogService: workspace, appSettings: workspace };
  const useCases = createUseCases({ uow, clock, diagnostics: fakeDiagnostics({ schemaVersion: 12 }), ids: new SequentialIds(), logger: silentLogger, appInfo: { name: 'MiddaTova', version: '0.1.0' }, ...services });
  return { uow, clock, workspace, backups, useCases };
};

describe('backup now (AT-20)', () => {
  it('creates a backup in the backup folder, records it, keeps the last 14', async () => {
    const { useCases, backups, clock } = await seed();
    const manifest = value(await useCases.backup.backupNow());
    expect(manifest).toMatchObject({ folderName: 'MiddaTova-2026-11-16_081530', kind: 'manual', schemaVersion: 12 });
    const status = value(await useCases.backup.status());
    expect(status.history[0]).toMatchObject({ operation: 'backup', kind: 'manual', status: 'success', fileName: 'MiddaTova-2026-11-16_081530', sizeBytes: 4096, includesFiles: false });
    expect(status).toMatchObject({ backupDir: 'E:\\גיבויים', available: true, autoOnExit: true, lastBackupAt: '2026-11-16T08:15:30.000Z' });

    for (let i = 1; i <= 15; i += 1) {
      clock.set(`2026-11-17T08:${String(i).padStart(2, '0')}:00.000Z`);
      value(await useCases.backup.backupNow());
    }
    expect(backups.folders.backupFolder).toHaveLength(14);
    expect(backups.folders.backupFolder[0]).toBe('MiddaTova-2026-11-17_080200');
  });

  it('no folder, an unplugged drive and a failure: a clear reason; the failure is recorded', async () => {
    const { useCases, backups, workspace } = await seed();
    backups.available = false;
    expect(failure(await useCases.backup.backupNow()).details).toEqual({ reason: 'backup_dir_unavailable' });
    backups.available = true;
    backups.failCreate = true;
    expect(failure(await useCases.backup.backupNow()).details).toEqual({ reason: 'backup_failed' });
    expect(value(await useCases.backup.status()).history[0]).toMatchObject({ status: 'failed', errorMessage: 'disk full' });
    workspace.settings = { workspaceRoot: null, backupDir: null };
    expect(failure(await useCases.backup.backupNow()).details).toEqual({ reason: 'backup_dir_not_set' });
  });

  it('a runtime without backup: unavailable; the status still shows', async () => {
    const { useCases } = await seed({ withServices: false });
    expect(failure(await useCases.backup.backupNow()).code).toBe('CAPABILITY_UNAVAILABLE');
    expect(value(await useCases.backup.status())).toMatchObject({ backupDir: null, available: false });
  });

  it('chooses the backup folder through the dialog', async () => {
    const { useCases, workspace } = await seed();
    workspace.picks.push('F:\\גיבוי מידה טובה');
    expect(value(await useCases.backup.chooseFolder())?.backupDir).toBe('F:\\גיבוי מידה טובה');
  });
});

describe('automatic backup on exit (D-08)', () => {
  it('once a day: done, then skipped until 24 hours passed; off by the setting', async () => {
    const { useCases, clock } = await seed();
    expect(value(await useCases.backup.onExit())).toBe('done');
    clock.set('2026-11-16T20:00:00.000Z');
    expect(value(await useCases.backup.onExit())).toBe('skipped');
    clock.set('2026-11-17T08:16:00.000Z');
    expect(value(await useCases.backup.onExit())).toBe('done');
    expect(value(await useCases.backup.status()).history.map((r) => r.kind)).toEqual(['automatic', 'automatic']);

    value(await useCases.backup.setAutoOnExit(false));
    clock.set('2026-11-19T08:00:00.000Z');
    expect(value(await useCases.backup.onExit())).toBe('skipped');
  });

  it('an unplugged drive or a failure never fails closing', async () => {
    const { useCases, backups } = await seed();
    backups.available = false;
    expect(value(await useCases.backup.onExit())).toBe('skipped');
    backups.available = true;
    backups.failCreate = true;
    expect(value(await useCases.backup.onExit())).toBe('failed');
  });
});

describe('restore (BR-17, AT-21, AT-22)', () => {
  it('checks the chosen backup, makes a safety backup, restores, restarts; the restore is recorded after the restart', async () => {
    const { useCases, backups, workspace, clock } = await seed();
    const old = value(await useCases.backup.backupNow());
    clock.set('2026-11-18T10:00:00.000Z');
    workspace.picks.push(old.folderName);

    const chosen = value(await useCases.backup.chooseRestore());
    expect(chosen?.manifest.folderName).toBe(old.folderName);
    expect(chosen?.manifest.counts).toEqual({ clients: 2, models: 5, versions: 3 });
    value(await useCases.backup.restore(chosen?.handle ?? ''));
    expect(backups.restored).toEqual([old.folderName]);
    expect(backups.restarts).toBe(1);
    expect(value(await useCases.backup.status()).history[0]).toMatchObject({ kind: 'pre_restore', status: 'success' });
    expect(workspace.settings.pendingRestore).toMatchObject({ folderName: old.folderName, schemaVersion: 12 });

    expect(value(await useCases.backup.completePendingRestore())).toBe(true);
    expect(value(await useCases.backup.status()).history[0]).toMatchObject({ operation: 'restore', fileName: old.folderName });
    expect(workspace.settings.pendingRestore).toBeNull();
    expect(value(await useCases.backup.completePendingRestore())).toBe(false);
  });

  it('without the backup drive the safety backup goes to the program folder', async () => {
    const { useCases, backups, workspace } = await seed();
    const old = value(await useCases.backup.backupNow());
    backups.available = false;
    value(await useCases.backup.restore(old.folderName));
    expect(backups.folders.appData).toHaveLength(1);
    expect(workspace.settings.setupCompleted).toBe(true);
  });

  it('a backup that does not verify is refused before anything changes', async () => {
    const { useCases, backups, workspace } = await seed();
    workspace.picks.push('C:\\סתם תיקייה');
    expect(failure(await useCases.backup.chooseRestore()).details).toEqual({ reason: 'backup_not_a_backup' });
    expect(failure(await useCases.backup.restore('C:\\סתם תיקייה')).details).toEqual({ reason: 'backup_not_a_backup' });
    expect(backups.restored).toEqual([]);
    expect(backups.restarts).toBe(0);
  });
});

describe('first run (AT-22)', () => {
  it('needed for an empty database until completed; not when there is data', async () => {
    const { useCases } = await seed();
    expect(value(await useCases.backup.firstRun())).toEqual({ needed: true });
    value(await useCases.backup.completeSetup());
    expect(value(await useCases.backup.firstRun())).toEqual({ needed: false });

    const other = await seed();
    value(await other.useCases.clients.create({ name: 'ארנסטר' }));
    expect(value(await other.useCases.backup.firstRun())).toEqual({ needed: false });
    expect(value(await other.useCases.backup.status()).warning).toBe('never');
  });
});
