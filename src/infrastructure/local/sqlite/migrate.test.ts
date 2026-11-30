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

  it('brings an empty database to the latest version (13) with the stage 0–9 tables', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);

    const outcome = await runMigrations(executor, MIGRATIONS, testLogger);

    expect(LATEST_SCHEMA_VERSION).toBe(13);
    expect(outcome).toEqual({ fromVersion: 0, toVersion: 13 });
    expect(await readSchemaVersion(executor)).toBe(13);
    const tables = await executor.select<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    expect(tables.map((t) => t.name)).toEqual([
      'application_settings',
      'backup_history',
      'clients',
      'file_references',
      'manual_grading_rules',
      'master_manual_grading_rules',
      'master_model_parameters',
      'master_models',
      'master_range_grading_rules',
      'measurement_versions',
      'model_categories',
      'model_files',
      'model_parameters',
      'model_sizes',
      'model_types',
      'models',
      'parameter_dictionary',
      'payments',
      'product_file_files',
      'product_file_models',
      'product_files',
      'range_grading_rules',
      'seasons',
      'size_set_items',
      'size_sets',
      'sizes',
      'time_entries',
      'version_values',
      'working_table_values',
    ]);
    expect(await executor.select('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('upgrades a stage 0 database (version 1) to the latest version and keeps its data', async () => {
    const executor = withErrorMapping(db.open());
    await runMigrations(executor, MIGRATIONS.slice(0, 1), testLogger);
    await executor.execute(
      "INSERT INTO application_settings (key, value, created_at, updated_at) VALUES ('diagnostics.launchStats', '{\"launchCount\":3}', 'x', 'x')",
    );

    const outcome = await runMigrations(executor, MIGRATIONS, testLogger);

    expect(outcome).toEqual({ fromVersion: 1, toVersion: LATEST_SCHEMA_VERSION });
    expect(await executor.select('SELECT value FROM application_settings')).toEqual([{ value: '{"launchCount":3}' }]);
  });

  it('upgrades a stage 1 database (version 2): existing models keep a NULL base size and no sizes (D-20)', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);
    await runMigrations(executor, MIGRATIONS.slice(0, 2), testLogger);
    const T = '2026-10-20T08:00:00.000Z';
    await executor.execute("INSERT INTO clients (id, name, status, created_at, updated_at) VALUES ('c1', 'א', 'active', ?, ?)", [T, T]);
    await executor.execute("INSERT INTO seasons (id, client_id, name, status, created_at, updated_at) VALUES ('s1', 'c1', 'חורף', 'active', ?, ?)", [T, T]);
    await executor.execute(
      `INSERT INTO models (id, client_id, season_id, name, status, model_type_id, source_type, created_at, updated_at)
       VALUES ('m1', 'c1', 's1', 'דגם', 'draft', '5d0f7a3e-1c2b-4e6a-9f10-000000000101', 'scratch', ?, ?)`,
      [T, T],
    );

    expect(await runMigrations(executor, MIGRATIONS, testLogger)).toEqual({ fromVersion: 2, toVersion: LATEST_SCHEMA_VERSION });
    expect(await executor.select('SELECT id, name, initial_size_set_id, base_size_id FROM models')).toEqual([
      { id: 'm1', name: 'דגם', initial_size_set_id: null, base_size_id: null },
    ]);
    expect(await executor.select('SELECT COUNT(*) AS n FROM sizes')).toEqual([{ n: 0 }]); // no initial sizes
    expect(await executor.select('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('upgrades a stage 2 database (version 3): models and sizes are kept, parameter tables are empty', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);
    await runMigrations(executor, MIGRATIONS.slice(0, 3), testLogger);
    await executor.execute(
      "INSERT INTO sizes (id, label, sort_order, size_type, is_active, created_at, updated_at) VALUES ('z1', '6', 1, 'numeric', 1, 'x', 'x')",
    );

    expect(await runMigrations(executor, MIGRATIONS, testLogger)).toEqual({ fromVersion: 3, toVersion: LATEST_SCHEMA_VERSION });
    expect(await executor.select('SELECT label FROM sizes')).toEqual([{ label: '6' }]);
    expect(await executor.select('SELECT COUNT(*) AS n FROM parameter_dictionary')).toEqual([{ n: 0 }]); // no initial entries
    expect(await executor.select('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('upgrades a stage 3 database (version 4): the working table starts empty', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);
    await runMigrations(executor, MIGRATIONS.slice(0, 4), testLogger);

    expect(await runMigrations(executor, MIGRATIONS, testLogger)).toEqual({ fromVersion: 4, toVersion: LATEST_SCHEMA_VERSION });
    expect(await executor.select('SELECT COUNT(*) AS n FROM working_table_values')).toEqual([{ n: 0 }]);
  });

  it('upgrades a stage 4 database (version 5): cells get empty correction marks, no versions (0006)', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);
    await runMigrations(executor, MIGRATIONS.slice(0, 5), testLogger);

    expect(await runMigrations(executor, MIGRATIONS, testLogger)).toEqual({ fromVersion: 5, toVersion: LATEST_SCHEMA_VERSION });
    const columns = await executor.select<{ name: string }>("SELECT name FROM pragma_table_info('working_table_values')");
    expect(columns.map((c) => c.name)).toEqual(expect.arrayContaining(['correction_type', 'correction_note']));
    expect(columns.map((c) => c.name)).not.toContain('last_version_id');
    expect(await executor.select('SELECT COUNT(*) AS n FROM measurement_versions')).toEqual([{ n: 0 }]);
  });

  it('upgrades a stage 5 database (version 6): models keep their data with empty sources, the source triggers apply (0007)', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);
    await runMigrations(executor, MIGRATIONS.slice(0, 6), testLogger);
    const t = '2026-11-09T08:00:00.000Z';
    await executor.execute("INSERT INTO clients (id, name, created_at, updated_at) VALUES ('c1', 'לקוחה', ?, ?)", [t, t]);
    await executor.execute("INSERT INTO seasons (id, client_id, name, created_at, updated_at) VALUES ('s1', 'c1', 'חורף', ?, ?)", [t, t]);
    const typeId = (await executor.select<{ id: string }>('SELECT id FROM model_types LIMIT 1'))[0]?.id ?? '';
    await executor.execute(
      "INSERT INTO models (id, client_id, season_id, name, model_type_id, source_type, created_at, updated_at) VALUES ('m1', 'c1', 's1', 'סרפן', ?, 'scratch', ?, ?)",
      [typeId, t, t],
    );

    expect(await runMigrations(executor, MIGRATIONS, testLogger)).toEqual({ fromVersion: 6, toVersion: LATEST_SCHEMA_VERSION });
    expect(await executor.select('SELECT name, source_type, source_master_model_id, source_model_id FROM models')).toEqual([
      { name: 'סרפן', source_type: 'scratch', source_master_model_id: null, source_model_id: null },
    ]);
    const parameterColumns = await executor.select<{ name: string }>("SELECT name FROM pragma_table_info('model_parameters')");
    expect(parameterColumns.map((c) => c.name)).toEqual(expect.arrayContaining(['source_master_parameter_id', 'source_model_parameter_id']));
    // A duplicate without its source, or a change of source, is refused by the triggers.
    await expect(
      executor.execute(
        "INSERT INTO models (id, client_id, season_id, name, model_type_id, source_type, created_at, updated_at) VALUES ('m2', 'c1', 's1', 'שכפול', ?, 'duplicate', ?, ?)",
        [typeId, t, t],
      ),
    ).rejects.toThrow();
    await expect(executor.execute("UPDATE models SET source_type = 'duplicate', source_model_id = 'm1' WHERE id = 'm1'")).rejects.toThrow();
    expect(await executor.select('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('upgrades a version 12 database (0013, D-42): clients are billed per model, charges have no month, bad values are refused', async () => {
    const executor = withErrorMapping(db.open());
    await configureConnection(executor);
    await runMigrations(executor, MIGRATIONS.slice(0, 12), testLogger);
    const t = '2026-11-30T08:00:00.000Z';
    await executor.execute("INSERT INTO clients (id, name, created_at, updated_at) VALUES ('c1', 'לקוחה', ?, ?)", [t, t]);
    await executor.execute(
      "INSERT INTO payments (id, client_id, billing_stage, amount_minor, created_at, updated_at) VALUES ('p1', 'c1', 'other', 100000, ?, ?)",
      [t, t],
    );

    expect(await runMigrations(executor, MIGRATIONS, testLogger)).toEqual({ fromVersion: 12, toVersion: LATEST_SCHEMA_VERSION });
    expect(await executor.select('SELECT name, billing_type FROM clients')).toEqual([{ name: 'לקוחה', billing_type: 'per_model' }]);
    expect(await executor.select('SELECT id, billing_month FROM payments')).toEqual([{ id: 'p1', billing_month: null }]);
    await executor.execute("UPDATE clients SET billing_type = 'monthly' WHERE id = 'c1'");
    await executor.execute("UPDATE payments SET billing_month = '2026-11' WHERE id = 'p1'");
    await expect(executor.execute("UPDATE clients SET billing_type = 'weekly' WHERE id = 'c1'")).rejects.toThrow();
    for (const month of ['2026-13', '2026-00', '2026-1', '11/2026']) {
      await expect(executor.execute('UPDATE payments SET billing_month = ? WHERE id = ?', [month, 'p1'])).rejects.toThrow();
    }
    expect(await executor.select('SELECT billing_month FROM payments')).toEqual([{ billing_month: '2026-11' }]);
  });

  it('seeds the initial model types and categories (D-25)', async () => {
    const executor = withErrorMapping(db.open());
    await runMigrations(executor, MIGRATIONS, testLogger);

    const types = await executor.select('SELECT name FROM model_types ORDER BY sort_order');
    const categories = await executor.select('SELECT name FROM model_categories ORDER BY sort_order');
    expect(types.map((r) => r['name'])).toEqual(['סרפן', 'גולף', 'חצאית']);
    expect(categories.map((r) => r['name'])).toEqual(['בייבי', 'ילדות', 'נערות']);
  });

  it('is idempotent: a second run changes nothing', async () => {
    const executor = withErrorMapping(db.open());
    await runMigrations(executor, MIGRATIONS, testLogger);

    const second = await runMigrations(executor, MIGRATIONS, testLogger);

    expect(second).toEqual({ fromVersion: LATEST_SCHEMA_VERSION, toVersion: LATEST_SCHEMA_VERSION });
    expect(await readSchemaVersion(executor)).toBe(LATEST_SCHEMA_VERSION);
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
    expect(error.details).toEqual({ databaseVersion: 99, supportedVersion: LATEST_SCHEMA_VERSION });
    expect(await readSchemaVersion(executor)).toBe(99);
  });

  it('rolls back a failing migration completely and keeps the previous version', async () => {
    const executor = withErrorMapping(db.open());
    const broken: Migration[] = [
      ...MIGRATIONS,
      { version: LATEST_SCHEMA_VERSION + 1, name: 'broken', sql: 'CREATE TABLE half_done (id TEXT) STRICT; SELECT * FROM missing_table;' },
    ];

    const error = await appErrorOf(runMigrations(executor, broken, testLogger));

    expect(error.code).toBe('DB_MIGRATION_FAILED');
    expect(error.details).toEqual({ version: LATEST_SCHEMA_VERSION + 1, name: 'broken' });
    expect(await readSchemaVersion(executor)).toBe(LATEST_SCHEMA_VERSION);
    expect(await executor.select("SELECT name FROM sqlite_master WHERE name = 'half_done'")).toEqual([]);
  });

  it('rejects a migration list with gaps', async () => {
    const executor = withErrorMapping(db.open());
    const gap: Migration[] = [{ version: 2, name: '0002_x', sql: 'SELECT 1;' }];

    expect((await appErrorOf(runMigrations(executor, gap, testLogger))).code).toBe('DB_MIGRATION_FAILED');
  });
});
