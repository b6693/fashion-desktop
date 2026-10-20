import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { validateModelInput, type Model, type ModelFields } from '../../domain/models/Model';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { ModelUseCases } from '../UseCases';
import { createRunner, notFound, validationFailed } from '../common/useCaseRunner';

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

const toModel = (summary: ModelSummary): Model => {
  const { clientName: _c, seasonName: _s, modelTypeName: _t, categoryName: _g, ...model } = summary;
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

    create: (input) =>
      run('models.create', () =>
        uow.run(async (repos) => {
          const client = await repos.clients.get(input.clientId);
          const { fields, errors } = validateModelInput(input);
          if (client === null) errors['clientId'] = 'not_found';
          if (hasErrors(errors) || client === null) throw validationFailed(errors);

          const referenceErrors = await checkReferences(repos, client.id, fields, null);
          if (hasErrors(referenceErrors)) throw validationFailed(referenceErrors);

          const now = clock.now();
          const model: Model = {
            id: ids.newId(),
            clientId: client.id,
            ...fields,
            seasonId: fields.seasonId as Uuid,
            modelTypeId: fields.modelTypeId as Uuid,
            categoryId: fields.categoryId as Uuid | null,
            sourceType: 'scratch',
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          await repos.models.insert(model);
          logger.info('model created', { modelId: model.id, clientId: client.id, seasonId: model.seasonId });
          return model;
        }),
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
          // Versions, payments, time entries and duplicates block deletion through FK RESTRICT
          // once they exist (stages 5, 6, 8); the database error maps to CONFLICT_FOREIGN_KEY.
          await repos.models.delete(id);
          logger.info('model deleted', { modelId: id });
          return null;
        }),
      ),
  };
};
