import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeWorkspace } from '../../../application/testing/fakeWorkspace';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 7 against a real SQLite file (node:sqlite): file references, model files, the linked model folder,
// constraints and persistence (D-09, D-18; BR-16א). The disk is the in-memory FakeWorkspace.

const T = '2026-11-11T08:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002

describe('stage 7 on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;
  const workspace = new FakeWorkspace();

  const open = async () => {
    raw = db.open();
    const opened = await openDatabase(raw, { databaseLocation: db.path, logger: testLogger });
    return createUseCases({
      uow: opened.uow,
      diagnostics: opened.diagnostics,
      clock: new FakeClock(T),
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

  it('folder, files, cover and a duplicate copy survive closing and reopening; delete cascades links only', async () => {
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
    const season = value(await useCases.seasons.create(client.id, { name: 'קיץ 2027' }));
    const size = value(await useCases.sizes.create({ label: '6', sizeType: 'numeric' }));
    const base = { clientId: client.id, seasonId: season.id, modelTypeId: SARAFAN, sizeIds: [size.id], baseSizeId: size.id };
    const model = value(await useCases.models.create({ ...base, name: 'נייסי' }));
    workspace.entries.set('לקוחה א/קיץ 2027/אילוסטרטור', null);
    workspace.outside.set('C:/a/main.ai', new Uint8Array([1]));
    workspace.outside.set('C:/a/front.png', new Uint8Array([2]));
    // The first outside file asks for the folder, which becomes the model folder (D-09).
    workspace.picks.push('C:/a/main.ai', 'ws:לקוחה א/קיץ 2027/אילוסטרטור', 'C:/a/front.png');
    value(await useCases.files.attach(model.id));
    const front = value(await useCases.files.attach(model.id));
    if (!front) throw new Error('no file');
    value(await useCases.files.setCover(front.id));
    const copy = value(await useCases.models.create({ ...base, name: 'נייסי 2', source: { type: 'duplicate', sourceModelId: model.id } }));
    expect(value(await useCases.files.prepareNewModel(copy.id))).toMatchObject({ copiedFiles: 1 });
    raw.close();

    const reopened = await open();
    const view = value(await reopened.files.list(model.id));
    expect(view.folder?.reference.storageKey).toBe('לקוחה א/קיץ 2027/אילוסטרטור');
    expect(view.files.map((f) => [f.reference.displayName, f.role, f.reference.fileType, f.missing])).toEqual([
      ['main.ai', 'illustrator_main', 'illustrator', false],
      ['front.png', 'cover', 'image', false],
    ]);
    expect(value(await reopened.files.list(copy.id)).files.map((f) => f.reference.storageKey)).toEqual(['לקוחה א/קיץ 2027/אילוסטרטור/main (2).ai']);

    // The database refuses absolute keys and a second cover.
    await expect(
      raw.execute("INSERT INTO file_references (id, storage_key, display_name, file_type, created_at, updated_at) VALUES ('x', 'C:/a.ai', 'a', 'other', ?, ?)", [T, T]),
    ).rejects.toThrow();
    await expect(
      raw.execute("INSERT INTO file_references (id, storage_key, display_name, file_type, created_at, updated_at) VALUES ('y', ?, 'a', 'other', ?, ?)", ['a\\b.ai', T, T]),
    ).rejects.toThrow();
    const [main] = view.files;
    await expect(raw.execute("UPDATE model_files SET role = 'cover' WHERE id = ?", [main?.id ?? ''])).rejects.toThrow();

    // Deleting the duplicate removes its links; its copied file stays on disk, its reference goes only with unlink.
    value(await reopened.models.delete(copy.id));
    expect(await raw.select('SELECT COUNT(*) AS n FROM model_files WHERE model_id = ?', [copy.id])).toEqual([{ n: 0 }]);
    expect(await raw.select("SELECT COUNT(*) AS n FROM file_references WHERE storage_key LIKE '%main (2).ai'")).toEqual([{ n: 1 }]);
    expect(workspace.entries.has('לקוחה א/קיץ 2027/אילוסטרטור/main (2).ai')).toBe(true);
    expect(await raw.select('PRAGMA foreign_key_check')).toEqual([]);
  });
});
