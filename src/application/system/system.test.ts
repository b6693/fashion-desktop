import { describe, expect, it } from 'vitest';
import { createUseCases } from '../createUseCases';
import {
  FakeClock,
  InMemoryUnitOfWork,
  SequentialIds,
  fakeDiagnostics,
  silentLogger,
} from '../testing/fakes';
import type { DatabaseDiagnostics } from '../../ports/services/DatabaseDiagnostics';

const setup = (options: { uow?: InMemoryUnitOfWork; diagnostics?: DatabaseDiagnostics } = {}) => {
  const uow = options.uow ?? new InMemoryUnitOfWork();
  const clock = new FakeClock();
  const useCases = createUseCases({
    uow,
    clock,
    diagnostics: options.diagnostics ?? fakeDiagnostics(),
    ids: new SequentialIds(),
    logger: silentLogger,
    appInfo: { name: 'MiddaTova', version: '0.1.0' },
  });
  return { uow, clock, useCases };
};

describe('recordAppLaunch', () => {
  it('starts at 1 and increments on every launch, keeping the first launch time', async () => {
    const { clock, useCases } = setup();

    const first = await useCases.system.recordAppLaunch();
    clock.set('2026-10-20T08:00:00.000Z');
    const second = await useCases.system.recordAppLaunch();

    expect(first).toEqual({
      ok: true,
      value: { launchCount: 1, firstLaunchAt: '2026-10-19T08:00:00.000Z', lastLaunchAt: '2026-10-19T08:00:00.000Z' },
    });
    expect(second).toEqual({
      ok: true,
      value: { launchCount: 2, firstLaunchAt: '2026-10-19T08:00:00.000Z', lastLaunchAt: '2026-10-20T08:00:00.000Z' },
    });
  });

  it('returns an AppError instead of throwing when storage fails', async () => {
    const uow = new InMemoryUnitOfWork();
    uow.run = async () => {
      throw new Error('disk full');
    };
    const { useCases } = setup({ uow });

    expect(await useCases.system.recordAppLaunch()).toEqual({ ok: false, error: { code: 'INTERNAL', message: 'disk full' } });
  });
});

describe('getSystemInfo', () => {
  it('returns app and database info', async () => {
    const { useCases } = setup();
    const result = await useCases.system.getSystemInfo();
    expect(result.ok && result.value.appName).toBe('MiddaTova');
    expect(result.ok && result.value.database.schemaVersion).toBe(1);
  });
});

describe('runHealthCheck', () => {
  it('passes on a healthy database and leaves no probe keys behind', async () => {
    const { uow, useCases } = setup();
    await useCases.system.recordAppLaunch();

    const result = await useCases.system.runHealthCheck();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.allPassed).toBe(true);
    expect(result.value.checks.map((c) => c.id)).toEqual([
      'foreign_keys',
      'journal_mode',
      'schema_version',
      'transaction_commit',
      'transaction_rollback',
    ]);
    expect(result.value.launchStats?.launchCount).toBe(1);
    expect([...uow.settings.keys()]).toEqual(['diagnostics.launchStats']);
  });

  it('fails the rollback check when writes survive a failed transaction', async () => {
    const { useCases } = setup({ uow: new InMemoryUnitOfWork({ ignoreRollback: true }) });

    const result = await useCases.system.runHealthCheck();

    expect(result.ok && result.value.allPassed).toBe(false);
    const rollback = result.ok ? result.value.checks.find((c) => c.id === 'transaction_rollback') : undefined;
    expect(rollback).toEqual({ id: 'transaction_rollback', passed: false, detail: '2/2' });
  });

  it('reports disabled foreign keys, non-WAL journal and outdated schema', async () => {
    const { useCases } = setup({
      diagnostics: fakeDiagnostics({ foreignKeysEnabled: false, journalMode: 'delete', schemaVersion: 0 }),
    });

    const result = await useCases.system.runHealthCheck();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const failed = result.value.checks.filter((c) => !c.passed).map((c) => c.id);
    expect(failed).toEqual(['foreign_keys', 'journal_mode', 'schema_version']);
  });
});
