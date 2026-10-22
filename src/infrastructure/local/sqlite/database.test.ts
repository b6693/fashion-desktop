import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IsoDateTime } from '../../../shared/time';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { openDatabase } from './openDatabase';
import { LATEST_SCHEMA_VERSION } from './migrations';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

const T1 = '2026-10-19T08:00:00.000Z' as IsoDateTime;
const T2 = '2026-10-19T09:00:00.000Z' as IsoDateTime;

describe('SQLite infrastructure (node:sqlite, temporary file)', () => {
  let db: TempDatabase;
  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  const open = () => openDatabase(db.open(), { databaseLocation: db.path, logger: testLogger });

  describe('ApplicationSettingsRepository', () => {
    it('inserts, reads, updates (keeping created_at) and deletes a JSON setting', async () => {
      const { uow } = await open();

      await uow.run((r) => r.applicationSettings.set('display.decimals', { value: 1 }, T1));
      await uow.run((r) => r.applicationSettings.set('display.decimals', { value: 2 }, T2));

      expect(await uow.run((r) => r.applicationSettings.get('display.decimals'))).toEqual({
        key: 'display.decimals',
        value: { value: 2 },
        createdAt: T1,
        updatedAt: T2,
      });
      await uow.run((r) => r.applicationSettings.delete('display.decimals'));
      expect(await uow.run((r) => r.applicationSettings.get('display.decimals'))).toBeNull();
    });

    it('rejects a value that is not valid JSON (CHECK constraint)', async () => {
      const executor = db.open();
      await openDatabase(executor, { databaseLocation: db.path, logger: testLogger });

      await expect(
        executor.execute(
          "INSERT INTO application_settings (key, value, created_at, updated_at) VALUES ('x', 'not json', ?, ?)",
          [T1, T1],
        ),
      ).rejects.toThrow(/CHECK constraint failed/);
    });
  });

  describe('persistence', () => {
    it('keeps data after the connection is closed and the same file is reopened', async () => {
      const first = db.open();
      const opened = await openDatabase(first, { databaseLocation: db.path, logger: testLogger });
      await opened.uow.run((r) => r.applicationSettings.set('persist.check', 'kept', T1));
      first.close();

      const reopened = await openDatabase(db.open(), { databaseLocation: db.path, logger: testLogger });

      expect(reopened.migration).toEqual({ fromVersion: LATEST_SCHEMA_VERSION, toVersion: LATEST_SCHEMA_VERSION });
      expect((await reopened.uow.run((r) => r.applicationSettings.get('persist.check')))?.value).toBe('kept');
    });

    it('launch counter survives a restart (stage 0 persistence check)', async () => {
      const deps = { clock: new FakeClock(), ids: new SequentialIds(), logger: silentLogger, appInfo: { name: 'MiddaTova', version: '0.1.0' } };
      const first = db.open();
      const run1 = await openDatabase(first, { databaseLocation: db.path, logger: testLogger });
      await createUseCases({ ...deps, uow: run1.uow, diagnostics: run1.diagnostics }).system.recordAppLaunch();
      first.close();

      const run2 = await openDatabase(db.open(), { databaseLocation: db.path, logger: testLogger });
      const second = await createUseCases({ ...deps, uow: run2.uow, diagnostics: run2.diagnostics }).system.recordAppLaunch();

      expect(second.ok && second.value.launchCount).toBe(2);
    });
  });

  describe('SqliteUnitOfWork', () => {
    it('rolls back every write when the work throws', async () => {
      const { uow } = await open();

      await expect(
        uow.run(async (r) => {
          await r.applicationSettings.set('a', 1, T1);
          await r.applicationSettings.set('b', 2, T1);
          throw new Error('fail after two writes');
        }),
      ).rejects.toThrow('fail after two writes');

      expect(await uow.run(async (r) => [await r.applicationSettings.get('a'), await r.applicationSettings.get('b')])).toEqual([
        null,
        null,
      ]);
    });

    it('runs concurrent calls one after another, never interleaved', async () => {
      const { uow } = await open();
      const events: string[] = [];
      const slow = (name: string) =>
        uow.run(async (r) => {
          events.push(`${name}:start`);
          await r.applicationSettings.set(name, name, T1);
          await new Promise((resolve) => setTimeout(resolve, 20));
          events.push(`${name}:end`);
        });

      await Promise.all([slow('first'), slow('second')]);

      expect(events).toEqual(['first:start', 'first:end', 'second:start', 'second:end']);
    });

    it('keeps working after a failed transaction', async () => {
      const { uow } = await open();
      await uow.run(() => Promise.reject(new Error('boom'))).catch(() => undefined);

      await uow.run((r) => r.applicationSettings.set('after', true, T1));

      expect((await uow.run((r) => r.applicationSettings.get('after')))?.value).toBe(true);
    });
  });

  describe('health check against a real database', () => {
    it('passes all checks, including commit and rollback on the same connection', async () => {
      const opened = await open();
      const useCases = createUseCases({
        uow: opened.uow,
        diagnostics: opened.diagnostics,
        clock: new FakeClock(),
        ids: new SequentialIds(),
        logger: silentLogger,
        appInfo: { name: 'MiddaTova', version: '0.1.0' },
      });

      const result = await useCases.system.runHealthCheck();

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.checks.filter((c) => !c.passed)).toEqual([]);
      expect(result.value.database).toMatchObject({ schemaVersion: LATEST_SCHEMA_VERSION, foreignKeysEnabled: true, journalMode: 'wal' });
    });

    it('passes when two checks run concurrently (React StrictMode runs effects twice in dev)', async () => {
      const opened = await open();
      const useCases = createUseCases({
        uow: opened.uow,
        diagnostics: opened.diagnostics,
        clock: new FakeClock(),
        ids: new SequentialIds(),
        logger: silentLogger,
        appInfo: { name: 'MiddaTova', version: '0.1.0' },
      });

      const [first, second] = await Promise.all([useCases.system.runHealthCheck(), useCases.system.runHealthCheck()]);

      for (const result of [first, second]) {
        expect(result.ok && result.value.checks.filter((c) => !c.passed)).toEqual([]);
      }
      const leftovers = await db.open().select("SELECT key FROM application_settings WHERE key LIKE 'diagnostics.selfTest.%'");
      expect(leftovers).toEqual([]);
    });
  });
});
