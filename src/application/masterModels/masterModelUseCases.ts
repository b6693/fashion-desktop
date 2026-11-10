import type { GradingMethod } from '../../domain/grading/rules';
import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import {
  nextMasterVersion,
  parametersWithoutMethod,
  validateMasterDetails,
  validateSaveAsMaster,
  type MasterModel,
  type MasterStatus,
  type SaveAsMasterFields,
} from '../../domain/masterModels/MasterModel';
import { copyStructure, type StructureParameter } from '../../domain/models/copyStructure';
import type { SizeSet, SizeSetItem } from '../../domain/sizes/SizeSet';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { MasterModelSummary } from '../../ports/repositories/MasterModelRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { MasterModelDetail, MasterModelUseCases } from '../UseCases';
import { createRunner, notFound, ruleViolation, validationFailed } from '../common/useCaseRunner';
import { insertMasterStructure, readModelStructure } from '../models/structure';

export interface MasterModelDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

const requireMaster = async (repos: Repositories, id: string): Promise<MasterModelSummary> => {
  const master = await repos.masterModels.get(id);
  if (master === null) throw notFound('master_model', id);
  return master;
};

const toMaster = (summary: MasterModelSummary): MasterModel => {
  const {
    modelTypeName: _t,
    categoryName: _c,
    sizeSetName: _s,
    baseSizeLabel: _b,
    createdFromModelName: _f,
    parameterCount: _p,
    usageCount: _u,
    ...master
  } = summary;
  return master;
};

/** [BP §11]: an active master needs a grading method on every parameter; the letters go in the message. */
const requireMethods = (status: MasterStatus, parameters: readonly { letter: string; gradingMethod: GradingMethod | null }[]) => {
  if (status !== 'active') return;
  const letters = parametersWithoutMethod(parameters);
  if (letters.length > 0) {
    throw new AppErrorException(
      appError('VALIDATION_FAILED', 'master_parameters_without_method', { reason: 'master_parameters_without_method', text: letters.join(', ') }),
    );
  }
};

/** BR-04 / D-20: an existing set that includes the base size, or a new set made of the given sizes. */
const resolveSizeSet = async (
  repos: Repositories,
  { clock, ids }: Pick<MasterModelDeps, 'clock' | 'ids'>,
  sizeIds: readonly string[],
  baseSizeId: string,
  sizeSetId: string | null,
  newSizeSetName: string | null,
  errors: FieldErrors,
): Promise<{ id: Uuid; create: (() => Promise<void>) | null }> => {
  if (sizeSetId !== null) {
    const set = await repos.sizeSets.get(sizeSetId);
    if (set === null) errors['sizeSetId'] = 'not_found';
    else if (!set.isActive) errors['sizeSetId'] = 'inactive';
    else if (!set.items.some((i) => i.isActive && i.sizeId === baseSizeId)) errors['sizeSetId'] = 'base_not_in_sizes';
    return { id: sizeSetId as Uuid, create: null };
  }
  const name = newSizeSetName ?? '';
  if ((await repos.sizeSets.findByName(name)) !== null) errors['newSizeSetName'] = 'duplicate';
  const id = ids.newId();
  const create = async () => {
    const now = clock.now();
    const set: SizeSet = { id, name, defaultBaseSizeId: baseSizeId as Uuid, notes: null, isActive: true, createdAt: now, updatedAt: now };
    const items: SizeSetItem[] = sizeIds.map((sizeId, index) => ({
      id: ids.newId(),
      sizeSetId: id,
      sizeId: sizeId as Uuid,
      sortOrder: index + 1,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }));
    await repos.sizeSets.insert(set);
    await repos.sizeSets.replaceItems(id, items);
  };
  return { id, create };
};

/** What a new master is made of: a model's structure (BR-04) or an imported table (BR-23). */
export interface MasterSource {
  readonly structure: readonly StructureParameter[];
  readonly baseSizeId: string;
  /** In order – the items of a new set. */
  readonly sizeIds: readonly string[];
  readonly createdFromModelId: Uuid | null;
}

/** Creates a master (version 1, or the next version of a family) inside the caller's transaction. */
export const insertMaster = async (
  repos: Repositories,
  deps: Omit<MasterModelDeps, 'uow'>,
  fields: SaveAsMasterFields,
  source: MasterSource,
): Promise<MasterModel> => {
  const { clock, ids } = deps;
  if (source.structure.length === 0) throw ruleViolation('master_model_without_parameters');
  requireMethods(fields.status, source.structure);

  const referenceErrors: FieldErrors = {};
  const type = await repos.modelTypes.get(fields.modelTypeId);
  if (type === null) referenceErrors['modelTypeId'] = 'not_found';
  else if (!type.isActive) referenceErrors['modelTypeId'] = 'inactive';
  if (fields.categoryId !== null) {
    const category = await repos.modelCategories.get(fields.categoryId);
    if (category === null) referenceErrors['categoryId'] = 'not_found';
    else if (!category.isActive) referenceErrors['categoryId'] = 'inactive';
  }
  // BR-05: a new version continues an existing family.
  const previous = fields.familyId === null ? null : await repos.masterModels.latestInFamily(fields.familyId);
  if (fields.familyId !== null && previous === null) referenceErrors['familyId'] = 'not_found';
  const set = await resolveSizeSet(repos, deps, source.sizeIds, source.baseSizeId, fields.sizeSetId, fields.newSizeSetName, referenceErrors);
  if (hasErrors(referenceErrors)) throw validationFailed(referenceErrors);

  const now = clock.now();
  const id = ids.newId();
  const familyId = previous?.familyId ?? id;
  const master: MasterModel = {
    id,
    familyId,
    previousVersionId: previous?.id ?? null,
    name: fields.name,
    modelTypeId: fields.modelTypeId as Uuid,
    categoryId: fields.categoryId as Uuid | null,
    versionNumber: nextMasterVersion(previous === null ? null : await repos.masterModels.highestVersion(familyId)),
    status: fields.status,
    sizeSetId: set.id,
    baseSizeId: source.baseSizeId as Uuid,
    createdFromModelId: source.createdFromModelId,
    notes: fields.notes,
    createdAt: now,
    updatedAt: now,
  };
  // One transaction: the set (when new), the master, its parameters and rules – or nothing.
  await set.create?.();
  await repos.masterModels.insert(master);
  await insertMasterStructure(repos, master.id, copyStructure(source.structure, () => ids.newId()), now);
  deps.logger.info('master model created', {
    masterModelId: master.id,
    familyId,
    versionNumber: master.versionNumber,
    modelId: source.createdFromModelId,
    parameters: source.structure.length,
  });
  return master;
};

export const makeMasterModelUseCases = (deps: MasterModelDeps): MasterModelUseCases => {
  const { uow, clock, logger } = deps;
  const run = createRunner(logger);

  const detail = async (repos: Repositories, id: string): Promise<MasterModelDetail> => {
    const master = await requireMaster(repos, id);
    const set = await repos.sizeSets.get(master.sizeSetId);
    const parameters = await repos.masterModels.listParameters(id);
    const rules = await repos.masterModels.listRules(id);
    const sizeLabels = Object.fromEntries((await repos.sizes.list()).map((s) => [s.id, s.label]));
    const family = (await repos.masterModels.list({})).filter((m) => m.familyId === master.familyId);
    return {
      master,
      sizes: (set?.items ?? []).map((i) => ({ id: i.sizeId, label: i.label })),
      parameters: parameters.map((p) => ({ ...p, ranges: rules[p.id]?.ranges ?? [], manual: rules[p.id]?.manual ?? [] })),
      sizeLabels,
      family: family.sort((a, b) => a.versionNumber - b.versionNumber),
    };
  };

  return {
    list: (filter = {}) => run('masterModels.list', () => uow.run((r) => r.masterModels.list(filter))),

    get: (id) => run('masterModels.get', () => uow.run((r) => detail(r, id))),

    update: (id, input) =>
      run('masterModels.update', () =>
        uow.run(async (repos) => {
          const existing = toMaster(await requireMaster(repos, id));
          const { fields, errors } = validateMasterDetails(input);
          if (hasErrors(errors)) throw validationFailed(errors);
          if (fields.status === 'active' && existing.status !== 'active') {
            requireMethods(fields.status, await repos.masterModels.listParameters(id));
          }
          const master: MasterModel = { ...existing, ...fields, updatedAt: clock.now() };
          await repos.masterModels.update(master);
          logger.info('master model updated', { masterModelId: id, status: master.status });
          return master;
        }),
      ),

    saveFromModel: (input) =>
      run('masterModels.saveFromModel', () =>
        uow.run(async (repos) => {
          const model = await repos.models.get(input.modelId);
          if (model === null) throw notFound('model', input.modelId);
          const { fields, errors } = validateSaveAsMaster(input);
          if (hasErrors(errors)) throw validationFailed(errors);
          if (model.baseSizeId === null) throw ruleViolation('master_model_without_base_size');
          const sizeIds = (await repos.modelSizes.listByModel(model.id)).filter((s) => s.isActive).map((s) => s.sizeId);
          return insertMaster(repos, deps, fields, {
            structure: await readModelStructure(repos, model.id),
            baseSizeId: model.baseSizeId,
            sizeIds,
            createdFromModelId: model.id,
          });
        }),
      ),
  };
};
