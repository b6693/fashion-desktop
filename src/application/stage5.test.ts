import { describe, expect, it } from 'vitest';
import { EXPORT_NOTES, type ExportFormat } from '../domain/export/exportTable';
import type { Repositories } from '../ports/UnitOfWork';
import type { ClipboardContent, ClipboardService } from '../ports/services/ClipboardService';
import type { ExportService } from '../ports/services/ExportService';
import { createUseCases } from './createUseCases';
import { FakeClock, InMemoryUnitOfWork, SequentialIds, fakeDiagnostics, silentLogger } from './testing/fakes';
import { failure, value } from './testing/setupUseCases';

// Stage 5 use cases against in-memory repositories: versions, correction marks, export
// (BR-13 – BR-15, BR-19, D-04, D-05, D-11, D-14, D-23, D-27; AT-14 – AT-17A).

const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

class RecordingExport implements ExportService {
  saved: { name: string; format: ExportFormat; content: Uint8Array }[] = [];
  answer = true;
  async saveFile(name: string, format: ExportFormat, content: Uint8Array) {
    if (this.answer) this.saved.push({ name, format, content });
    return this.answer;
  }
}

class RecordingClipboard implements ClipboardService {
  written: ClipboardContent[] = [];
  async write(content: ClipboardContent) {
    this.written.push(content);
  }
}

const seed = async (uow: InMemoryUnitOfWork = new InMemoryUnitOfWork()) => {
  const clock = new FakeClock('2026-11-02T08:00:00.000Z');
  const exportService = new RecordingExport();
  const clipboardService = new RecordingClipboard();
  const useCases = createUseCases({
    uow,
    clock,
    diagnostics: fakeDiagnostics(),
    ids: new SequentialIds(),
    logger: silentLogger,
    appInfo: { name: 'MiddaTova', version: '0.1.0' },
    exportService,
    clipboardService,
  });
  const sarafan = value(await useCases.modelTypes.create('סרפן'));
  const client = value(await useCases.clients.create({ name: 'לקוחה א' }));
  const winter = value(await useCases.seasons.create(client.id, { name: 'חורף 2027' }));
  const size: Record<string, string> = {};
  for (const label of [...LABELS, '14']) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
  const id = (label: string) => size[label] ?? '';
  const model = value(
    await useCases.models.create({ clientId: client.id, seasonId: winter.id, name: 'סרפן', modelTypeId: sarafan.id, sizeIds: LABELS.map(id), baseSizeId: id('6') }),
  );
  const addParameter = async (letter: string, name: string, baseValue: number, fixedIncrement: number) => {
    const p = value(await useCases.parameters.create(model.id, { letter, name }));
    value(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: p.id, baseValue }]));
    value(await useCases.gradingRules.save(p.id, { method: 'fixed', fixedIncrement }));
    return p;
  };
  const a = await addParameter('A', 'אורך', 68, 3);
  const b = await addParameter('B', 'רוחב', 32, 1);
  value(await useCases.workingTable.calculate(model.id, 'calculate'));
  const cellOf = async (parameterId: string, label: string) => {
    const view = value(await useCases.workingTable.get(model.id));
    const s = view.sizes.find((x) => x.label === label);
    const cell = view.cells.find((c) => c.modelParameterId === parameterId && c.modelSizeId === s?.modelSizeId);
    if (!cell) throw new Error(`no cell ${label}`);
    return cell;
  };
  return { uow, clock, useCases, exportService, clipboardService, id, model, a, b, cellOf, sarafan, client, winter };
};

describe('create a version (BR-13, AT-14)', () => {
  it('version 1 copies all 16 values with letter, name, order, size, mark and note; base size 6', async () => {
    const { useCases, model, b, cellOf } = await seed();
    const b10 = await cellOf(b.id, '10');
    value(await useCases.workingTable.editCell(b10.id, 36));
    value(await useCases.workingTable.markCorrection(b10.id, { correctionType: 'professional_change', correctionNote: 'להרחיב' }));

    const version = value(await useCases.versions.create(model.id, { status: 'sent_for_sample', notes: 'סבב ראשון' }));

    expect(version).toMatchObject({ versionNumber: 1, status: 'sent_for_sample', notes: 'סבב ראשון', baseSizeLabel: '6', modelNameSnapshot: 'סרפן' });
    const detail = value(await useCases.versions.get(version.id));
    expect(detail.version).toMatchObject({ valueCount: 16, correctionCount: 1 });
    expect(detail.sizes.map((s) => s.label)).toEqual([...LABELS]);
    expect(detail.parameters.map((p) => `${p.letter} ${p.name}`)).toEqual(['A אורך', 'B רוחב']);
    expect(detail.values.filter((v) => v.letter === 'A').map((v) => v.value)).toEqual([59, 62, 65, 68, 71, 74, 77, 80]);
    expect(detail.values.find((v) => v.letter === 'B' && v.sizeLabel === '10')).toMatchObject({
      value: 36,
      correctionType: 'professional_change',
      correctionNote: 'להרחיב',
      parameterSortOrder: 2,
      sizeSortOrder: 7,
    });
  });

  it('numbers are automatic: 1, 2, 3; the list is newest first (D-14)', async () => {
    const { useCases, model } = await seed();
    for (let i = 0; i < 3; i += 1) value(await useCases.versions.create(model.id, { status: 'draft' }));
    expect(value(await useCases.versions.list(model.id)).map((v) => v.versionNumber)).toEqual([3, 2, 1]);
  });

  it('D-27: a missing cell blocks the version, with the count', async () => {
    const { useCases, model, id } = await seed();
    value(await useCases.modelSizes.add(model.id, id('14')));

    const error = failure(await useCases.versions.create(model.id, { status: 'draft' }));

    expect(error).toMatchObject({ code: 'VALIDATION_FAILED', details: { reason: 'version_table_incomplete', count: 2 } });
    expect(value(await useCases.versions.list(model.id))).toEqual([]);
  });

  it('a table never calculated is blocked; status is required', async () => {
    const { useCases, model, a } = await seed();
    const other = value(
      await useCases.models.create({
        clientId: model.clientId,
        seasonId: model.seasonId,
        name: 'גולף',
        modelTypeId: model.modelTypeId,
        sizeIds: [model.baseSizeId ?? ''],
        baseSizeId: model.baseSizeId ?? '',
      }),
    );
    expect(failure(await useCases.versions.create(other.id, { status: 'draft' }))).toMatchObject({ details: { reason: 'version_table_empty' } });
    expect(failure(await useCases.versions.create(model.id, { status: '' }))).toMatchObject({ details: { status: 'required' } });
    expect(a).toBeDefined();
  });

  it('a failure while copying values leaves nothing behind – no version, no values, marks kept (AT-14)', async () => {
    class FailingCopy extends InMemoryUnitOfWork {
      failing = false;
      override run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
        return super.run((repos) => {
          if (!this.failing) return work(repos);
          const versions = new Proxy(repos.versions, {
            get: (target, prop, receiver) =>
              prop === 'insertValues' ? () => Promise.reject(new Error('disk full')) : (Reflect.get(target, prop, receiver) as unknown),
          });
          return work({ ...repos, versions });
        });
      }
    }
    const uow = new FailingCopy();
    const { useCases, model, a, cellOf } = await seed(uow);
    const a6 = await cellOf(a.id, '6');
    value(await useCases.workingTable.markCorrection(a6.id, { correctionType: 'factory_deviation' }));
    uow.failing = true;

    expect(failure(await useCases.versions.create(model.id, { status: 'draft' })).code).toBe('INTERNAL');

    uow.failing = false;
    expect(value(await useCases.versions.list(model.id))).toEqual([]);
    expect(uow.tables.versionValues.size).toBe(0);
    expect((await cellOf(a.id, '6')).correctionType).toBe('factory_deviation');
  });
});

describe('a version is frozen (BR-13, AT-15)', () => {
  it('editing values, renaming a letter, deactivating a size, removing a parameter and recalculating leave version 1 as it was', async () => {
    const { useCases, model, a, b, cellOf } = await seed();
    const v1 = value(await useCases.versions.create(model.id, { status: 'sent_for_sample' }));
    const before = value(await useCases.versions.get(v1.id));

    value(await useCases.workingTable.editCell((await cellOf(a.id, '6')).id, 70));
    value(await useCases.parameters.update(a.id, { letter: 'Z', name: 'אורך כללי' }));
    const twelve = value(await useCases.modelSizes.list(model.id)).find((s) => s.label === '12');
    value(await useCases.modelSizes.setActive(twelve?.id ?? '', false));
    expect(value(await useCases.parameters.delete(b.id))).toBe('deactivated');
    value(await useCases.workingTable.calculate(model.id, 'reset'));

    expect(value(await useCases.versions.get(v1.id))).toEqual(before);
    expect(value(await useCases.parameters.list(model.id)).map((p) => p.letter)).toEqual(['Z']);
  });

  it('only status and notes change', async () => {
    const { useCases, model, clock } = await seed();
    const v1 = value(await useCases.versions.create(model.id, { status: 'sent_for_sample' }));
    clock.set('2026-11-03T09:00:00.000Z');

    const updated = value(await useCases.versions.update(v1.id, { status: 'awaiting_corrections', notes: 'חזר מהמפעל' }));

    expect(updated).toMatchObject({ versionNumber: 1, status: 'awaiting_corrections', notes: 'חזר מהמפעל', updatedAt: '2026-11-03T09:00:00.000Z' });
    expect(value(await useCases.versions.get(v1.id)).version.valueCount).toBe(16);
    expect(failure(await useCases.versions.update(v1.id, { status: 'unknown' })).details).toEqual({ status: 'invalid_value' });
  });
});

describe('correction marks (BR-14, BR-15, D-04, D-05; AT-16, AT-17)', () => {
  it('grey mark: the value stays; "reset and calculate" keeps the mark (AT-16)', async () => {
    const { useCases, model, a, cellOf } = await seed();
    const a6 = await cellOf(a.id, '6');

    const marked = value(await useCases.workingTable.markCorrection(a6.id, { correctionType: 'factory_deviation', correctionNote: 'המפעל ייצר 70' }));
    expect(marked).toMatchObject({ finalValue: 68, isManuallyEdited: false, correctionType: 'factory_deviation', correctionNote: 'המפעל ייצר 70' });

    value(await useCases.workingTable.calculate(model.id, 'reset'));
    expect(await cellOf(a.id, '6')).toMatchObject({ finalValue: 68, correctionType: 'factory_deviation' });
  });

  it('a significant deviation: the value is edited by hand and the mark stays', async () => {
    const { useCases, a, cellOf } = await seed();
    const a6 = await cellOf(a.id, '6');
    value(await useCases.workingTable.markCorrection(a6.id, { correctionType: 'factory_deviation' }));
    expect(value(await useCases.workingTable.editCell(a6.id, 70))).toMatchObject({ finalValue: 70, isManuallyEdited: true, correctionType: 'factory_deviation' });
  });

  it('yellow mark + new value: kept by "calculate"; copied to version 2 and cleared from the table; version 1 still 35 (AT-17)', async () => {
    const { useCases, model, b, cellOf } = await seed();
    const v1 = value(await useCases.versions.create(model.id, { status: 'sent_for_sample' }));
    const b10 = await cellOf(b.id, '10');
    expect(b10.finalValue).toBe(35);

    value(await useCases.workingTable.editCell(b10.id, 36));
    value(await useCases.workingTable.markCorrection(b10.id, { correctionType: 'professional_change', correctionNote: 'להרחיב' }));
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    expect(await cellOf(b.id, '10')).toMatchObject({ finalValue: 36, correctionType: 'professional_change' });

    const v2 = value(await useCases.versions.create(model.id, { status: 'sent_for_sample' }));

    expect(v2.versionNumber).toBe(2);
    const inV2 = value(await useCases.versions.get(v2.id)).values.find((v) => v.letter === 'B' && v.sizeLabel === '10');
    expect(inV2).toMatchObject({ value: 36, correctionType: 'professional_change', correctionNote: 'להרחיב' });
    expect(value(await useCases.workingTable.get(model.id)).cells.filter((c) => c.correctionType !== null)).toEqual([]);
    expect(await cellOf(b.id, '10')).toMatchObject({ finalValue: 36, isManuallyEdited: true, correctionNote: null });
    expect(value(await useCases.versions.get(v1.id)).values.find((v) => v.letter === 'B' && v.sizeLabel === '10')?.value).toBe(35);
  });

  it('a mark can be changed and removed; type is required', async () => {
    const { useCases, a, cellOf } = await seed();
    const a6 = await cellOf(a.id, '6');
    value(await useCases.workingTable.markCorrection(a6.id, { correctionType: 'factory_deviation' }));
    expect(value(await useCases.workingTable.markCorrection(a6.id, { correctionType: 'professional_change', correctionNote: 'x' })).correctionType).toBe(
      'professional_change',
    );
    expect(value(await useCases.workingTable.clearCorrection(a6.id))).toMatchObject({ correctionType: null, correctionNote: null });
    expect(failure(await useCases.workingTable.markCorrection(a6.id, { correctionType: '' })).details).toEqual({ correctionType: 'required' });
  });
});

describe('removing what a version uses (BR-07, BR-18, BR-19, D-23)', () => {
  it('a parameter in a version is removed softly; one never versioned is deleted', async () => {
    const { useCases, model, a } = await seed();
    value(await useCases.versions.create(model.id, { status: 'draft' }));
    const c = value(await useCases.parameters.create(model.id, { letter: 'C', name: 'חדש' }));

    expect(value(await useCases.parameters.delete(a.id))).toBe('deactivated');
    expect(value(await useCases.parameters.delete(c.id))).toBe('deleted');
    expect(value(await useCases.parameters.list(model.id)).map((p) => p.letter)).toEqual(['B']);
  });

  it('a model size in a version is deactivated instead of deleted; the size in the library too', async () => {
    const { useCases, model, id } = await seed();
    value(await useCases.versions.create(model.id, { status: 'draft' }));
    const twelve = value(await useCases.modelSizes.list(model.id)).find((s) => s.label === '12');

    expect(value(await useCases.modelSizes.delete(twelve?.id ?? ''))).toBe('deactivated');
    expect(value(await useCases.modelSizes.list(model.id)).find((s) => s.label === '12')?.isActive).toBe(false);
    expect(value(await useCases.sizes.delete(id('12')))).toBe('deactivated');
  });

  it('a model with versions is never deleted (D-23)', async () => {
    const { useCases, model } = await seed();
    value(await useCases.versions.create(model.id, { status: 'draft' }));
    expect(failure(await useCases.models.delete(model.id))).toMatchObject({ code: 'CONFLICT_FOREIGN_KEY', details: { reason: 'model_has_versions' } });
  });
});

describe('export (D-11, AT-17A)', () => {
  it('sample: base size only; production: every size – saved through the export service', async () => {
    const { useCases, model, exportService } = await seed();
    const v1 = value(await useCases.versions.create(model.id, { status: 'sent_for_sample' }));

    expect(value(await useCases.versions.export(v1.id, { kind: 'sample', format: 'pdf', fileName: 'סרפן / גרסה 1' }))).toEqual({ saved: true });
    expect(value(await useCases.versions.export(v1.id, { kind: 'production', format: 'xlsx', fileName: 'סרפן גרסה 1' }))).toEqual({ saved: true });

    const [sample, production] = exportService.saved;
    expect(sample).toMatchObject({ name: 'סרפן - גרסה 1', format: 'pdf' });
    const pdf = new TextDecoder().decode(sample?.content);
    expect(pdf).toContain('(6)');
    expect(pdf).not.toContain('(8)');
    expect(pdf).toContain('(68)');
    expect(production?.format).toBe('xlsx');
    expect(production?.content.subarray(0, 2)).toEqual(new Uint8Array([0x50, 0x4b])); // "PK"
  });

  it('an unexpected failure while saving is logged with its message (docs/00 §13)', async () => {
    const uow = new InMemoryUnitOfWork();
    const { useCases: seeded, model } = await seed(uow);
    const v1 = value(await seeded.versions.create(model.id, { status: 'draft' }));
    const logged: unknown[] = [];
    const useCases = createUseCases({
      uow,
      clock: new FakeClock(),
      diagnostics: fakeDiagnostics(),
      ids: new SequentialIds(),
      logger: { ...silentLogger, error: (message, context) => logged.push([message, context]) },
      appInfo: { name: 'MiddaTova', version: '0.1.0' },
      exportService: { saveFile: () => Promise.reject(new Error('plugin dialog not found')) },
    });

    expect(failure(await useCases.versions.export(v1.id, { kind: 'sample', format: 'pdf', fileName: 'x' })).code).toBe('INTERNAL');
    expect(logged).toEqual([['versions.export failed', { code: 'INTERNAL', message: 'plugin dialog not found' }]]);
  });

  it('cancelling the save dialog is not an error', async () => {
    const { useCases, model, exportService } = await seed();
    const v1 = value(await useCases.versions.create(model.id, { status: 'draft' }));
    exportService.answer = false;
    expect(value(await useCases.versions.export(v1.id, { kind: 'sample', format: 'pdf', fileName: 'x' }))).toEqual({ saved: false });
  });

  it('without an export service (a runtime that cannot save files) export is unavailable', async () => {
    const uow = new InMemoryUnitOfWork();
    const { useCases: seeded, model } = await seed(uow);
    const v1 = value(await seeded.versions.create(model.id, { status: 'draft' }));
    const withoutExport = createUseCases({
      uow,
      clock: new FakeClock(),
      diagnostics: fakeDiagnostics(),
      ids: new SequentialIds(),
      logger: silentLogger,
      appInfo: { name: 'MiddaTova', version: '0.1.0' },
    });
    expect(failure(await withoutExport.versions.export(v1.id, { kind: 'sample', format: 'pdf', fileName: 'x' })).code).toBe('CAPABILITY_UNAVAILABLE');
  });

  it('a size label PDF cannot show is reported; Excel still works', async () => {
    const { useCases, model, id } = await seed();
    value(await useCases.sizes.update(id('6'), { label: 'שש', sizeType: 'numeric' }));
    const v1 = value(await useCases.versions.create(model.id, { status: 'draft' }));
    expect(failure(await useCases.versions.export(v1.id, { kind: 'sample', format: 'pdf', fileName: 'x' })).details).toMatchObject({
      reason: 'export_text_unsupported',
      text: 'שש',
    });
    expect(value(await useCases.versions.export(v1.id, { kind: 'sample', format: 'xlsx', fileName: 'x' }))).toEqual({ saved: true });
  });
});

describe('copying the table for the product file (D-43)', () => {
  const texts = (svg: string) => [...svg.matchAll(/>([^<]+)<\/text>/g)].map((m) => m[1]);

  it('a version: sample = the base size column, production = every size; SVG and HTML in the export layout', async () => {
    const { useCases, model, clipboardService } = await seed();
    const v1 = value(await useCases.versions.create(model.id, { status: 'sent_for_sample' }));

    expect(value(await useCases.versions.copyTable(v1.id, 'sample'))).toBeNull();
    expect(value(await useCases.versions.copyTable(v1.id, 'production'))).toBeNull();

    const [sample, production] = clipboardService.written;
    expect(texts(sample?.text ?? '')).toEqual(['6', 'A', '68', 'B', '32']);
    expect(texts(production?.text ?? '')).toEqual([...LABELS, 'A', '59', '62', '65', '68', '71', '74', '77', '80', 'B', '29', '30', '31', '32', '33', '34', '35', '36']);
    expect(production?.html).toContain('<table dir="ltr"');
  });

  it('the working table: final values (a manual edit counts) and the current marks', async () => {
    const { useCases, model, a, cellOf, clipboardService } = await seed();
    const cell = await cellOf(a.id, '8');
    value(await useCases.workingTable.editCell(cell.id, 75.5));
    value(await useCases.workingTable.markCorrection(cell.id, { correctionType: 'factory_deviation', correctionNote: null }));

    value(await useCases.workingTable.copyTable(model.id, 'production'));

    const [copied] = clipboardService.written;
    expect(texts(copied?.text ?? '')).toContain('75.5');
    expect(copied?.text).toContain('fill="#C8C8C8"');
    expect(copied?.html).toContain('bgcolor="#C8C8C8"');
    // The note for the grey colour, as on the PDF; no yellow mark – no yellow note.
    expect(texts(copied?.text ?? '')[0]).toBe(EXPORT_NOTES.factory_deviation);
    expect(copied?.html).toContain(EXPORT_NOTES.factory_deviation);
    expect(copied?.text).not.toContain(EXPORT_NOTES.professional_change);
  });

  it('a table never calculated has nothing to copy; without a clipboard copying is unavailable', async () => {
    const uow = new InMemoryUnitOfWork();
    const { useCases, id, sarafan, client, winter } = await seed(uow);
    const empty = value(
      await useCases.models.create({ clientId: client.id, seasonId: winter.id, name: 'ריק', modelTypeId: sarafan.id, sizeIds: [id('6')], baseSizeId: id('6') }),
    );
    expect(failure(await useCases.workingTable.copyTable(empty.id, 'production')).details).toEqual({ reason: 'table_copy_empty' });

    const withoutClipboard = createUseCases({
      uow,
      clock: new FakeClock(),
      diagnostics: fakeDiagnostics(),
      ids: new SequentialIds(),
      logger: silentLogger,
      appInfo: { name: 'MiddaTova', version: '0.1.0' },
    });
    expect(failure(await withoutClipboard.workingTable.copyTable(empty.id, 'production')).code).toBe('CAPABILITY_UNAVAILABLE');
  });
});
