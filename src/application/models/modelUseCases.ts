import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { isUsableMaster } from '../../domain/masterModels/MasterModel';
import { copyStructure, countRules, type StructureParameter } from '../../domain/models/copyStructure';
import { validateModelInput, type Model, type ModelFields, type ModelSourceInput, type NewModelInput } from '../../domain/models/Model';
import { validateModelSizes } from '../../domain/sizes/ModelSize';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { ModelUseCases, SourceDefaults } from '../UseCases';
import { createRunner, hasDependents, notFound, validationFailed } from '../common/useCaseRunner';
import { checkNewModelSizes, insertNewModelSizes } from '../sizes/modelSizeUseCases';
import { insertModelStructure, readMasterStructure, readModelStructure } from './structure';
import { toModel } from './toModel';

export interface ModelDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

const requireModel = async (repos: Repositories, id: string): Promise<ModelSummary> => {
  const model = await repos.models.get(id);
  if (model === null) throw notFound('model', id);
  return model;
};

/**
 * Checks the references of a create / update. `current` is the stored model on update: an inactive
 * type or category that is already assigned may be kept, but not newly chosen (D-25).
 */
const checkReferences = async (
  repos: Repositories,
  clientId: string,
  fields: ModelFields,
  current: Model | null,
): Promise<FieldErrors> => {
  const errors: FieldErrors = {};

  const season = await repos.seasons.get(fields.seasonId);
  if (season === null) errors['seasonId'] = 'not_found';
  else if (season.clientId !== clientId) errors['seasonId'] = 'season_not_in_client'; // D-28, AT-02

  const type = await repos.modelTypes.get(fields.modelTypeId);
  if (type === null) errors['modelTypeId'] = 'not_found';
  else if (!type.isActive && type.id !== current?.modelTypeId) errors['modelTypeId'] = 'inactive';

  if (fields.categoryId !== null) {
    const category = await repos.modelCategories.get(fields.categoryId);
    if (category === null) errors['categoryId'] = 'not_found';
    else if (!category.isActive && category.id !== current?.categoryId) errors['categoryId'] = 'inactive';
  }

  // D-28: model number unique within its season, when given.
  if (fields.modelNumber !== null && errors['seasonId'] === undefined) {
    const sameNumber = await repos.models.findByNumber(fields.seasonId, fields.modelNumber);
    if (sameNumber !== null && sameNumber.id !== current?.id) errors['modelNumber'] = 'duplicate';
  }
  return errors;
};

export interface ResolvedSource {
  readonly sourceType: Model['sourceType'];
  readonly sourceMasterModelId: Uuid | null;
  readonly sourceModelId: Uuid | null;
  readonly structure: StructureParameter[];
}

/**
 * The source of a new model (docs/02-ui-spec.md §7 step 2). D-30: only an active master;
 * a duplicate may come from any client and season (D-18). Errors go on the `sourceId` field.
 */
const resolveSource = async (repos: Repositories, source: ModelSourceInput, errors: FieldErrors): Promise<ResolvedSource> => {
  const none: ResolvedSource = { sourceType: 'scratch', sourceMasterModelId: null, sourceModelId: null, structure: [] };
  if (source.type === 'master') {
    const master = await repos.masterModels.get(source.masterModelId);
    if (master === null) errors['sourceId'] = 'not_found';
    else if (!isUsableMaster(master)) errors['sourceId'] = 'inactive';
    if (master === null || !isUsableMaster(master)) return none;
    return { sourceType: 'master', sourceMasterModelId: master.id, sourceModelId: null, structure: await readMasterStructure(repos, master.id) };
  }
  if (source.type === 'duplicate') {
    const original = await repos.models.get(source.sourceModelId);
    if (original === null) {
      errors['sourceId'] = 'not_found';
      return none;
    }
    return { sourceType: 'duplicate', sourceMasterModelId: null, sourceModelId: original.id, structure: await readModelStructure(repos, original.id) };
  }
  return none;
};

/** Defaults the wizard offers for a source: sizes, base size, type, category and what will be copied. */
const describe = async (repos: Repositories, source: Exclude<ModelSourceInput, { type: 'scratch' }>): Promise<SourceDefaults> => {
  const activeSet = async (setId: string | null) => {
    const set = setId === null ? null : await repos.sizeSets.get(setId);
    return set !== null && set.isActive ? set : null;
  };
  if (source.type === 'master') {
    const master = await repos.masterModels.get(source.masterModelId);
    if (master === null) throw notFound('master_model', source.masterModelId);
    if (!isUsableMaster(master)) throw validationFailed({ sourceId: 'inactive' });
    const set = await repos.sizeSets.get(master.sizeSetId);
    const sizeIds = (set?.items ?? []).filter((i) => i.isActive && i.sizeIsActive).map((i) => i.sizeId);
    const structure = await readMasterStructure(repos, master.id);
    return {
      name: master.name,
      versionNumber: master.versionNumber,
      modelTypeId: master.modelTypeId,
      categoryId: master.categoryId,
      sizeSetId: (await activeSet(master.sizeSetId))?.id ?? null,
      sizeIds,
      baseSizeId: sizeIds.includes(master.baseSizeId) ? master.baseSizeId : null,
      parameterCount: structure.length,
      ruleCount: countRules(structure),
    };
  }
  const original = await repos.models.get(source.sourceModelId);
  if (original === null) throw notFound('model', source.sourceModelId);
  // BR-03: the active sizes, in model order.
  const sizeIds = (await repos.modelSizes.listByModel(original.id)).filter((s) => s.isActive).map((s) => s.sizeId);
  const structure = await readModelStructure(repos, original.id);
  return {
    name: original.name,
    versionNumber: null,
    modelTypeId: original.modelTypeId,
    categoryId: original.categoryId,
    sizeSetId: (await activeSet(original.initialSizeSetId))?.id ?? null,
    sizeIds,
    baseSizeId: original.baseSizeId !== null && sizeIds.includes(original.baseSizeId) ? original.baseSizeId : null,
    parameterCount: structure.length,
    ruleCount: countRules(structure),
  };
};

export type ModelSourceResolver = (repos: Repositories, errors: FieldErrors) => Promise<ResolvedSource>;

/**
 * Creates a model with its sizes and the parameters of its source, inside the caller's transaction
 * (BR-01 – BR-03, BR-23). Errors of the source go on `errors` (field `sourceId`).
 */
export const insertNewModel = async (
  repos: Repositories,
  { clock, ids, logger }: Omit<ModelDeps, 'uow'>,
  input: NewModelInput,
  resolve: ModelSourceResolver,
): Promise<Model> => {
    const client = await repos.clients.get(input.clientId);
    const { fields, errors } = validateModelInput(input);
    // D-20: sizes and a base size are part of creating a model (BR-01).
    const sizes = validateModelSizes(input);
    const fieldErrors = { ...errors, ...sizes.errors };
    if (client === null) fieldErrors['clientId'] = 'not_found';
    if (hasErrors(fieldErrors) || client === null) throw validationFailed(fieldErrors);

    const sizeCheck = await checkNewModelSizes(repos, sizes.fields);
    const sourceErrors: FieldErrors = {};
    const source = await resolve(repos, sourceErrors);
    const referenceErrors = { ...(await checkReferences(repos, client.id, fields, null)), ...sizeCheck.errors, ...sourceErrors };
    if (hasErrors(referenceErrors)) throw validationFailed(referenceErrors);

    const now = clock.now();
    const model: Model = {
      id: ids.newId(),
      clientId: client.id,
      ...fields,
      seasonId: fields.seasonId as Uuid,
      modelTypeId: fields.modelTypeId as Uuid,
      categoryId: fields.categoryId as Uuid | null,
      sourceType: source.sourceType,
      sourceMasterModelId: source.sourceMasterModelId,
      sourceModelId: source.sourceModelId,
      initialSizeSetId: sizeCheck.set?.id ?? null,
      baseSizeId: sizes.fields.baseSizeId as Uuid,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    // One transaction: the model, its sizes and the copied parameters and rules – or nothing (BR-02, BR-03).
    await repos.models.insert(model);
    await insertNewModelSizes(repos, ids, model.id, sizes.fields, sizeCheck.set, now, source.sourceType === 'historical_import' ? 'historical_import' : null);
    if (model.sourceType !== 'scratch') {
      await insertModelStructure(repos, model.id, model.sourceType, copyStructure(source.structure, () => ids.newId()), now);
    }
    logger.info('model created', {
      modelId: model.id,
      clientId: client.id,
      seasonId: model.seasonId,
      source: model.sourceType,
      sizes: sizes.fields.sizeIds.length,
      parameters: source.structure.length,
    });
    return model;
};

export const makeModelUseCases = ({ uow, clock, ids, logger }: ModelDeps): ModelUseCases => {
  const run = createRunner(logger);

  const setArchived = (name: string, id: string, archived: boolean) =>
    run(name, () =>
      uow.run(async (repos) => {
        const existing = toModel(await requireModel(repos, id));
        const now = clock.now();
        const model: Model = { ...existing, archivedAt: archived ? now : null, updatedAt: now };
        await repos.models.update(model);
        logger.info(archived ? 'model archived' : 'model restored from archive', { modelId: id });
        return model;
      }),
    );

  return {
    list: (filter = {}) => run('models.list', () => uow.run((r) => r.models.list(filter))),

    get: (id) => run('models.get', () => uow.run((r) => requireModel(r, id))),

    describeSource: (source) => run('models.describeSource', () => uow.run((r) => describe(r, source))),

    create: (input) =>
      run('models.create', () =>
        uow.run((repos) =>
          insertNewModel(repos, { clock, ids, logger }, input, (r, errors) => resolveSource(r, input.source ?? { type: 'scratch' }, errors)),
        ),
      ),

    update: (id, input) =>
      run('models.update', () =>
        uow.run(async (repos) => {
          const existing = toModel(await requireModel(repos, id));
          const { fields, errors } = validateModelInput(input);
          if (hasErrors(errors)) throw validationFailed(errors);

          const referenceErrors = await checkReferences(repos, existing.clientId, fields, existing);
          if (hasErrors(referenceErrors)) throw validationFailed(referenceErrors);

          const model: Model = {
            ...existing,
            ...fields,
            seasonId: fields.seasonId as Uuid,
            modelTypeId: fields.modelTypeId as Uuid,
            categoryId: fields.categoryId as Uuid | null,
            updatedAt: clock.now(),
          };
          await repos.models.update(model);
          logger.info('model updated', { modelId: id });
          return model;
        }),
      ),

    archive: (id) => setArchived('models.archive', id, true),

    unarchive: (id) => setArchived('models.unarchive', id, false),

    delete: (id) =>
      run('models.delete', () =>
        uow.run(async (repos) => {
          await requireModel(repos, id);
          // D-23: a model with versions is never deleted. Payments, time entries and duplicates block
          // deletion through FK RESTRICT once they exist (stages 6, 8) – CONFLICT_FOREIGN_KEY.
          const versions = await repos.versions.listByModel(id);
          if (versions.length > 0) throw hasDependents('model_has_versions', versions.length);
          const duplicates = await repos.models.countDuplicatesOf(id);
          if (duplicates > 0) throw hasDependents('model_has_duplicates', duplicates);
          const masters = await repos.masterModels.countCreatedFromModel(id);
          if (masters > 0) throw hasDependents('model_is_master_source', masters);
          const payments = await repos.payments.list({ modelId: id });
          if (payments.length > 0) throw hasDependents('model_has_payments', payments.length);
          const entries = await repos.timeEntries.listByModel(id);
          if (entries.length > 0) throw hasDependents('model_has_time_entries', entries.length);
          await repos.models.delete(id);
          logger.info('model deleted', { modelId: id });
          return null;
        }),
      ),
  };
};
