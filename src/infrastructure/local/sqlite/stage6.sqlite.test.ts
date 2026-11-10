import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createUseCases } from '../../../application/createUseCases';
import { FakeClock, SequentialIds, silentLogger } from '../../../application/testing/fakes';
import { failure, value } from '../../../application/testing/setupUseCases';
import { openDatabase } from './openDatabase';
import type { NodeSqlExecutor } from './testing/NodeSqlExecutor';
import { createTempDatabase, testLogger, type TempDatabase } from './testing/tempDatabase';

// Stage 6 against a real SQLite file (node:sqlite): masters, models from a master, duplicates – copies,
// persistence, triggers and FK RESTRICT (BR-02 – BR-05, D-17, D-30; AT-03, AT-04).

const T = '2026-11-09T08:00:00.000Z';
const SARAFAN = '5d0f7a3e-1c2b-4e6a-9f10-000000000101'; // seeded by 0002
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

describe('stage 6 on SQLite', () => {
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
    const clientA = value(await useCases.clients.create({ name: 'לקוחה א' }));
    const clientB = value(await useCases.clients.create({ name: 'לקוחה ב' }));
    const winter = value(await useCases.seasons.create(clientA.id, { name: 'חורף 2027' }));
    const summer = value(await useCases.seasons.create(clientB.id, { name: 'קיץ 2028' }));
    const size: Record<string, string> = {};
    for (const label of [...LABELS, '14']) size[label] = value(await useCases.sizes.create({ label, sizeType: 'numeric' })).id;
    const id = (label: string) => size[label] ?? '';
    const set = value(await useCases.sizeSets.create({ name: 'בנות 3-12', sizeIds: LABELS.map(id), defaultBaseSizeId: id('6') }));
    const model = value(
      await useCases.models.create({
        clientId: clientA.id,
        seasonId: winter.id,
        name: 'סרפן כותנה',
        modelTypeId: SARAFAN,
        sizeSetId: set.id,
        sizeIds: LABELS.map(id),
        baseSizeId: id('6'),
      }),
    );
    const a = value(await useCases.parameters.create(model.id, { letter: 'A', name: 'אורך' }));
    const b = value(await useCases.parameters.create(model.id, { letter: 'B', name: 'רוחב' }));
    value(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: a.id, baseValue: 68 }, { parameterId: b.id, baseValue: 31 }]));
    value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: 3 }));
    // The second range ends at 14 – a size outside the model (D-15).
    value(
      await useCases.gradingRules.save(b.id, {
        method: 'range',
        ranges: [
          { fromSizeId: id('3'), toSizeId: id('8'), increment: 1 },
          { fromSizeId: id('8'), toSizeId: id('14'), increment: 2 },
        ],
      }),
    );
    const master = value(await useCases.masterModels.saveFromModel({ modelId: model.id, name: 'סרפן כותנה', modelTypeId: SARAFAN, sizeSetId: set.id }));
    const create = (name: string, source: { type: 'master'; masterModelId: string } | { type: 'duplicate'; sourceModelId: string }) =>
      useCases.models.create({ clientId: clientB.id, seasonId: summer.id, name, modelTypeId: SARAFAN, sizeIds: LABELS.map(id), baseSizeId: id('6'), source });
    return { useCases, id, set, model, a, b, master, create };
  };

  const structure = async (useCases: Awaited<ReturnType<typeof open>>, modelId: string) => {
    const overview = value(await useCases.gradingRules.overview(modelId));
    return overview.parameters.map((g) => ({
      letter: g.parameter.letter,
      baseValue: g.parameter.baseValue,
      method: g.parameter.gradingMethod,
      fixed: g.parameter.fixedIncrement,
      ranges: g.ranges.map((r) => [r.fromSizeId, r.toSizeId, r.increment]),
    }));
  };

  beforeEach(() => {
    db = createTempDatabase();
  });
  afterEach(() => db.cleanup());

  it('a model from a master and a duplicate keep the copied structure after reopening (AT-03, AT-04)', async () => {
    const { useCases, model, master, create } = await seed();
    const fromMaster = value(await create('סרפן בנות', { type: 'master', masterModelId: master.id }));
    const copy = value(await create('סרפן נערות', { type: 'duplicate', sourceModelId: model.id }));
    const expected = await structure(useCases, model.id);
    raw.close();

    const reopened = await open();
    expect(await structure(reopened, fromMaster.id)).toEqual(expected);
    expect(await structure(reopened, copy.id)).toEqual(expected);
    expect(value(await reopened.models.get(fromMaster.id))).toMatchObject({
      sourceType: 'master',
      sourceMasterModelId: master.id,
      sourceMasterName: 'סרפן כותנה',
      sourceMasterVersion: 1,
    });
    expect(value(await reopened.models.get(copy.id))).toMatchObject({ sourceType: 'duplicate', sourceModelId: model.id, sourceModelName: 'סרפן כותנה' });
    const detail = value(await reopened.masterModels.get(master.id));
    expect(detail.master).toMatchObject({ usageCount: 1, parameterCount: 2, createdFromModelName: 'סרפן כותנה' });
    expect(detail.parameters[1]?.ranges.map((r) => detail.sizeLabels[r.toSizeId])).toEqual(['8', '14']);
    const parameters = await raw.select('SELECT source, source_master_parameter_id IS NOT NULL AS m, source_model_parameter_id IS NOT NULL AS d FROM model_parameters WHERE model_id IN (?, ?) ORDER BY model_id, sort_order', [
      fromMaster.id,
      copy.id,
    ]);
    expect(parameters.map((p) => `${String(p['source'])}:${String(p['m'])}${String(p['d'])}`).sort()).toEqual([
      'duplicate:01',
      'duplicate:01',
      'master:10',
      'master:10',
    ]);
  });

  it('a new version links to the previous one; the structure of a master is frozen (D-17 trigger)', async () => {
    const { useCases, model, set, master } = await seed();
    const v2 = value(await useCases.masterModels.saveFromModel({ modelId: model.id, familyId: master.familyId, name: 'סרפן כותנה', modelTypeId: SARAFAN, sizeSetId: set.id }));
    expect(v2).toMatchObject({ versionNumber: 2, previousVersionId: master.id, familyId: master.id });

    await expect(raw.execute('UPDATE master_models SET version_number = 5 WHERE id = ?', [master.id])).rejects.toThrow();
    await expect(raw.execute('UPDATE master_models SET base_size_id = size_set_id WHERE id = ?', [master.id])).rejects.toThrow();
    value(await useCases.masterModels.update(master.id, { name: 'סרפן ישן', status: 'archived' }));
    expect(value(await useCases.masterModels.get(master.id)).master).toMatchObject({ name: 'סרפן ישן', status: 'archived', versionNumber: 1 });
  });

  it('D-30 on SQLite: an archived master is refused and nothing is written', async () => {
    const { useCases, master, create } = await seed();
    value(await useCases.masterModels.update(master.id, { name: master.name, status: 'archived' }));
    expect(failure(await create('סרפן', { type: 'master', masterModelId: master.id })).details).toEqual({ sourceId: 'inactive' });
    expect(await raw.select('SELECT COUNT(*) AS n FROM models')).toEqual([{ n: 1 }]);
  });

  it('the source model and the masters it made are protected (RESTRICT); the source columns never change', async () => {
    const { useCases, model, master, create } = await seed();
    const copy = value(await create('עותק', { type: 'duplicate', sourceModelId: model.id }));

    expect(failure(await useCases.models.delete(model.id)).details).toMatchObject({ reason: 'model_has_duplicates' });
    await expect(raw.execute('DELETE FROM models WHERE id = ?', [model.id])).rejects.toThrow();
    await expect(raw.execute("UPDATE models SET source_type = 'scratch', source_model_id = NULL WHERE id = ?", [copy.id])).rejects.toThrow();
    value(await useCases.models.delete(copy.id));
    expect(failure(await useCases.models.delete(model.id)).details).toMatchObject({ reason: 'model_is_master_source' });
    expect(value(await useCases.masterModels.get(master.id)).master.createdFromModelId).toBe(model.id);
  });

  it('a size used only by a master rule is deactivated, not deleted (BR-18)', async () => {
    const { useCases, id, b } = await seed();
    value(await useCases.gradingRules.save(b.id, { method: 'fixed', fixedIncrement: 1 }));

    expect(value(await useCases.sizes.delete(id('14')))).toBe('deactivated');
    expect(await raw.select('SELECT COUNT(*) AS n FROM master_range_grading_rules')).toEqual([{ n: 2 }]);
  });
});
