import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 5 against a real SQLite file (node:sqlite): frozen versions (triggers, FK RESTRICT),
// correction marks, rollback and persistence (BR-13 – BR-15, BR-19, D-05, D-23; AT-14 – AT-17).

const T = '2026-11-02T08:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

describe('stage 5 on SQLite', () => {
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
    const a = value(await useCases.parameters.create(model.id, { letter: 'A', name: 'אורך' }));
    const b = value(await useCases.parameters.create(model.id, { letter: 'B', name: 'רוחב' }));
    value(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: a.id, baseValue: 68 }, { parameterId: b.id, baseValue: 32 }]));
    value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: 3 }));
    value(await useCases.gradingRules.save(b.id, { method: 'fixed', fixedIncrement: 1 }));
    value(await useCases.workingTable.calculate(model.id, 'calculate'));
    const cellOf = async (parameterId: string, label: string) => {
      const view = value(await useCases.workingTable.get(model.id));
      const s = view.sizes.find((x) => x.label === label);
      const cell = view.cells.find((c) => c.modelParameterId === parameterId && c.modelSizeId === s?.modelSizeId);
      if (!cell) throw new Error(`no cell ${label}`);
      return cell;
    };
    return { useCases, id, model, a, b, cellOf };
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('a version and its marks survive closing and reopening; the working table marks are cleared (AT-14, AT-17)', async () => {
    const { useCases, model, b, cellOf } = await seed();
    const b10 = await cellOf(b.id, '10');
    value(await useCases.workingTable.editCell(b10.id, 36));
    value(await useCases.workingTable.markCorrection(b10.id, { correctionType: 'professional_change', correctionNote: 'להרחיב' }));
    const v1 = value(await useCases.versions.create(model.id, { status: 'sent_for_sample', notes: 'סבב ראשון' }));
    raw.close();

    const reopened = await open();
    const detail = value(await reopened.versions.get(v1.id));
    expect(detail.version).toMatchObject({ versionNumber: 1, status: 'sent_for_sample', notes: 'סבב ראשון', baseSizeLabel: '6', valueCount: 16, correctionCount: 1 });
    expect(detail.values.find((v) => v.letter === 'B' && v.sizeLabel === '10')).toMatchObject({ value: 36, correctionType: 'professional_change', correctionNote: 'להרחיב' });
    expect(value(await reopened.workingTable.get(model.id)).cells.some((c) => c.correctionType !== null || c.correctionNote !== null)).toBe(false);
  });

  it('triggers: version values cannot be updated or deleted, a version cannot be deleted, its snapshot fields cannot change (AT-15)', async () => {
    const { useCases, model } = await seed();
    const v1 = value(await useCases.versions.create(model.id, { status: 'draft' }));

    await expect(raw.execute('UPDATE version_values SET value = 1')).rejects.toThrow(/version_values is immutable/);
    await expect(raw.execute('DELETE FROM version_values')).rejects.toThrow(/version_values cannot be deleted/);
    await expect(raw.execute('DELETE FROM measurement_versions')).rejects.toThrow(/cannot be deleted/);
    await expect(raw.execute('UPDATE measurement_versions SET version_number = 9')).rejects.toThrow(/immutable/);
    await raw.execute("UPDATE measurement_versions SET status = 'approved'");
    expect(value(await useCases.versions.get(v1.id)).version.status).toBe('approved');
  });

  it('FK RESTRICT: a parameter or size in a version cannot be hard-deleted; the use cases remove softly instead (BR-19, BR-07)', async () => {
    const { useCases, model, a, id } = await seed();
    value(await useCases.versions.create(model.id, { status: 'draft' }));

    await expect(raw.execute('DELETE FROM model_parameters WHERE id = ?', [a.id])).rejects.toThrow(/FOREIGN KEY/);
    expect(value(await useCases.parameters.delete(a.id))).toBe('deactivated');
    expect(value(await useCases.sizes.delete(id('12')))).toBe('deactivated');
    const twelve = value(await useCases.modelSizes.list(model.id)).find((s) => s.label === '12');
    expect(value(await useCases.modelSizes.delete(twelve?.id ?? ''))).toBe('deactivated');
    expect(failure(await useCases.models.delete(model.id)).code).toBe('CONFLICT_FOREIGN_KEY');
  });

  it('later changes in the model leave version 1 as it was (AT-15)', async () => {
    const { useCases, model, a, b, cellOf } = await seed();
    const v1 = value(await useCases.versions.create(model.id, { status: 'sent_for_sample' }));
    const before = value(await useCases.versions.get(v1.id));

    value(await useCases.workingTable.editCell((await cellOf(a.id, '6')).id, 70));
    value(await useCases.parameters.update(a.id, { letter: 'Z', name: 'אורך כללי' }));
    value(await useCases.parameters.delete(b.id));
    value(await useCases.models.update(model.id, { name: 'סרפן חדש', modelTypeId: SARAFAN, seasonId: model.seasonId }));
    value(await useCases.workingTable.calculate(model.id, 'reset'));

    expect(value(await useCases.versions.get(v1.id))).toEqual(before);
  });

  it('a failure in the middle rolls back the whole version (AT-14)', async () => {
    const { useCases, model, a, cellOf } = await seed();
    value(await useCases.workingTable.markCorrection((await cellOf(a.id, '6')).id, { correctionType: 'factory_deviation' }));
    // Injected failure: the version row is inserted, then copying its values fails.
    await raw.execute("CREATE TRIGGER fail_values BEFORE INSERT ON version_values BEGIN SELECT RAISE(ABORT, 'injected'); END");

    expect(failure(await useCases.versions.create(model.id, { status: 'draft' })).code).toBe('DB_ERROR');
    expect(await raw.select('SELECT COUNT(*) AS n FROM measurement_versions')).toEqual([{ n: 0 }]);
    expect(await raw.select('SELECT COUNT(*) AS n FROM version_values')).toEqual([{ n: 0 }]);
    expect((await cellOf(a.id, '6')).correctionType).toBe('factory_deviation');
  });

  it('"reset and calculate" keeps marks in the database (D-05)', async () => {
    const { useCases, model, a, cellOf } = await seed();
    value(await useCases.workingTable.markCorrection((await cellOf(a.id, '6')).id, { correctionType: 'factory_deviation', correctionNote: 'המפעל ייצר 70' }));
    value(await useCases.workingTable.calculate(model.id, 'reset'));
    expect(await cellOf(a.id, '6')).toMatchObject({ finalValue: 68, correctionType: 'factory_deviation', correctionNote: 'המפעל ייצר 70' });
    await expect(raw.execute("UPDATE working_table_values SET correction_type = 'blue'")).rejects.toThrow(/CHECK/);
  });
});
