import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeWorkspace } from '../../../application/testing/fakeWorkspace';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 8ג against a real SQLite file (node:sqlite): product files, models (one product file per model – D-06),
// linked folder and files (D-09), CASCADE on delete, persistence.

const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const READY = 'ארנסטר/קיץ 27 רוזס/מוכן';

describe('stage 8ג on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;
  const workspace = new FakeWorkspace();

  const open = async () => {
    raw = db.open();
    const opened = await openDatabase(raw, { databaseLocation: db.path, logger: testLogger });
    return createUseCases({
      uow: opened.uow,
      diagnostics: opened.diagnostics,
      clock: new FakeClock('2026-11-16T08:00:00.000Z'),
      ids: new SequentialIds(),
      logger: silentLogger,
      appInfo: { name: 'MiddaTova', version: '0.1.0' },
      fileService: workspace,
      dialogService: workspace,
      externalApps: workspace,
      appSettings: workspace,
    });
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('a product file with models, folder and file survives reopening; the database enforces D-06', async () => {
    workspace.entries.set(READY, null);
    workspace.entries.set(`${READY}/a.pdf`, new Uint8Array([1]));
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'ארנסטר' }));
    const season = value(await useCases.seasons.create(client.id, { name: 'קיץ 27 רוזס' }));
    const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
    const create = async (name: string) =>
      value(await useCases.models.create({ clientId: client.id, seasonId: season.id, name, modelTypeId: SARAFAN, sizeIds: [size.id], baseSizeId: size.id }));
    const a = await create('נייסי');
    const b = await create('גולף');
    const pf = value(await useCases.productFiles.create({ clientId: client.id, seasonId: season.id, name: 'תיק קיץ', status: 'active' }));
    const second = value(await useCases.productFiles.create({ clientId: client.id, seasonId: season.id, name: 'תיק שני' }));
    value(await useCases.productFiles.addModel(pf.id, a.id));
    value(await useCases.productFiles.addModel(pf.id, b.id));
    workspace.picks.push(`ws:${READY}`, `ws:${READY}/a.pdf`);
    value(await useCases.productFiles.linkFolder(pf.id));
    value(await useCases.productFiles.attachFile(pf.id));
    raw.close();

    const reopened = await open();
    const detail = value(await reopened.productFiles.get(pf.id));
    expect(detail.productFile).toMatchObject({ name: 'תיק קיץ', status: 'active', modelCount: 2, folder: { storageKey: READY, fileType: 'folder' } });
    expect(detail.models.map((l) => l.modelName)).toEqual(['נייסי', 'גולף']);
    expect(detail.files.map((f) => f.reference.storageKey)).toEqual([`${READY}/a.pdf`]);
    expect(failure(await reopened.productFiles.create({ clientId: client.id, seasonId: season.id, name: 'תיק קיץ' })).details).toEqual({ name: 'duplicate' });
    expect(failure(await reopened.productFiles.addModel(second.id, a.id)).details).toMatchObject({ reason: 'model_in_other_product_file' });

    // The database itself: one product file per model; a duplicate name in the season (ignoring case).
    const T = '2026-11-16T08:00:00.000Z';
    await expect(raw.execute('INSERT INTO product_file_models (id, product_file_id, model_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, 9, ?, ?)', ['x', second.id, a.id, T, T])).rejects.toThrow();
    await expect(
      raw.execute("INSERT INTO product_files (id, client_id, season_id, name, created_at, updated_at) VALUES ('y', ?, ?, 'תיק קיץ', ?, ?)", [client.id, season.id, T, T]),
    ).rejects.toThrow();

    // Deleting a model removes its link (CASCADE); the season with product files cannot be deleted.
    value(await reopened.models.delete(b.id));
    expect(value(await reopened.productFiles.get(pf.id)).models.map((l) => l.modelName)).toEqual(['נייסי']);
    expect(failure(await reopened.seasons.delete(season.id)).code).toBe('CONFLICT_FOREIGN_KEY');
    expect(await raw.select('PRAGMA foreign_key_check')).toEqual([]);
  });
});
