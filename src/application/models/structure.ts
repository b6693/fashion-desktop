import type { CopiedParameter, StructureParameter } from '../../domain/models/copyStructure';
import type { MasterParameter } from '../../domain/masterModels/MasterModel';
import type { ModelParameter } from '../../domain/parameters/ModelParameter';
import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { Repositories } from '../../ports/UnitOfWork';

// Reading and writing the grading structure (parameters + rules) of models and masters, for the copies
// of stage 6 (BR-02 – BR-05). Always called inside the caller's UnitOfWork.

/** Parameters of the model that are not removed, with their rules (BR-03, BR-04: removed ones are not copied). */
export const readModelStructure = async (repos: Repositories, modelId: string): Promise<StructureParameter[]> => {
  const parameters = await repos.parameters.listByModel(modelId);
  const rules = await repos.gradingRules.listByModel(modelId);
  return parameters.map((p) => ({
    id: p.id,
    letter: p.letter,
    name: p.name,
    dictionaryId: p.dictionaryId,
    sortOrder: p.sortOrder,
    baseValue: p.baseValue,
    gradingMethod: p.gradingMethod,
    fixedIncrement: p.fixedIncrement,
    notes: p.notes,
    ranges: (rules[p.id]?.ranges ?? []).map(({ fromSizeId, toSizeId, increment, sortOrder, notes }) => ({
      fromSizeId,
      toSizeId,
      increment,
      sortOrder,
      notes,
    })),
    manual: (rules[p.id]?.manual ?? []).map(({ fromSizeId, toSizeId, increment, sortOrder }) => ({
      fromSizeId,
      toSizeId,
      increment,
      sortOrder,
      notes: null,
    })),
  }));
};

export const readMasterStructure = async (repos: Repositories, masterModelId: string): Promise<StructureParameter[]> => {
  const parameters = await repos.masterModels.listParameters(masterModelId);
  const rules = await repos.masterModels.listRules(masterModelId);
  const rows = (list: readonly { fromSizeId: string; toSizeId: string; increment: number; sortOrder: number; notes: string | null }[]) =>
    list.map(({ fromSizeId, toSizeId, increment, sortOrder, notes }) => ({ fromSizeId, toSizeId, increment, sortOrder, notes }));
  return parameters.map((p) => ({
    id: p.id,
    letter: p.letter,
    name: p.name,
    dictionaryId: p.dictionaryId,
    sortOrder: p.sortOrder,
    baseValue: p.baseValue,
    gradingMethod: p.gradingMethod,
    fixedIncrement: p.fixedIncrement,
    notes: p.notes,
    ranges: rows(rules[p.id]?.ranges ?? []),
    manual: rows(rules[p.id]?.manual ?? []),
  }));
};

/** Writes copied parameters and rules into a new model (BR-02: master; BR-03: duplicate; BR-23: import). */
export const insertModelStructure = async (
  repos: Repositories,
  modelId: Uuid,
  source: 'master' | 'duplicate' | 'historical_import',
  copied: readonly CopiedParameter[],
  now: IsoDateTime,
): Promise<void> => {
  for (const c of copied) {
    const parameter: ModelParameter = {
      id: c.id as Uuid,
      modelId,
      letter: c.letter,
      name: c.name,
      dictionaryId: c.dictionaryId as Uuid | null,
      sortOrder: c.sortOrder,
      source,
      sourceMasterParameterId: source === 'master' ? (c.sourceId as Uuid) : null,
      sourceModelParameterId: source === 'duplicate' ? (c.sourceId as Uuid) : null,
      baseValue: c.baseValue,
      gradingMethod: c.gradingMethod,
      fixedIncrement: c.fixedIncrement,
      notes: c.notes,
      removedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await repos.parameters.insert(parameter);
    const rule = (r: CopiedParameter['ranges'][number]) => ({
      id: r.id as Uuid,
      modelParameterId: parameter.id,
      fromSizeId: r.fromSizeId,
      toSizeId: r.toSizeId,
      increment: r.increment,
      sortOrder: r.sortOrder,
      createdAt: now,
      updatedAt: now,
    });
    if (c.ranges.length > 0 || c.manual.length > 0) {
      await repos.gradingRules.replaceForParameter(parameter.id, {
        ranges: c.ranges.map((r) => ({ ...rule(r), notes: r.notes })),
        manual: c.manual.map(rule),
      });
    }
  }
};

/** Writes copied parameters and rules into a new master (BR-04, BR-05). */
export const insertMasterStructure = async (
  repos: Repositories,
  masterModelId: Uuid,
  copied: readonly CopiedParameter[],
  now: IsoDateTime,
): Promise<void> => {
  for (const c of copied) {
    const parameter: MasterParameter = {
      id: c.id as Uuid,
      masterModelId,
      letter: c.letter,
      name: c.name,
      dictionaryId: c.dictionaryId as Uuid | null,
      sortOrder: c.sortOrder,
      baseValue: c.baseValue,
      gradingMethod: c.gradingMethod,
      fixedIncrement: c.fixedIncrement,
      notes: c.notes,
      createdAt: now,
      updatedAt: now,
    };
    await repos.masterModels.insertParameter(parameter);
    for (const [kind, rows] of [
      ['range', c.ranges],
      ['manual', c.manual],
    ] as const) {
      for (const r of rows) {
        await repos.masterModels.insertRule(kind, {
          id: r.id as Uuid,
          masterParameterId: parameter.id,
          fromSizeId: r.fromSizeId,
          toSizeId: r.toSizeId,
          increment: r.increment,
          sortOrder: r.sortOrder,
          notes: r.notes,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  }
};
