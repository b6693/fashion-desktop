import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppErrorException } from '../../../shared/AppError';
import { configureConnection } from './connection';
import { withErrorMapping } from './errors';
import { readSchemaVersion, runMigrations } from './migrate';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, type Migration } from './migrations';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

const appErrorOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (cause) {
    if (cause instanceof AppErrorException) return cause.appError;
    throw cause;
  }
  throw new Error('expected an AppErrorException');
};

describe('migrations', () => {
  let db: TempDatabase;
  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('brings an empty database to the latest version (1) with application_settings only', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);

    const outcome = await runMigrations(executor, MIGRATIONS, testLogger);

    expect(LATEST_SCHEMA_VERSION).toBe(1);
    expect(outcome).toEqual({ fromVersion: 0, toVersion: 1 });
    expect(await readSchemaVersion(executor)).toBe(1);
    const tables = await executor.select<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual(['application_settings']);
  });

  it('is idempotent: a second run changes nothing', async () => {
    const executor = withErrorMapping(db.open());
    await runMigrations(executor, MIGRATIONS, testLogger);

    const second = await runMigrations(executor, MIGRATIONS, testLogger);

    expect(second).toEqual({ fromVersion: 1, toVersion: 1 });
    expect(await readSchemaVersion(executor)).toBe(1);
  });

  it('enables foreign keys and WAL on the connection', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);

    expect(await executor.select('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
    expect(await executor.select('PRAGMA journal_mode')).toEqual([{ journal_mode: 'wal' }]);
    expect(await executor.select('PRAGMA busy_timeout')).toEqual([{ timeout: 5000 }]);
  });

  it('refuses a database whose schema is newer than the application', async () => {
    const executor = withErrorMapping(db.open());
    await executor.select('PRAGMA user_version = 99');

    const error = await appErrorOf(runMigrations(executor, MIGRATIONS, testLogger));

    expect(error.code).toBe('DB_SCHEMA_TOO_NEW');
    expect(error.details).toEqual({ databaseVersion: 99, supportedVersion: 1 });
    expect(await readSchemaVersion(executor)).toBe(99);
  });

  it('rolls back a failing migration completely and keeps the previous version', async () => {
    const executor = withErrorMapping(db.open());
    const broken: Migration[] = [
      ...MIGRATIONS,
      { version: 2, name: '0002_broken', sql: 'CREATE TABLE half_done (id TEXT) STRICT; SELECT * FROM missing_table;' },
    ];

    const error = await appErrorOf(runMigrations(executor, broken, testLogger));

    expect(error.code).toBe('DB_MIGRATION_FAILED');
    expect(error.details).toEqual({ version: 2, name: '0002_broken' });
    expect(await readSchemaVersion(executor)).toBe(1);
    expect(await executor.select("SELECT name FROM sqlite_master WHERE name = 'half_done'")).toEqual([]);
  });

  it('rejects a migration list with gaps', async () => {
    const executor = withErrorMapping(db.open());
    const gap: Migration[] = [{ version: 2, name: '0002_x', sql: 'SELECT 1;' }];

    expect((await appErrorOf(runMigrations(executor, gap, testLogger))).code).toBe('DB_MIGRATION_FAILED');
  });
});
