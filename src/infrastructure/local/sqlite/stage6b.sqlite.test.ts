import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import type { BaseTablePreview } from '../../../application/UseCases';
import { storedXlsx } from '../../../domain/import/testing/xlsxFixture';
import type { CellValue } from '../../../domain/import/xlsxRead';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 6ב against a real SQLite file (node:sqlite): an imported base table as a model and as a master,
// new sizes in the general order, one transaction (BR-23).

const T = '2026-11-10T08:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12', '14'];
const A = [59, 62, 65, 68, 71, 74, 77, 80, 83];
const B = [59, 62, 65, 68, 71, 74, 76, 78, 80];

const file = (): Uint8Array => {
  const rows: CellValue[][] = [[...[...LABELS].reverse(), null], [...[...A].reverse(), 'A'], [...[...B].reverse(), 'B']];
  return storedXlsx(rows);
};

describe('stage 6ב on SQLite', () => {
  let db: TempDatabase;
  let raw: NodeSqlExecutor;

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
      importService: { pickFile: async () => ({ name: 'בסיס.xlsx', content: file() }) },
    });
  };

  const seed = async () => {
    const useCases = await open();
    const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
    const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
    for (const label of [...LABELS.slice(0, 8), '16']) value(await useCases.sizes.create({ label, sizeType: 'numeric' }));
    const preview = value(await useCases.baseTableImport.readFile()) as BaseTablePreview;
    const choices = {
      baseSizeKey: preview.table.sizes.find((s) => s.label === '6')?.key ?? '',
      sizeKeys: preview.table.sizes.map((s) => s.key),
      parameters: preview.table.rows.map((r) => ({ key: r.key, letter: r.letter, name: `פרמטר ${r.letter}` })),
    };
    return { useCases, client, winter, preview, choices };
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('as a model: 14 goes between 12 and 16, and the calculated table equals the file', async () => {
    const { useCases, client, winter, preview, choices } = await seed();
    const saved = value(
      await useCases.baseTableImport.save({
        table: preview.table,
        choices,
        target: { type: 'model', model: { clientId: client.id, seasonId: winter.id, name: 'מיובא', modelTypeId: SARAFAN } },
      }),
    );

    expect(value(await useCases.sizes.list()).map((s) => s.label)).toEqual([...LABELS, '16']);
    value(await useCases.workingTable.calculate(saved.id, 'calculate'));
    const view = value(await useCases.workingTable.get(saved.id));
    const row = (letter: string) => {
      const p = view.parameters.find((x) => x.letter === letter);
      return view.sizes.map((s) => view.cells.find((c) => c.modelParameterId === p?.id && c.modelSizeId === s.modelSizeId)?.finalValue);
    };
    expect([row('A'), row('B')]).toEqual([A, B]);
    expect(await raw.select("SELECT COUNT(*) AS n FROM model_parameters WHERE source = 'historical_import'")).toEqual([{ n: 2 }]);
  });

  it('as a master with a new set; a failure leaves no sizes, set or master behind', async () => {
    const { useCases, preview, choices } = await seed();
    const target = { type: 'master' as const, master: { name: 'בסיס', modelTypeId: SARAFAN, sizeSetId: null, newSizeSetName: 'בנות 3-14' } };

    // A wrong type id fails after the sizes were written – the whole transaction rolls back.
    expect(failure(await useCases.baseTableImport.save({ table: preview.table, choices, target: { ...target, master: { ...target.master, modelTypeId: 'missing' } } })).details).toEqual({
      modelTypeId: 'not_found',
    });
    expect(await raw.select("SELECT COUNT(*) AS n FROM sizes WHERE label = '14'")).toEqual([{ n: 0 }]);
    expect(await raw.select('SELECT COUNT(*) AS n FROM size_sets')).toEqual([{ n: 0 }]);

    const saved = value(await useCases.baseTableImport.save({ table: preview.table, choices, target }));
    const detail = value(await useCases.masterModels.get(saved.id));
    expect(detail.sizes.map((s) => s.label)).toEqual(LABELS);
    expect(detail.parameters.map((p) => [p.letter, p.gradingMethod, p.baseValue])).toEqual([
      ['A', 'fixed', 68],
      ['B', 'range', 68],
    ]);
  });
});
