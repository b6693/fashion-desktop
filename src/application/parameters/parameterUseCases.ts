import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { checkIntegrity } from '../../domain/grading/integrity';
import { sameName } from '../../domain/lookups/LookupItem';
import {
  sameLetter,
  validateBaseValue,
  validateParameterInput,
  type ModelParameter,
  type ParameterFields,
  type ParameterInput,
} from '../../domain/parameters/ModelParameter';
import { moveItem } from '../../domain/sizes/ModelSize';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { ParameterUseCases, ParameterWriteOptions } from '../UseCases';
import { createRunner, notFound, validationFailed } from '../common/useCaseRunner';
import { loadGradingContext, rulesOf } from './gradingContext';

// Parameters of a model (BR-19, docs/02-ui-spec.md §8.4–8.5) and the integrity check (BR-08d).

export interface ParameterDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

const requireParameter = async (repos: Repositories, id: string): Promise<ModelParameter> => {
  const parameter = await repos.parameters.get(id);
  if (parameter === null || parameter.removedAt !== null) throw notFound('parameter', id);
  return parameter;
};

const requireModel = async (repos: Repositories, modelId: string) => {
  const model = await repos.models.get(modelId);
  if (model === null) throw notFound('model', modelId);
  return model;
};

/**
 * Validates the input and its references. A library entry stays linked only while the name is the
 * entry's name (the name is copied – BR-19); an inactive entry can be kept but not newly chosen.
 */
const prepare = async (
  repos: Repositories,
  modelId: string,
  input: ParameterInput,
  options: ParameterWriteOptions,
  current: ModelParameter | null,
): Promise<ParameterFields> => {
  const { fields, errors } = validateParameterInput(input);
  let dictionaryId = fields.dictionaryId;
  if (dictionaryId !== null) {
    const entry = await repos.parameterDictionary.get(dictionaryId);
    if (entry === null) errors['dictionaryId'] = 'not_found';
    else if (!entry.isActive && entry.id !== current?.dictionaryId) errors['dictionaryId'] = 'inactive';
    else if (!sameName(entry.name, fields.name)) dictionaryId = null;
  }
  if (hasErrors(errors)) throw validationFailed(errors);

  // [BP §38.10]: a duplicate letter needs explicit confirmation.
  if (!options.confirmDuplicateLetter) {
    const others = await repos.parameters.listByModel(modelId);
    const duplicate = others.find((p) => p.id !== current?.id && sameLetter(p.letter, fields.letter));
    if (duplicate) {
      throw new AppErrorException(
        appError('VALIDATION_FAILED', 'duplicate_letter', { reason: 'duplicate_letter', letter: duplicate.letter, parameterName: duplicate.name }),
      );
    }
  }
  return { ...fields, dictionaryId };
};

const renumber = async (repos: Repositories, parameters: readonly ModelParameter[], now: IsoDateTime) => {
  for (const [position, parameter] of parameters.entries()) {
    if (parameter.sortOrder !== position + 1) await repos.parameters.update({ ...parameter, sortOrder: position + 1, updatedAt: now });
  }
};

export const makeParameterUseCases = ({ uow, clock, ids, logger }: ParameterDeps): ParameterUseCases => {
  const run = createRunner(logger);

  return {
    list: (modelId) =>
      run('parameters.list', () =>
        uow.run(async (repos) => {
          await requireModel(repos, modelId);
          return repos.parameters.listByModel(modelId);
        }),
      ),

    create: (modelId, input, options = {}) =>
      run('parameters.create', () =>
        uow.run(async (repos) => {
          await requireModel(repos, modelId);
          const fields = await prepare(repos, modelId, input, options, null);
          const existing = await repos.parameters.listByModel(modelId);
          const now = clock.now();
          const parameter: ModelParameter = {
            id: ids.newId(),
            modelId: modelId as Uuid,
            letter: fields.letter,
            name: fields.name,
            dictionaryId: fields.dictionaryId as Uuid | null,
            sortOrder: existing.length + 1,
            source: 'manual',
            sourceMasterParameterId: null,
            sourceModelParameterId: null,
            baseValue: null,
            gradingMethod: null,
            fixedIncrement: null,
            notes: fields.notes,
            removedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          await repos.parameters.insert(parameter);
          logger.info('parameter created', { modelId, parameterId: parameter.id });
          return parameter;
        }),
      ),

    update: (id, input, options = {}) =>
      run('parameters.update', () =>
        uow.run(async (repos) => {
          const current = await requireParameter(repos, id);
          const fields = await prepare(repos, current.modelId, input, options, current);
          const parameter: ModelParameter = {
            ...current,
            letter: fields.letter,
            name: fields.name,
            dictionaryId: fields.dictionaryId as Uuid | null,
            notes: fields.notes,
            updatedAt: clock.now(),
          };
          await repos.parameters.update(parameter);
          logger.info('parameter updated', { parameterId: id });
          return parameter;
        }),
      ),

    move: (id, direction) =>
      run('parameters.move', () =>
        uow.run(async (repos) => {
          const parameter = await requireParameter(repos, id);
          const all = await repos.parameters.listByModel(parameter.modelId);
          await renumber(repos, moveItem(all, all.findIndex((p) => p.id === id), direction), clock.now());
          return null;
        }),
      ),

    delete: (id) =>
      run('parameters.delete', () =>
        uow.run(async (repos) => {
          const parameter = await requireParameter(repos, id);
          const now = clock.now();
          // BR-19: a parameter copied into a version is removed softly – the version keeps pointing at it.
          const used = await repos.versions.isParameterUsed(id);
          if (used) await repos.parameters.update({ ...parameter, removedAt: now, updatedAt: now });
          else await repos.parameters.delete(id);
          await renumber(repos, await repos.parameters.listByModel(parameter.modelId), now);
          logger.info(used ? 'parameter removed softly' : 'parameter deleted', { modelId: parameter.modelId, parameterId: id });
          return used ? ('deactivated' as const) : ('deleted' as const);
        }),
      ),

    saveBaseValues: (modelId, values) =>
      run('parameters.saveBaseValues', () =>
        uow.run(async (repos) => {
          await requireModel(repos, modelId);
          const parameters = await repos.parameters.listByModel(modelId);
          const errors: FieldErrors = {};
          for (const { parameterId, baseValue } of values) {
            const problem = validateBaseValue(baseValue);
            if (!parameters.some((p) => p.id === parameterId)) errors[`baseValues.${parameterId}`] = 'not_found';
            else if (problem !== null) errors[`baseValues.${parameterId}`] = problem;
          }
          if (hasErrors(errors)) throw validationFailed(errors);
          const now = clock.now();
          for (const parameter of parameters) {
            const change = values.find((v) => v.parameterId === parameter.id);
            if (change && change.baseValue !== parameter.baseValue) {
              await repos.parameters.update({ ...parameter, baseValue: change.baseValue, updatedAt: now });
            }
          }
          logger.info('base values saved', { modelId, count: values.length });
          return repos.parameters.listByModel(modelId);
        }),
      ),

    checkIntegrity: (modelId) =>
      run('parameters.checkIntegrity', () =>
        uow.run(async (repos) => {
          const context = await loadGradingContext(repos, modelId);
          return checkIntegrity({
            activeSizes: context.activeSizes,
            baseSizeId: context.model.baseSizeId,
            parameters: context.parameters.map((p) => ({ ...p, ...rulesOf(context, p.id) })),
            sizes: context.sizes,
          });
        }),
      ),
  };
};
