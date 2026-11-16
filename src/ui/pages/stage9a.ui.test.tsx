import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { BackupStatus } from '../../application/UseCases';
import type { BackupRecord } from '../../domain/backup/Backup';
import type { VerifiedBackup } from '../../ports/services/RestoreService';
import type { RuntimeCapabilities } from '../../ports/RuntimeCapabilities';
import { appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { err, ok } from '../../shared/Result';
import type { IsoDateTime } from '../../shared/time';
import { fill } from '../features/labels';
import { he } from '../i18n/he';
import { formatDateTime } from '../lib/format';
import { mockUseCases, renderApp } from '../testing/renderApp';

// Stage 9א screens with mocked use cases: backup screen, restore, first-run wizard, dashboard warning
// (docs/02 §12, §1; D-08, BR-17; AT-20 – AT-22).

const T = '2026-11-16T08:15:30.000Z' as IsoDateTime;
const t = he.backup;
const LOCAL: Partial<RuntimeCapabilities> = { canBackupLocally: true, canRestoreLocally: true, canPickLocalFolder: true };

const record: BackupRecord = {
  id: '00000000-0000-4000-8000-000000000001' as Uuid,
  operation: 'backup',
  kind: 'manual',
  status: 'success',
  fileName: 'MiddaTova-2026-11-16_081530',
  includesFiles: false,
  sizeBytes: 40960,
  schemaVersion: 12,
  appVersion: '0.1.0',
  checksumSha256: 'ab',
  errorMessage: null,
  startedAt: T,
  finishedAt: T,
};
const status = (extra: Partial<BackupStatus> = {}): BackupStatus => ({
  backupDir: 'E:\\גיבויים',
  available: true,
  autoOnExit: true,
  lastBackupAt: T,
  warning: null,
  history: [record],
  ...extra,
});
const manifest: VerifiedBackup = { counts: { clients: 2, models: 7, versions: 4 }, folderName: 'MiddaTova-2026-11-10_090000', appVersion: '0.1.0', schemaVersion: 12, createdAt: '2026-11-10T09:00:00.000Z', kind: 'manual', sizeBytes: 1, sha256: 'x' };

describe('backup screen (docs/02 §12)', () => {
  it('shows the folder, the last backup and the history; "backup now" reports the new folder', async () => {
    const backupNow = vi.fn(async () => ok({ ...manifest, folderName: 'MiddaTova-2026-11-16_090000' }));
    renderApp('/backup', mockUseCases({ backup: { status: vi.fn(async () => ok(status())), backupNow } }), LOCAL);

    expect(await screen.findByText('E:\\גיבויים')).toBeInTheDocument();
    expect(screen.getByText(fill(t.lastBackup, { date: formatDateTime(T) }))).toBeInTheDocument();
    expect(screen.getByText('MiddaTova-2026-11-16_081530')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: t.autoOnExit })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: t.backupNow }));
    expect(await screen.findByText(fill(t.created, { name: 'MiddaTova-2026-11-16_090000' }))).toBeInTheDocument();
  });

  it('an unplugged drive and the warning are shown; turning off the automatic backup', async () => {
    const setAutoOnExit = vi.fn(async () => ok(status({ autoOnExit: false })));
    renderApp('/backup', mockUseCases({ backup: { status: vi.fn(async () => ok(status({ available: false, warning: 'old' }))), setAutoOnExit } }), LOCAL);
    expect(await screen.findByText(t.unavailable)).toBeInTheDocument();
    expect(screen.getByText(t.warnings.old)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: t.autoOnExit }));
    expect(setAutoOnExit).toHaveBeenCalledWith(false);
  });

  it('restore: the chosen backup is summarised; confirm restores; a damaged backup shows why', async () => {
    const chooseRestore = vi.fn().mockResolvedValueOnce(ok({ handle: 'E:\\b', manifest })).mockResolvedValueOnce(err(appError('FILE_ERROR', 'x', { reason: 'backup_damaged' })));
    const restore = vi.fn(async () => ok(manifest));
    renderApp('/backup', mockUseCases({ backup: { status: vi.fn(async () => ok(status())), chooseRestore, restore } }), LOCAL);

    await userEvent.click(await screen.findByRole('button', { name: t.chooseBackup }));
    const dialog = screen.getByRole('dialog', { name: t.confirmTitle });
    expect(within(dialog).getByText(fill(t.confirmText, { date: formatDateTime(manifest.createdAt), version: '0.1.0', clients: 2, models: 7, versions: 4 }))).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: t.confirm }));
    expect(restore).toHaveBeenCalledWith('E:\\b');

    await userEvent.click(within(dialog).getByRole('button', { name: he.app.cancel }));
    await userEvent.click(screen.getByRole('button', { name: t.chooseBackup }));
    expect(await screen.findByText(he.rules.backup_damaged)).toBeInTheDocument();
  });

  it('local actions are hidden where the runtime cannot', async () => {
    renderApp('/backup', mockUseCases({ backup: { status: vi.fn(async () => ok(status())) } }), {});
    expect(await screen.findByText('E:\\גיבויים')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.backupNow })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.chooseBackup })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.changeFolder })).not.toBeInTheDocument();
  });
});

describe('first run and dashboard (AT-22, D-08)', () => {
  const summary = { activeClientCount: 0, openModelCount: 0, outstandingPayments: [], overduePayments: [], activeTimer: null, awaitingSample: { count: 0, models: [] }, awaitingCorrections: { count: 0, models: [] } };

  it('an empty database opens the wizard; choosing folders and finishing returns to the dashboard', async () => {
    // Needed until the setup is completed – by state, not by call order.
    let setupDone = false;
    const completeSetup = vi.fn(async () => {
      setupDone = true;
      return ok(null);
    });
    const firstRun = vi.fn(async () => ok({ needed: !setupDone }));
    const useCases = mockUseCases({
      dashboard: { getSummary: vi.fn(async () => ok(summary)) },
      backup: { firstRun, status: vi.fn(async () => ok(status({ warning: null }))), completeSetup, chooseFolder: vi.fn(async () => ok(status({ backupDir: 'F:\\גיבוי' }))) },
      settings: { chooseWorkspace: vi.fn(async () => ok({ workspaceRoot: 'C:\\', backupDir: null })) },
    });
    const { router } = renderApp('/', useCases, LOCAL);

    await waitFor(() => expect(router.state.location.pathname).toBe('/welcome'));
    await userEvent.click(await screen.findByRole('button', { name: he.welcome.chooseWorkspace }));
    expect(await screen.findByText(fill(he.welcome.chosen, { path: 'C:\\' }))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: he.welcome.chooseBackup }));
    expect(await screen.findByText(fill(he.welcome.chosen, { path: 'F:\\גיבוי' }))).toBeInTheDocument();
    expect(screen.getByRole('region', { name: he.welcome.restoreTitle })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: he.welcome.done }));
    expect(completeSetup).toHaveBeenCalled();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('the dashboard warns when there is no recent backup, with a link to the backup screen', async () => {
    renderApp(
      '/',
      mockUseCases({
        dashboard: { getSummary: vi.fn(async () => ok({ ...summary, activeClientCount: 1 })) },
        backup: { firstRun: vi.fn(async () => ok({ needed: false })), status: vi.fn(async () => ok(status({ warning: 'never', lastBackupAt: null, history: [] }))) },
      }),
    );
    expect(await screen.findByText(t.warnings.never, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.toBackup })).toHaveAttribute('href', '/backup');
  });
});
