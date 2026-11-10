import type { FieldErrors } from '../../domain/common/validation';
import type { Model } from '../../domain/models/Model';
import { insertionIndex, moveItem, type ModelSize, type ModelSizesFields, type ModelSizeSource } from '../../domain/sizes/ModelSize';
import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { ModelSizeView, SizeSetDetail } from '../../ports/repositories/SizeRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { ModelSizeUseCases } from '../UseCases';
import { toModel } from '../models/toModel';
import { createRunner, notFound, ruleViolation, validationFailed } from '../common/useCaseRunner';

// The independent size list of a model (BR-06, BR-07, D-19, D-20; docs/02-ui-spec.md §8.3).
// Model sizes are numbered 1..n in model order; that order drives grading [BP §34.1].

export interface ModelSizeDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

export const toModelSize = ({ label: _l, sizeType: _t, generalOrder: _g, ...modelSize }: ModelSizeView): ModelSize => modelSize;

const requireModel = async (repos: Repositories, id: string): Promise<Model> => {
  const model = await repos.models.get(id);
  if (model === null) throw notFound('model', id);
  return toModel(model);
};

const requireModelSize = async (repos: Repositories, id: string): Promise<ModelSizeView> => {
  const modelSize = await repos.modelSizes.get(id);
  if (modelSize === null) throw notFound('modelSize', id);
  return modelSize;
};

/** Writes sort_order 1..n in the given order, only where it changed. */
const renumber = async (repos: Repositories, sizes: readonly ModelSizeView[], now: IsoDateTime) => {
  for (const [position, size] of sizes.entries()) {
    if (size.sortOrder !== position + 1) {
      await repos.modelSizes.update({ ...toModelSize(size), sortOrder: position + 1, updatedAt: now });
    }
  }
};

/** Size changes show up in "recently updated" lists. */
const touchModel = (repos: Repositories, model: Model, now: IsoDateTime, changes: Partial<Model> = {}) =>
  repos.models.update({ ...model, ...changes, updatedAt: now });

/** Active sizes of a set, in set order (BR-01: inactive items and sizes are not copied). */
export const activeSetSizeIds = (set: SizeSetDetail): Uuid[] =>
  set.items.filter((item) => item.isActive && item.sizeIsActive).map((item) => item.sizeId);

/**
 * References of the sizes chosen for a new model (D-20): the set, when given, exists and is active;
 * every size exists and is active. Returns the set for the `source` of each model size.
 */
export const checkNewModelSizes = async (
  repos: Repositories,
  fields: ModelSizesFields,
): Promise<{ errors: FieldErrors; set: SizeSetDetail | null }> => {
  const errors: FieldErrors = {};
  let set: SizeSetDetail | null = null;
  if (fields.sizeSetId !== null) {
    set = await repos.sizeSets.get(fields.sizeSetId);
    if (set === null) errors['sizeSetId'] = 'not_found';
    else if (!set.isActive) errors['sizeSetId'] = 'inactive';
  }
  for (const sizeId of fields.sizeIds) {
    const size = await repos.sizes.get(sizeId);
    if (size === null) errors['sizeIds'] = 'not_found';
    else if (!size.isActive) errors['sizeIds'] = 'inactive';
  }
  return { errors, set };
};

/** Creates the model sizes of a new model in the chosen order (BR-01, inside the create transaction). */
export const insertNewModelSizes = async (
  repos: Repositories,
  ids: IdGenerator,
  modelId: Uuid,
  fields: ModelSizesFields,
  set: SizeSetDetail | null,
  now: IsoDateTime,
  /** BR-23: imported sizes. */
  sourceOverride: ModelSizeSource | null = null,
) => {
  const fromSet = new Set(set?.items.map((item) => item.sizeId) ?? []);
  for (const [index, sizeId] of fields.sizeIds.entries()) {
    const source: ModelSizeSource = sourceOverride ?? (fromSet.has(sizeId as Uuid) ? 'size_set' : 'manual');
    await repos.modelSizes.insert({
      id: ids.newId(),
      modelId,
      sizeId: sizeId as Uuid,
      sortOrder: index + 1,
      isActive: true,
      source,
      createdAt: now,
      updatedAt: now,
    });
  }
};

export const makeModelSizeUseCases = ({ uow, clock, ids, logger }: ModelSizeDeps): ModelSizeUseCases => {
  const run = createRunner(logger);

  /** BR-06: a new size goes in place by general order; a size removed earlier is reactivated. */
  const addSize = async (repos: Repositories, model: Model, sizeId: string, source: ModelSizeSource, now: IsoDateTime) => {
    const current = await repos.modelSizes.listByModel(model.id);
    const existing = current.find((s) => s.sizeId === sizeId);
    if (existing !== undefined) {
      if (existing.isActive) throw validationFailed({ sizeId: 'duplicate' });
      await repos.modelSizes.update({ ...toModelSize(existing), isActive: true, updatedAt: now });
      return existing.id;
    }
    const size = await repos.sizes.get(sizeId);
    if (size === null) throw validationFailed({ sizeId: 'not_found' });
    if (!size.isActive) throw validationFailed({ sizeId: 'inactive' });
    const index = insertionIndex(current, size.sortOrder);
    const modelSize: ModelSize = {
      id: ids.newId(),
      modelId: model.id,
      sizeId: size.id,
      sortOrder: index + 1,
      isActive: true,
      source,
      createdAt: now,
      updatedAt: now,
    };
    // Make room first, so the order stays 1..n (the new row already has its number).
    const placeholder: ModelSizeView = { ...modelSize, label: size.label, sizeType: size.sizeType, generalOrder: size.sortOrder };
    await renumber(repos, [...current.slice(0, index), placeholder, ...current.slice(index)], now);
    await repos.modelSizes.insert(modelSize);
    return modelSize.id;
  };

  return {
    list: (modelId) =>
      run('modelSizes.list', () =>
        uow.run(async (repos) => {
          await requireModel(repos, modelId);
          return repos.modelSizes.listByModel(modelId);
        }),
      ),

    add: (modelId, sizeId) =>
      run('modelSizes.add', () =>
        uow.run(async (repos) => {
          const model = await requireModel(repos, modelId);
          const now = clock.now();
          const id = await addSize(repos, model, sizeId, 'manual', now);
          await touchModel(repos, model, now);
          logger.info('model size added', { modelId, sizeId });
          return requireModelSize(repos, id);
        }),
      ),

    addFromSet: (modelId, sizeSetId) =>
      run('modelSizes.addFromSet', () =>
        uow.run(async (repos) => {
          const model = await requireModel(repos, modelId);
          const set = await repos.sizeSets.get(sizeSetId);
          if (set === null) throw validationFailed({ sizeSetId: 'not_found' });
          if (!set.isActive) throw validationFailed({ sizeSetId: 'inactive' });
          const now = clock.now();
          const present = await repos.modelSizes.listByModel(modelId);
          const added: string[] = [];
          for (const sizeId of activeSetSizeIds(set)) {
            if (present.some((s) => s.sizeId === sizeId && s.isActive)) continue;
            added.push(await addSize(repos, model, sizeId, 'size_set', now));
          }
          // D-20: a model without a base size (created before stage 2) takes the set default.
          const sizes = await repos.modelSizes.listByModel(modelId);
          const defaultBase = sizes.find((s) => s.sizeId === set.defaultBaseSizeId && s.isActive);
          await touchModel(repos, model, now, model.baseSizeId === null && defaultBase ? { baseSizeId: defaultBase.sizeId } : {});
          logger.info('model sizes added from set', { modelId, sizeSetId, added: added.length });
          return sizes.filter((s) => added.includes(s.id));
        }),
      ),

    move: (id, direction) =>
      run('modelSizes.move', () =>
        uow.run(async (repos) => {
          const modelSize = await requireModelSize(repos, id);
          const sizes = await repos.modelSizes.listByModel(modelSize.modelId);
          const now = clock.now();
          await renumber(repos, moveItem(sizes, sizes.findIndex((s) => s.id === id), direction), now);
          await touchModel(repos, await requireModel(repos, modelSize.modelId), now);
          return null;
        }),
      ),

    setActive: (id, active) =>
      run('modelSizes.setActive', () =>
        uow.run(async (repos) => {
          const modelSize = await requireModelSize(repos, id);
          const model = await requireModel(repos, modelSize.modelId);
          // D-20: the base size cannot be deactivated before it is replaced.
          if (!active && model.baseSizeId === modelSize.sizeId) throw ruleViolation('base_size_locked');
          const now = clock.now();
          // D-19: working table cells of a deactivated size stay (stage 4); nothing else changes here.
          await repos.modelSizes.update({ ...toModelSize(modelSize), isActive: active, updatedAt: now });
          await touchModel(repos, model, now);
          logger.info(active ? 'model size reactivated' : 'model size deactivated', { modelId: model.id, sizeId: modelSize.sizeId });
          return requireModelSize(repos, id);
        }),
      ),

    setBase: (id) =>
      run('modelSizes.setBase', () =>
        uow.run(async (repos) => {
          const modelSize = await requireModelSize(repos, id);
          const model = await requireModel(repos, modelSize.modelId);
          // D-20 / BR-08 check 3: the base size is an active size of the model.
          if (!modelSize.isActive) throw ruleViolation('base_size_inactive');
          const updated: Model = { ...model, baseSizeId: modelSize.sizeId, updatedAt: clock.now() };
          await repos.models.update(updated);
          logger.info('base size changed', { modelId: model.id, sizeId: modelSize.sizeId });
          return updated;
        }),
      ),

    delete: (id) =>
      run('modelSizes.delete', () =>
        uow.run(async (repos) => {
          const modelSize = await requireModelSize(repos, id);
          const model = await requireModel(repos, modelSize.modelId);
          if (model.baseSizeId === modelSize.sizeId) throw ruleViolation('base_size_locked');
          const now = clock.now();
          // BR-07: a size that appeared in one of the model's versions is deactivated instead (D-19).
          if (await repos.versions.isSizeUsedByModel(model.id, modelSize.sizeId)) {
            await repos.modelSizes.update({ ...toModelSize(modelSize), isActive: false, updatedAt: now });
            await touchModel(repos, model, now);
            logger.info('model size in a version deactivated instead of deleted', { modelId: model.id, sizeId: modelSize.sizeId });
            return 'deactivated' as const;
          }
          await repos.modelSizes.delete(id);
          await renumber(repos, await repos.modelSizes.listByModel(model.id), now);
          await touchModel(repos, model, now);
          logger.info('model size deleted', { modelId: model.id, sizeId: modelSize.sizeId });
          return 'deleted' as const;
        }),
      ),
  };
};
