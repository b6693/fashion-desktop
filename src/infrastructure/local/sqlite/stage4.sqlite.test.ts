import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 4 against a real SQLite file (node:sqlite): working table persistence, override rules, cascades.

const T = '2026-10-22T08:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

describe('stage 4 on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;

  const open = async (executor = db.open()) => {
    raw = executor;
    const opened = await openDatabase(executor, { databaseLocation: db.path, logger: testLogger });
    return createUseCases({
      uow: opened.uow,
      diagnostics: opened.diagnostics,
      clock: new FakeClock(T),
      ids: new SequentialIds(),
      logger: silentLogger,
      appInfo: { name: 'MiddaTova', version: '0.1.0' },
    });
  };

  const seed = async () => {
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
    const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
    const size: Record<string, string> = {};
    for (const label of LABELS) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
    const id = (label: string) => size[label] ?? '';
    const model = value(
      await useCases.models.create({ clientId: client.id, seasonId: winter.id, name: 'סרפן', modelTypeId: SARAFAN, sizeIds: LABELS.map(id), baseSizeId: id('6') }),
    );
    const a = value(await useCases.parameters.create(model.id, { letter: 'A', name: 'רוחב חזה' }));
    value(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: a.id, baseValue: 68 }]));
    value(await useCases.gradingRules.save(a.id, { method: 'range', ranges: [{ fromSizeId: id('3'), toSizeId: id('8'), increment: 3 }, { fromSizeId: id('8'), toSizeId: id('12'), increment: 2 }] }));
    return { useCases, id, model, a };
  };

  const finals = async (useCases: Awaited<ReturnType<typeof open>>, modelId: string) => {
    const view = value(await useCases.workingTable.get(modelId));
    return view.sizes.map((s) => view.cells.find((c) => c.modelSizeId === s.modelSizeId)?.finalValue);
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('a calculated table and a manual edit survive closing and reopening (AT-07, AT-11)', async () => {
    const { useCases, model } = await seed();
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    const view = value(await useCases.workingTable.get(model.id));
    const eight = view.cells.find((c) => c.modelSizeId === view.sizes.find((s) => s.label === '8')?.modelSizeId);
    value(await useCases.workingTable.editCell(eight?.id ?? '', 75));
    raw.close();

    const reopened = await open();

    expect(await finals(reopened, model.id)).toEqual([59, 62, 65, 68, 71, 75, 76, 78]);
    const after = value(await reopened.workingTable.get(model.id));
    expect(after.cells.find((c) => c.id === eight?.id)).toMatchObject({ computedValue: 74, finalValue: 75, isManuallyEdited: true });
    expect(after.manualCount).toBe(1);

    value(await reopened.workingTable.calculate(model.id, 'reset'));
    expect(await finals(reopened, model.id)).toEqual([59, 62, 65, 68, 71, 74, 76, 78]);
  });

  it('CASCADE: deleting a parameter, a model size or the model removes their cells', async () => {
    const { useCases, model, a } = await seed();
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    const twelve = value(await useCases.modelSizes.list(model.id)).find((s) => s.label === '12');

    value(await useCases.modelSizes.delete(twelve?.id ?? ''));
    expect(await raw.select('SELECT COUNT(*) AS n FROM working_table_values')).toEqual([{ n: 7 }]);

    value(await useCases.parameters.delete(a.id));
    expect(await raw.select('SELECT COUNT(*) AS n FROM working_table_values')).toEqual([{ n: 0 }]);
    value(await useCases.models.delete(model.id));
    expect(await raw.select('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('constraints: one cell per parameter and size; a cell cannot mix models', async () => {
    const { useCases, model, a } = await seed();
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    const [cell] = await raw.select<{ model_size_id: string }>('SELECT model_size_id FROM working_table_values LIMIT 1');
    const insert = (id: string, modelId: string) =>
      raw.execute(
        `INSERT INTO working_table_values (id, model_id, model_parameter_id, model_size_id, final_value, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`,
        [id, modelId, a.id, cell?.model_size_id ?? '', T, T],
      );

    await expect(insert('w1', model.id)).rejects.toThrow(/UNIQUE constraint failed/);
    await raw.execute('DELETE FROM working_table_values WHERE model_size_id = ?', [cell?.model_size_id ?? '']);
    await expect(insert('w2', 'other-model')).rejects.toThrow(/FOREIGN KEY constraint failed/);
  });
});
