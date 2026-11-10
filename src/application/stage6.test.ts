import { describe, expect, it } from 'vitest';
import type { Repositories } from '../ports/UnitOfWork';
import { InMemoryUnitOfWork } from './testing/fakes';
import { failure, setupUseCases, value } from './testing/setupUseCases';

// Stage 6 use cases against in-memory repositories: masters, models from a master, duplicates
// (BR-02 – BR-05, D-17, D-18, D-30; AT-03, AT-04).

const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'] as const;

/** Throws inside the transaction when `failing` is set – the copy must leave nothing behind. */
class FailingCopy extends InMemoryUnitOfWork {
  failing = false;
  override run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    return super.run((repos) => {
      if (!this.failing) return work(repos);
      const gradingRules = new Proxy(repos.gradingRules, {
        get: (target, prop, receiver) =>
          prop === 'replaceForParameter' ? () => Promise.reject(new Error('disk full')) : (Reflect.get(target, prop, receiver) as unknown),
      });
      const masterModels = new Proxy(repos.masterModels, {
        get: (target, prop, receiver) =>
          prop === 'insertRule' ? () => Promise.reject(new Error('disk full')) : (Reflect.get(target, prop, receiver) as unknown),
      });
      return work({ ...repos, gradingRules, masterModels });
    });
  }
}

/** AT-03 source: set "בנות 3-12", base 6; A fixed, B range, C manual. */
const seed = async (uow: InMemoryUnitOfWork = new InMemoryUnitOfWork()) => {
  const { useCases, clock } = setupUseCases(uow);
  const sarafan = value(await useCases.modelTypes.create('סרפן'));
  const girls = value(await useCases.modelCategories.create('ילדות'));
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
      modelTypeId: sarafan.id,
      categoryId: girls.id,
      sizeSetId: set.id,
      sizeIds: LABELS.map(id),
      baseSizeId: id('6'),
    }),
  );
  const parameter = async (letter: string, name: string, baseValue: number) => {
    const p = value(await useCases.parameters.create(model.id, { letter, name }));
    value(await useCases.parameters.saveBaseValues(model.id, [{ parameterId: p.id, baseValue }]));
    return p;
  };
  const a = await parameter('A', 'אורך', 68);
  value(await useCases.gradingRules.save(a.id, { method: 'fixed', fixedIncrement: 3 }));
  const b = await parameter('B', 'רוחב', 31);
  value(
    await useCases.gradingRules.save(b.id, {
      method: 'range',
      ranges: [
        { fromSizeId: id('3'), toSizeId: id('8'), increment: 1, notes: 'קטנות' },
        { fromSizeId: id('8'), toSizeId: id('12'), increment: 2 },
      ],
    }),
  );
  const c = await parameter('C', 'עומק צוואר', 5);
  const transitions = LABELS.slice(1).map((to, i) => ({ fromSizeId: id(LABELS[i] ?? ''), toSizeId: id(to), increment: 0.5 }));
  value(await useCases.gradingRules.save(c.id, { method: 'manual', manual: transitions }));
  return { uow, clock, useCases, sarafan, girls, clientA, clientB, winter, summer, id, set, model, a, b, c };
};

type Seeded = Awaited<ReturnType<typeof seed>>;

const saveMaster = (s: Seeded, extra: Record<string, unknown> = {}) =>
  s.useCases.masterModels.saveFromModel({
    modelId: s.model.id,
    name: 'סרפן כותנה',
    modelTypeId: s.sarafan.id,
    categoryId: s.girls.id,
    sizeSetId: s.set.id,
    ...extra,
  });

/** Parameters with their rules, without ids – to compare a copy with its source. */
const structureOf = async (s: Seeded, modelId: string) => {
  const parameters = value(await s.useCases.parameters.list(modelId));
  const overview = value(await s.useCases.gradingRules.overview(modelId));
  return parameters.map((p) => {
    const grading = overview.parameters.find((g) => g.parameter.id === p.id);
    return {
      letter: p.letter,
      name: p.name,
      sortOrder: p.sortOrder,
      baseValue: p.baseValue,
      gradingMethod: p.gradingMethod,
      fixedIncrement: p.fixedIncrement,
      ranges: (grading?.ranges ?? []).map((r) => [r.fromSizeId, r.toSizeId, r.increment, r.notes]),
      manual: (grading?.manual ?? []).map((r) => [r.fromSizeId, r.toSizeId, r.increment]),
    };
  });
};

describe('save a model as a master (BR-04)', () => {
  it('a new master is version 1 of its own family, linked to the model, with copied parameters and rules', async () => {
    const s = await seed();
    const master = value(await saveMaster(s, { notes: 'בסיס לסרפנים' }));

    expect(master).toMatchObject({
      versionNumber: 1,
      familyId: master.id,
      previousVersionId: null,
      status: 'active',
      createdFromModelId: s.model.id,
      sizeSetId: s.set.id,
      baseSizeId: s.id('6'),
      notes: 'בסיס לסרפנים',
    });
    const detail = value(await s.useCases.masterModels.get(master.id));
    expect(detail.master).toMatchObject({ parameterCount: 3, createdFromModelName: 'סרפן כותנה', sizeSetName: 'בנות 3-12', baseSizeLabel: '6' });
    expect(detail.sizes.map((x) => x.label)).toEqual([...LABELS]);
    expect(detail.parameters.map((p) => [p.letter, p.name, p.sortOrder, p.baseValue, p.gradingMethod, p.fixedIncrement])).toEqual([
      ['A', 'אורך', 1, 68, 'fixed', 3],
      ['B', 'רוחב', 2, 31, 'range', null],
      ['C', 'עומק צוואר', 3, 5, 'manual', null],
    ]);
    const b = detail.parameters[1];
    expect(b?.ranges.map((r) => [detail.sizeLabels[r.fromSizeId], detail.sizeLabels[r.toSizeId], r.increment, r.notes])).toEqual([
      ['3', '8', 1, 'קטנות'],
      ['8', '12', 2, null],
    ]);
    expect(detail.parameters[2]?.manual).toHaveLength(7);
    // New ids – never the model's.
    const modelIds = new Set(value(await s.useCases.parameters.list(s.model.id)).map((p) => p.id));
    expect(detail.parameters.some((p) => modelIds.has(p.id))).toBe(false);
  });

  it('a model without a set gets a new set from its active sizes, with its base size; the set name must be new', async () => {
    const s = await seed();
    const removed = value(await s.useCases.modelSizes.list(s.model.id)).find((x) => x.label === '12');
    value(await s.useCases.modelSizes.setActive(removed?.id ?? '', false));

    expect(failure(await saveMaster(s, { sizeSetId: null, newSizeSetName: 'בנות 3-12' })).details).toEqual({ newSizeSetName: 'duplicate' });
    expect(failure(await saveMaster(s, { sizeSetId: null })).details).toEqual({ newSizeSetName: 'required' });

    const master = value(await saveMaster(s, { sizeSetId: null, newSizeSetName: 'סרפן 3-10' }));
    const set = value(await s.useCases.sizeSets.get(master.sizeSetId));
    expect(set).toMatchObject({ name: 'סרפן 3-10', defaultBaseSizeLabel: '6' });
    expect(set.items.map((i) => i.label)).toEqual(['3', '4', '5', '6', '7', '8', '10']);
  });

  it('an existing set must include the base size of the model', async () => {
    const s = await seed();
    const small = value(await s.useCases.sizeSets.create({ name: 'קטנות', sizeIds: [s.id('3'), s.id('4')] }));
    expect(failure(await saveMaster(s, { sizeSetId: small.id })).details).toEqual({ sizeSetId: 'base_not_in_sizes' });
    expect(value(await s.useCases.masterModels.list())).toEqual([]);
  });

  it('an active master needs a grading method on every parameter [BP §11]; a draft may be incomplete', async () => {
    const s = await seed();
    value(await s.useCases.parameters.create(s.model.id, { letter: 'D', name: 'כתף' }));

    const error = failure(await saveMaster(s));
    expect(error).toMatchObject({ code: 'VALIDATION_FAILED', details: { reason: 'master_parameters_without_method', text: 'D' } });

    const draft = value(await saveMaster(s, { status: 'draft' }));
    expect(draft.status).toBe('draft');
    expect(failure(await s.useCases.masterModels.update(draft.id, { name: draft.name, status: 'active' })).details).toMatchObject({
      reason: 'master_parameters_without_method',
    });
  });

  it('a model without parameters is not saved as a master', async () => {
    const s = await seed();
    const empty = value(
      await s.useCases.models.create({
        clientId: s.clientA.id,
        seasonId: s.winter.id,
        name: 'ריק',
        modelTypeId: s.sarafan.id,
        sizeIds: [s.id('6')],
        baseSizeId: s.id('6'),
      }),
    );
    expect(failure(await saveMaster(s, { modelId: empty.id })).details).toMatchObject({ reason: 'master_model_without_parameters' });
  });

  it('nothing is saved when the copy fails half way (one transaction)', async () => {
    const uow = new FailingCopy();
    const s = await seed(uow);
    uow.failing = true;
    expect(failure(await saveMaster(s, { sizeSetId: null, newSizeSetName: 'חדש' })).code).toBe('INTERNAL');
    uow.failing = false;
    expect(value(await s.useCases.masterModels.list())).toEqual([]);
    expect(value(await s.useCases.sizeSets.list()).map((x) => x.name)).toEqual(['בנות 3-12']);
    expect(uow.tables.masterParameters.size).toBe(0);
  });
});

describe('master versions and editing (BR-05, D-17)', () => {
  it('a new version continues the family: number + 1, previous version linked, the old one unchanged', async () => {
    const s = await seed();
    const v1 = value(await saveMaster(s));
    value(await s.useCases.parameters.saveBaseValues(s.model.id, [{ parameterId: s.a.id, baseValue: 70 }]));

    const v2 = value(await saveMaster(s, { familyId: v1.familyId, name: 'סרפן כותנה מעודכן' }));
    const v3 = value(await saveMaster(s, { familyId: v1.familyId }));

    expect(v2).toMatchObject({ familyId: v1.id, versionNumber: 2, previousVersionId: v1.id, name: 'סרפן כותנה מעודכן' });
    expect(v3).toMatchObject({ versionNumber: 3, previousVersionId: v2.id });
    const old = value(await s.useCases.masterModels.get(v1.id));
    expect(old.master.status).toBe('active');
    expect(old.parameters[0]?.baseValue).toBe(68);
    expect(value(await s.useCases.masterModels.get(v2.id)).parameters[0]?.baseValue).toBe(70);
    expect(old.family.map((m) => m.versionNumber)).toEqual([1, 2, 3]);
  });

  it('an unknown family is rejected', async () => {
    const s = await seed();
    expect(failure(await saveMaster(s, { familyId: 'missing' })).details).toEqual({ familyId: 'not_found' });
  });

  it('only name, status and notes are edited; archiving hides it from the active list', async () => {
    const s = await seed();
    const master = value(await saveMaster(s));

    const edited = value(await s.useCases.masterModels.update(master.id, { name: 'סרפן בסיס', status: 'archived', notes: 'ישן' }));

    expect(edited).toMatchObject({ name: 'סרפן בסיס', status: 'archived', notes: 'ישן', versionNumber: 1, sizeSetId: s.set.id });
    expect(value(await s.useCases.masterModels.list({ status: 'active' }))).toEqual([]);
    expect(value(await s.useCases.masterModels.list()).map((m) => m.name)).toEqual(['סרפן בסיס']);
    expect(failure(await s.useCases.masterModels.update(master.id, { name: ' ' })).details).toEqual({ name: 'required' });
  });
});

describe('create a model from a master (BR-02, AT-03)', () => {
  const fromMaster = async (s: Seeded, masterModelId: string, name = 'סרפן בנות') =>
    s.useCases.models.create({
      clientId: s.clientB.id,
      seasonId: s.summer.id,
      name,
      modelTypeId: s.sarafan.id,
      sizeSetId: s.set.id,
      sizeIds: LABELS.map(s.id),
      baseSizeId: s.id('6'),
      source: { type: 'master', masterModelId },
    });

  it('copies letters, names, order, base values, methods, fixed jumps, ranges and manual transitions', async () => {
    const s = await seed();
    const master = value(await saveMaster(s));

    const model = value(await fromMaster(s, master.id));

    expect(model).toMatchObject({ sourceType: 'master', sourceMasterModelId: master.id, sourceModelId: null, baseSizeId: s.id('6') });
    expect(await structureOf(s, model.id)).toEqual(await structureOf(s, s.model.id));
    const parameters = value(await s.useCases.parameters.list(model.id));
    const masterParameters = value(await s.useCases.masterModels.get(master.id)).parameters;
    expect(parameters.map((p) => [p.source, p.sourceMasterParameterId])).toEqual(masterParameters.map((p) => ['master', p.id]));
    const summary = value(await s.useCases.models.get(model.id));
    expect(summary).toMatchObject({ sourceMasterName: 'סרפן כותנה', sourceMasterVersion: 1, firstSizeLabel: '3', lastSizeLabel: '12', baseSizeLabel: '6' });
    expect(value(await s.useCases.masterModels.get(master.id)).master.usageCount).toBe(1);
  });

  it('the new model is independent: changing it leaves the master as it was', async () => {
    const s = await seed();
    const master = value(await saveMaster(s));
    const model = value(await fromMaster(s, master.id));
    const [a, , c] = value(await s.useCases.parameters.list(model.id));

    value(await s.useCases.parameters.saveBaseValues(model.id, [{ parameterId: a?.id ?? '', baseValue: 70 }]));
    value(await s.useCases.parameters.delete(c?.id ?? ''));

    const after = value(await s.useCases.masterModels.get(master.id)).parameters;
    expect(after.map((p) => [p.letter, p.baseValue])).toEqual([
      ['A', 68],
      ['B', 31],
      ['C', 5],
    ]);
  });

  it('D-30: a draft or archived master is refused, and no model is created', async () => {
    const s = await seed();
    const master = value(await saveMaster(s, { status: 'draft' }));
    expect(failure(await fromMaster(s, master.id)).details).toEqual({ sourceId: 'inactive' });
    value(await s.useCases.masterModels.update(master.id, { name: master.name, status: 'archived' }));
    expect(failure(await fromMaster(s, master.id)).details).toEqual({ sourceId: 'inactive' });
    expect(failure(await fromMaster(s, 'missing')).details).toEqual({ sourceId: 'not_found' });
    expect(value(await s.useCases.models.list({ clientId: s.clientB.id }))).toEqual([]);
  });

  it('a failure half way leaves no model, sizes or parameters (AT-03 rollback)', async () => {
    const uow = new FailingCopy();
    const s = await seed(uow);
    const master = value(await saveMaster(s));
    const before = { models: uow.tables.models.size, sizes: uow.tables.modelSizes.size, parameters: uow.tables.parameters.size };
    uow.failing = true;

    expect(failure(await fromMaster(s, master.id)).code).toBe('INTERNAL');

    expect({ models: uow.tables.models.size, sizes: uow.tables.modelSizes.size, parameters: uow.tables.parameters.size }).toEqual(before);
  });

  it('describeSource offers the master set, its sizes, base size, type and counts', async () => {
    const s = await seed();
    const master = value(await saveMaster(s));
    expect(value(await s.useCases.models.describeSource({ type: 'master', masterModelId: master.id }))).toEqual({
      name: 'סרפן כותנה',
      versionNumber: 1,
      modelTypeId: s.sarafan.id,
      categoryId: s.girls.id,
      sizeSetId: s.set.id,
      sizeIds: LABELS.map(s.id),
      baseSizeId: s.id('6'),
      parameterCount: 3,
      ruleCount: 9,
    });
  });
});

describe('duplicate a model (BR-03, D-18, AT-04)', () => {
  const duplicate = async (s: Seeded, sizeIds: readonly string[] = LABELS.map(s.id)) =>
    s.useCases.models.create({
      clientId: s.clientB.id,
      seasonId: s.summer.id,
      name: 'סרפן נערות',
      modelTypeId: s.sarafan.id,
      sizeIds,
      baseSizeId: s.id('6'),
      source: { type: 'duplicate', sourceModelId: s.model.id },
    });

  it('to another client and season: same sizes, base size, parameters and rules, new ids; no table and no versions', async () => {
    const s = await seed();
    value(await s.useCases.workingTable.calculate(s.model.id, 'calculate'));
    value(await s.useCases.versions.create(s.model.id, { status: 'draft' }));

    const copy = value(await duplicate(s));

    expect(copy).toMatchObject({ sourceType: 'duplicate', sourceModelId: s.model.id, sourceMasterModelId: null, clientId: s.clientB.id });
    expect(value(await s.useCases.models.get(copy.id)).sourceModelName).toBe('סרפן כותנה');
    expect(await structureOf(s, copy.id)).toEqual(await structureOf(s, s.model.id));
    const original = value(await s.useCases.parameters.list(s.model.id));
    const copied = value(await s.useCases.parameters.list(copy.id));
    expect(copied.map((p) => [p.source, p.sourceModelParameterId])).toEqual(original.map((p) => ['duplicate', p.id]));
    expect(copied.some((p) => original.some((o) => o.id === p.id))).toBe(false);
    expect(value(await s.useCases.modelSizes.list(copy.id)).map((x) => x.label)).toEqual([...LABELS]);
    expect(value(await s.useCases.workingTable.get(copy.id)).cells).toEqual([]);
    expect(value(await s.useCases.versions.list(copy.id))).toEqual([]);
  });

  it('a removed parameter and an inactive size are not offered or copied', async () => {
    const s = await seed();
    const twelve = value(await s.useCases.modelSizes.list(s.model.id)).find((x) => x.label === '12');
    value(await s.useCases.modelSizes.setActive(twelve?.id ?? '', false));
    value(await s.useCases.workingTable.calculate(s.model.id, 'calculate'));
    value(await s.useCases.versions.create(s.model.id, { status: 'draft' }));
    expect(value(await s.useCases.parameters.delete(s.c.id))).toBe('deactivated');

    const offered = value(await s.useCases.models.describeSource({ type: 'duplicate', sourceModelId: s.model.id }));
    expect(offered).toMatchObject({ name: 'סרפן כותנה', versionNumber: null, sizeIds: LABELS.slice(0, 7).map(s.id), parameterCount: 2, ruleCount: 2 });

    const copy = value(await duplicate(s, offered.sizeIds));
    expect(value(await s.useCases.parameters.list(copy.id)).map((p) => p.letter)).toEqual(['A', 'B']);
  });

  it('a change in the copy does not change the source (AT-04)', async () => {
    const s = await seed();
    const copy = value(await duplicate(s));
    const b = value(await s.useCases.parameters.list(copy.id)).find((p) => p.letter === 'B');

    value(await s.useCases.gradingRules.save(b?.id ?? '', { method: 'fixed', fixedIncrement: 1 }));

    expect((await structureOf(s, s.model.id))[1]).toMatchObject({ gradingMethod: 'range', ranges: [[s.id('3'), s.id('8'), 1, 'קטנות'], [s.id('8'), s.id('12'), 2, null]] });
  });

  it('a duplicate of a missing model is refused', async () => {
    const s = await seed();
    const error = failure(
      await s.useCases.models.create({
        clientId: s.clientB.id,
        seasonId: s.summer.id,
        name: 'x',
        modelTypeId: s.sarafan.id,
        sizeIds: [s.id('6')],
        baseSizeId: s.id('6'),
        source: { type: 'duplicate', sourceModelId: 'missing' },
      }),
    );
    expect(error.details).toEqual({ sourceId: 'not_found' });
  });
});

describe('deleting what masters and duplicates depend on (BR-18)', () => {
  it('the source of a duplicate or of a master cannot be deleted', async () => {
    const s = await seed();
    const copy = value(
      await s.useCases.models.create({
        clientId: s.clientA.id,
        seasonId: s.winter.id,
        name: 'עותק',
        modelTypeId: s.sarafan.id,
        sizeIds: LABELS.map(s.id),
        baseSizeId: s.id('6'),
        source: { type: 'duplicate', sourceModelId: s.model.id },
      }),
    );
    expect(failure(await s.useCases.models.delete(s.model.id)).details).toEqual({ reason: 'model_has_duplicates', count: 1 });
    value(await s.useCases.models.delete(copy.id));

    value(await saveMaster(s));
    expect(failure(await s.useCases.models.delete(s.model.id)).details).toEqual({ reason: 'model_is_master_source', count: 1 });
  });

  it('a size, set, type or library entry used only by a master counts as used', async () => {
    const s = await seed();
    const otherType = value(await s.useCases.modelTypes.create('גולף'));
    value(await saveMaster(s, { modelTypeId: otherType.id }));

    expect(value(await s.useCases.modelTypes.list()).find((t) => t.id === otherType.id)?.usageCount).toBe(1);
    expect(value(await s.useCases.sizeSets.get(s.set.id)).usageCount).toBe(2);
  });
});
