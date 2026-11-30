import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeWorkspace } from '../../../application/testing/fakeWorkspace';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { value } from '../../../application/testing/setupUseCases';
import { readSchemaVersion, runMigrations } from './migrate';
import { LATEST_SCHEMA_VERSION, MIGRATIONS } from './migrations';
import { openDatabase } from './openDatabase';
import { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 9א against real SQLite files (node:sqlite): backup_history, the backup before a migration, and a
// consistent copy (VACUUM INTO – what the Rust backup does) that opens with the same data and relative file
// keys on another computer (BR-17, D-08, D-09; AT-20 – AT-22).

const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002

describe('stage 9א on SQLite', () => {
  let db: TempDatabase;

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  const useCasesOn = async (executor: NodeSqlExecutor, workspace: FakeWorkspace, location: string) => {
    const opened = await openDatabase(executor, { databaseLocation: location, logger: testLogger });
    return createUseCases({
      uow: opened.uow,
      diagnostics: opened.diagnostics,
      clock: new FakeClock('2026-11-16T08:00:00.000Z'),
      ids: new SequentialIds(),
      logger: silentLogger,
      appInfo: { name: 'MiddaTova', version: '0.1.0' },
      fileService: workspace,
      dialogService: workspace,
      appSettings: workspace,
    });
  };

  it('a backup is made before migrating an existing database – not for a new one, not when up to date', async () => {
    const hook = vi.fn(async () => undefined);
    const fresh = db.open();
    await runMigrations(fresh, MIGRATIONS, testLogger, hook);
    expect(hook).not.toHaveBeenCalled();
    await runMigrations(fresh, MIGRATIONS, testLogger, hook);
    expect(hook).not.toHaveBeenCalled();

    const older = new NodeSqlExecutor(join(db.path, '..', 'older.db'));
    await runMigrations(older, MIGRATIONS.slice(0, 11), testLogger);
    await runMigrations(older, MIGRATIONS, testLogger, hook);
    expect(hook).toHaveBeenCalledWith(11, LATEST_SCHEMA_VERSION);
    // A failed backup stops the migration: the schema stays as it was.
    const another = new NodeSqlExecutor(join(db.path, '..', 'another.db'));
    await runMigrations(another, MIGRATIONS.slice(0, 11), testLogger);
    await expect(runMigrations(another, MIGRATIONS, testLogger, async () => Promise.reject(new Error('drive gone')))).rejects.toThrow('drive gone');
    expect(await readSchemaVersion(another)).toBe(11);
    older.close();
    another.close();
  });

  it('history rows persist; the copy has the same data, and relative file keys resolve under another workspace folder', async () => {
    const workspace = new FakeWorkspace();
    workspace.entries.set('ארנסטר/קיץ 27 רוזס/אילוסטרטור/נייסי.ai', new Uint8Array([1]));
    const raw = db.open();
    const useCases = await useCasesOn(raw, workspace, db.path);
    const client = value(await useCases.clients.create({ name: 'ארנסטר' }));
    const season = value(await useCases.seasons.create(client.id, { name: 'קיץ 27 רוזס' }));
    const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
    const model = value(await useCases.models.create({ clientId: client.id, seasonId: season.id, name: 'נייסי', modelTypeId: SARAFAN, sizeIds: [size.id], baseSizeId: size.id }));
    workspace.picks.push('ws:ארנסטר/קיץ 27 רוזס/אילוסטרטור/נייסי.ai');
    value(await useCases.files.attach(model.id));
    await raw.execute(
      "INSERT INTO backup_history (id, operation, kind, status, file_name, schema_version, app_version, started_at) VALUES ('h1', 'backup', 'manual', 'success', 'MiddaTova-2026-11-16_080000', 12, '0.1.0', '2026-11-16T08:00:00.000Z')",
    );
    await expect(
      raw.execute("INSERT INTO backup_history (id, operation, kind, status, file_name, schema_version, app_version, started_at) VALUES ('h2', 'backup', 'manual', 'success', 'E:/x', 12, '0.1.0', 'x')"),
    ).rejects.toThrow();

    // The backup copy (as backup.rs makes it), opened as the database of another computer.
    const copyPath = join(db.path, '..', 'copy.db');
    await raw.execute('VACUUM INTO ?', [copyPath]);
    const copy = new NodeSqlExecutor(copyPath);
    const elsewhere = new FakeWorkspace();
    elsewhere.settings = { workspaceRoot: 'D:\\עבודה במחשב חדש', backupDir: null };
    for (const [key, data] of workspace.entries) elsewhere.entries.set(key, data);
    const restored = await useCasesOn(copy, elsewhere, copyPath);

    expect(value(await restored.models.list({})).map((m) => m.name)).toEqual(['נייסי']);
    expect(value(await restored.files.list(model.id)).files.map((f) => [f.reference.storageKey, f.missing])).toEqual([['ארנסטר/קיץ 27 רוזס/אילוסטרטור/נייסי.ai', false]]);
    expect(value(await restored.backup.status()).history.map((r) => r.fileName)).toEqual(['MiddaTova-2026-11-16_080000']);
    expect(await copy.select('PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
    copy.close();
  });
});
