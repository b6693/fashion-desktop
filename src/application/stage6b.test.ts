import { describe, expect, it } from 'vitest';
import type { BaseTable } from '../domain/import/baseTable';
import type { ImportChoices } from '../domain/import/deriveGrading';
import { storedXlsx } from '../domain/import/testing/xlsxFixture';
import type { CellValue } from '../domain/import/xlsxRead';
import type { ImportService } from '../ports/services/ImportService';
import { createUseCases } from './createUseCases';
import { FakeClock, InMemoryUnitOfWork, SequentialIds, fakeDiagnostics, silentLogger } from './testing/fakes';
import { failure, value } from './testing/setupUseCases';
import type { BaseTablePreview, ImportTarget, UseCases } from './UseCases';

// Stage 6ב use cases against in-memory repositories: reading an Excel base table and saving it as a
// model or a master (BR-23, D-02). Recalculating the working table must give back the file's values.

const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12', '14'];
const A = [59, 62, 65, 68, 71, 74, 77, 80, 83];
const B = [59, 62, 65, 68, 71, 74, 76, 78, 80];
const C = [10, 10.5, 11.25, 12, 12.5, 13.25, 14, 15, 15.5];

/** The client's layout: sizes descending, the letter column after them. */
const sheet = (rows: { letter: string; values: readonly CellValue[] }[]): CellValue[][] => [
  [...[...LABELS].reverse(), null],
  ...rows.map((r) => [...[...r.values].reverse(), r.letter]),
];

class FakeImport implements ImportService {
  file: { name: string; content: Uint8Array } | null = { name: 'בסיס בנות.xlsx', content: storedXlsx(sheet([{ letter: 'A', values: A }, { letter: 'B', values: B }, { letter: 'C', values: C }])) };
  async pickFile() {
    return this.file;
  }
}

const seed = async (options: { importService?: ImportService | null; uow?: InMemoryUnitOfWork } = {}) => {
  const importService = options.importService === null ? undefined : (options.importService ?? new FakeImport());
  const useCases = createUseCases({
    uow: options.uow ?? new InMemoryUnitOfWork(),
    clock: new FakeClock('2026-11-10T08:00:00.000Z'),
    diagnostics: fakeDiagnostics(),
    ids: new SequentialIds(),
    logger: silentLogger,
    appInfo: { name: 'MiddaTova', version: '0.1.0' },
    ...(importService ? { importService } : {}),
  });
  const sarafan = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
  const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
  // Sizes 3–12 exist; 14 is new in the file.
  for (const label of LABELS.slice(0, 8)) value(await useCases.sizes.create({ label, sizeType: 'numeric' }));
  return { useCases, sarafan, client, winter };
};

const choicesOf = (preview: BaseTablePreview, base = '6', exclude: readonly string[] = []): ImportChoices => ({
  baseSizeKey: preview.table.sizes.find((s) => s.label === base)?.key ?? '',
  sizeKeys: preview.table.sizes.filter((s) => s.includedByDefault && !exclude.includes(s.label)).map((s) => s.key),
  parameters: preview.table.rows.filter((r) => r.includedByDefault).map((r) => ({ key: r.key, letter: r.letter, name: `פרמטר ${r.letter}` })),
});

const modelTarget = (s: Awaited<ReturnType<typeof seed>>): ImportTarget => ({
  type: 'model',
  model: { clientId: s.client.id, seasonId: s.winter.id, name: 'סרפן מיובא', modelTypeId: s.sarafan.id },
});

/** Working table values per letter, in model size order. */
const tableValues = async (useCases: UseCases, modelId: string) => {
  value(await useCases.workingTable.calculate(modelId, 'calculate'));
  const view = value(await useCases.workingTable.get(modelId));
  return Object.fromEntries(
    view.parameters.map((p) => [
      p.letter,
      view.sizes.map((s) => view.cells.find((c) => c.modelParameterId === p.id && c.modelSizeId === s.modelSizeId)?.finalValue ?? null),
    ]),
  );
};

const read = async (useCases: UseCases): Promise<BaseTablePreview> => {
  const preview = value(await useCases.baseTableImport.readFile());
  if (preview === null) throw new Error('cancelled');
  return preview;
};

describe('reading the file (BR-23)', () => {
  it('returns the table in ascending order with the sizes it matches; 14 will be created', async () => {
    const { useCases } = await seed();
    const preview = await read(useCases);
    expect(preview.fileName).toBe('בסיס בנות.xlsx');
    expect(preview.table.sizes.map((s) => s.label)).toEqual(LABELS);
    expect(preview.table.rows.map((r) => r.letter)).toEqual(['A', 'B', 'C']);
    const sizes = value(await useCases.sizes.list());
    expect(preview.sizeMatches[preview.table.sizes[3]?.key ?? '']).toEqual({ sizeId: sizes.find((x) => x.label === '6')?.id, isActive: true });
    expect(preview.sizeMatches[preview.table.sizes[8]?.key ?? '']).toBeNull();
  });

  it('a cancelled dialog gives null; without the service the action is unavailable', async () => {
    const service = new FakeImport();
    service.file = null;
    expect(value(await (await seed({ importService: service })).useCases.baseTableImport.readFile())).toBeNull();
    expect(failure(await (await seed({ importService: null })).useCases.baseTableImport.readFile()).code).toBe('CAPABILITY_UNAVAILABLE');
  });

  it('a file that is not Excel, or has no base table, is refused with a reason', async () => {
    const service = new FakeImport();
    const { useCases } = await seed({ importService: service });
    service.file = { name: 'x.xlsx', content: new TextEncoder().encode('hello') };
    expect(failure(await useCases.baseTableImport.readFile()).details).toEqual({ reason: 'import_file_unreadable' });
    service.file = { name: 'y.xlsx', content: storedXlsx([['שם', 'טלפון'], ['דנה', 5]]) };
    expect(failure(await useCases.baseTableImport.readFile()).details).toEqual({ reason: 'import_no_table' });
  });
});

describe('saving as a model (BR-23, BR-01)', () => {
  it('creates the model, its sizes (14 added after 12) and parameters; the working table reproduces the file', async () => {
    const s = await seed();
    const preview = await read(s.useCases);

    const saved = value(await s.useCases.baseTableImport.save({ table: preview.table, choices: choicesOf(preview), target: modelTarget(s) }));

    expect(saved.kind).toBe('model');
    const model = value(await s.useCases.models.get(saved.id));
    expect(model).toMatchObject({ name: 'סרפן מיובא', sourceType: 'historical_import', baseSizeLabel: '6', firstSizeLabel: '3', lastSizeLabel: '14' });
    expect(value(await s.useCases.sizes.list()).map((x) => x.label)).toEqual(LABELS);
    const modelSizes = value(await s.useCases.modelSizes.list(saved.id));
    expect(modelSizes.map((x) => [x.label, x.source])).toEqual(LABELS.map((l) => [l, 'historical_import']));
    const parameters = value(await s.useCases.parameters.list(saved.id));
    expect(parameters.map((p) => [p.letter, p.name, p.source, p.gradingMethod, p.baseValue])).toEqual([
      ['A', 'פרמטר A', 'historical_import', 'fixed', 68],
      ['B', 'פרמטר B', 'historical_import', 'range', 68],
      ['C', 'פרמטר C', 'historical_import', 'manual', 12],
    ]);
    expect(await tableValues(s.useCases, saved.id)).toEqual({ A, B, C });
  });

  it('left-out sizes and rows are not imported; a missing value leaves the parameter without a method', async () => {
    const service = new FakeImport();
    service.file = { name: 'f.xlsx', content: storedXlsx(sheet([{ letter: 'A', values: A }, { letter: 'D', values: [1, 2, null, 4, 5, 6, 7, 8, 9] }])) };
    const s = await seed({ importService: service });
    const preview = await read(s.useCases);
    const choices = choicesOf(preview, '6', ['14']);

    const saved = value(await s.useCases.baseTableImport.save({ table: preview.table, choices, target: modelTarget(s) }));

    expect(value(await s.useCases.modelSizes.list(saved.id)).map((x) => x.label)).toEqual(LABELS.slice(0, 8));
    expect(value(await s.useCases.sizes.list()).map((x) => x.label)).not.toContain('14');
    const [a, d] = value(await s.useCases.parameters.list(saved.id));
    expect(a).toMatchObject({ gradingMethod: 'fixed', fixedIncrement: 3 });
    expect(d).toMatchObject({ letter: 'D', gradingMethod: null, baseValue: 4 });
  });

  it('an inactive size is reactivated instead of created twice', async () => {
    const s = await seed();
    const twelve = value(await s.useCases.sizes.list()).find((x) => x.label === '12');
    value(await s.useCases.sizes.setActive(twelve?.id ?? '', false));
    const preview = await read(s.useCases);
    expect(preview.sizeMatches[preview.table.sizes[7]?.key ?? '']).toEqual({ sizeId: twelve?.id, isActive: false });

    value(await s.useCases.baseTableImport.save({ table: preview.table, choices: choicesOf(preview), target: modelTarget(s) }));

    const all = value(await s.useCases.sizes.list({ includeInactive: true }));
    expect(all.filter((x) => x.label === '12')).toEqual([expect.objectContaining({ id: twelve?.id, isActive: true })]);
  });

  it('choices are checked: base size included, names required, at least one parameter', async () => {
    const s = await seed();
    const preview = await read(s.useCases);
    const choices = choicesOf(preview);
    const firstKey = choices.parameters[0]?.key ?? '';

    const noBase = failure(await s.useCases.baseTableImport.save({ table: preview.table, choices: { ...choices, sizeKeys: choices.sizeKeys.filter((k) => k !== choices.baseSizeKey) }, target: modelTarget(s) }));
    expect(noBase.details).toEqual({ baseSizeKey: 'required' });
    const noName = failure(
      await s.useCases.baseTableImport.save({
        table: preview.table,
        choices: { ...choices, parameters: choices.parameters.map((p, i) => (i === 0 ? { ...p, name: ' ' } : p)) },
        target: modelTarget(s),
      }),
    );
    expect(noName.details).toEqual({ [`name:${firstKey}`]: 'required' });
    expect(failure(await s.useCases.baseTableImport.save({ table: preview.table, choices: { ...choices, parameters: [] }, target: modelTarget(s) })).details).toEqual({ parameters: 'required' });
    const broken = { ...preview.table, rows: preview.table.rows.map((r) => ({ ...r, values: r.values.map(() => Number.NaN) })) } as BaseTable;
    expect(failure(await s.useCases.baseTableImport.save({ table: broken, choices, target: modelTarget(s) })).details).toEqual({ table: 'invalid_value' });
  });

  it('a model error rolls everything back – the new size 14 is not left behind', async () => {
    const s = await seed();
    const preview = await read(s.useCases);
    const target: ImportTarget = { type: 'model', model: { clientId: s.client.id, seasonId: 'missing', name: 'x', modelTypeId: s.sarafan.id } };

    expect(failure(await s.useCases.baseTableImport.save({ table: preview.table, choices: choicesOf(preview), target })).details).toEqual({ seasonId: 'not_found' });

    expect(value(await s.useCases.sizes.list()).map((x) => x.label)).not.toContain('14');
    expect(value(await s.useCases.models.list())).toEqual([]);
  });
});

describe('saving as a master (BR-23, BR-04)', () => {
  const masterTarget = (s: Awaited<ReturnType<typeof seed>>, extra: Record<string, unknown> = {}): ImportTarget => ({
    type: 'master',
    master: { name: 'בסיס בנות', modelTypeId: s.sarafan.id, sizeSetId: null, newSizeSetName: 'בנות 3-14', notes: 'יובא מ-בסיס בנות.xlsx', ...extra },
  });

  it('a new active master with a new set of the file sizes; a model made from it reproduces the file', async () => {
    const s = await seed();
    const preview = await read(s.useCases);

    const saved = value(await s.useCases.baseTableImport.save({ table: preview.table, choices: choicesOf(preview), target: masterTarget(s) }));

    expect(saved.kind).toBe('master');
    const detail = value(await s.useCases.masterModels.get(saved.id));
    expect(detail.master).toMatchObject({ name: 'בסיס בנות', status: 'active', versionNumber: 1, createdFromModelId: null, sizeSetName: 'בנות 3-14', baseSizeLabel: '6', notes: 'יובא מ-בסיס בנות.xlsx' });
    expect(detail.sizes.map((x) => x.label)).toEqual(LABELS);
    expect(detail.parameters.map((p) => [p.letter, p.gradingMethod])).toEqual([
      ['A', 'fixed'],
      ['B', 'range'],
      ['C', 'manual'],
    ]);

    const defaults = value(await s.useCases.models.describeSource({ type: 'master', masterModelId: saved.id }));
    const model = value(
      await s.useCases.models.create({
        clientId: s.client.id,
        seasonId: s.winter.id,
        name: 'מדגם האב',
        modelTypeId: s.sarafan.id,
        sizeSetId: defaults.sizeSetId,
        sizeIds: defaults.sizeIds,
        baseSizeId: defaults.baseSizeId ?? '',
        source: { type: 'master', masterModelId: saved.id },
      }),
    );
    expect(await tableValues(s.useCases, model.id)).toEqual({ A, B, C });
  });

  it('an active master needs every method – a missing value blocks it, a draft is saved; names are validated', async () => {
    const service = new FakeImport();
    service.file = { name: 'f.xlsx', content: storedXlsx(sheet([{ letter: 'A', values: A }, { letter: 'D', values: [1, 2, null, 4, 5, 6, 7, 8, 9] }])) };
    const s = await seed({ importService: service });
    const preview = await read(s.useCases);

    const blocked = failure(await s.useCases.baseTableImport.save({ table: preview.table, choices: choicesOf(preview), target: masterTarget(s) }));
    expect(blocked.details).toEqual({ reason: 'master_parameters_without_method', text: 'D' });
    expect(value(await s.useCases.sizes.list()).map((x) => x.label)).not.toContain('14');

    const draft = value(await s.useCases.baseTableImport.save({ table: preview.table, choices: choicesOf(preview), target: masterTarget(s, { status: 'draft' }) }));
    expect(value(await s.useCases.masterModels.get(draft.id)).master.status).toBe('draft');
    expect(failure(await s.useCases.baseTableImport.save({ table: preview.table, choices: choicesOf(preview), target: masterTarget(s, { name: '' }) })).details).toEqual({ name: 'required' });
  });
});
