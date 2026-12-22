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
import type { RemovalOutcome } from '../../domain/sizes/Size';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { BaseTableInput, BaseTableResult, ParameterUseCases, ParameterWriteOptions } from '../UseCases';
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
 * A library entry stays linked only while the name is the entry's name (the name is copied – BR-19); an
 * inactive entry can be kept but not newly chosen. Problems go to `errors[field]`.
 */
const linkDictionary = async (
  repos: Repositories,
  fields: ParameterFields,
  currentDictionaryId: string | null,
  errors: FieldErrors,
  field: string,
): Promise<string | null> => {
  if (fields.dictionaryId === null) return null;
  const entry = await repos.parameterDictionary.get(fields.dictionaryId);
  if (entry === null) errors[field] = 'not_found';
  else if (!entry.isActive && entry.id !== currentDictionaryId) errors[field] = 'inactive';
  else if (sameName(entry.name, fields.name)) return entry.id;
  return null;
};

const duplicateLetter = (other: { letter: string; name: string }) =>
  new AppErrorException(appError('VALIDATION_FAILED', 'duplicate_letter', { reason: 'duplicate_letter', letter: other.letter, parameterName: other.name }));

/** BR-19: a parameter copied into a version is removed softly – the version keeps pointing at it. */
const removeParameter = async (repos: Repositories, parameter: ModelParameter, now: IsoDateTime): Promise<RemovalOutcome> => {
  const used = await repos.versions.isParameterUsed(parameter.id);
  if (used) await repos.parameters.update({ ...parameter, removedAt: now, updatedAt: now });
  else await repos.parameters.delete(parameter.id);
  return used ? 'deactivated' : 'deleted';
};

const newParameter = (id: Uuid, modelId: string, fields: ParameterFields, sortOrder: number, baseValue: number | null, now: IsoDateTime): ModelParameter => ({
  id,
  modelId: modelId as Uuid,
  letter: fields.letter,
  name: fields.name,
  dictionaryId: fields.dictionaryId as Uuid | null,
  sortOrder,
  source: 'manual',
  sourceMasterParameterId: null,
  sourceModelParameterId: null,
  baseValue,
  gradingMethod: null,
  fixedIncrement: null,
  notes: fields.notes,
  removedAt: null,
  createdAt: now,
  updatedAt: now,
});

/** Validates the input and its references (see linkDictionary). */
const prepare = async (
  repos: Repositories,
  modelId: string,
  input: ParameterInput,
  options: ParameterWriteOptions,
  current: ModelParameter | null,
): Promise<ParameterFields> => {
  const { fields, errors } = validateParameterInput(input);
  const dictionaryId = await linkDictionary(repos, fields, current?.dictionaryId ?? null, errors, 'dictionaryId');
  if (hasErrors(errors)) throw validationFailed(errors);

  // [BP §38.10]: a duplicate letter needs explicit confirmation.
  if (!options.confirmDuplicateLetter) {
    const others = await repos.parameters.listByModel(modelId);
    const duplicate = others.find((p) => p.id !== current?.id && sameLetter(p.letter, fields.letter));
    if (duplicate) throw duplicateLetter(duplicate);
  }
  return { ...fields, dictionaryId };
};

const renumber = async (repos: Repositories, parameters: readonly ModelParameter[], now: IsoDateTime) => {
  for (const [position, parameter] of parameters.entries()) {
    if (parameter.sortOrder !== position + 1) await repos.parameters.update({ ...parameter, sortOrder: position + 1, updatedAt: now });
  }
};

/** One line of the base size table after validation; `letterChanged` = new or edited letter. */
interface TableLine {
  readonly key: string;
  readonly letter: string;
  readonly name: string;
  readonly letterChanged: boolean;
}

/** [BP §38.10] in the base size table: only a new or edited letter asks – twins confirmed earlier do not ask again. */
const findDuplicate = (lines: readonly TableLine[]): TableLine | null => {
  for (const line of lines) {
    if (!line.letterChanged) continue;
    const other = lines.find((o) => o.key !== line.key && sameLetter(o.letter, line.letter));
    if (other) return other;
  }
  return null;
};

const saveBaseTable = async (
  repos: Repositories,
  modelId: string,
  input: BaseTableInput,
  options: ParameterWriteOptions,
  now: IsoDateTime,
  newId: () => Uuid,
): Promise<BaseTableResult> => {
  await requireModel(repos, modelId);
  const current = await repos.parameters.listByModel(modelId);
  const byId = new Map<string, ModelParameter>(current.map((p) => [p.id, p]));
  const removed = new Set(input.removed);
  const errors: FieldErrors = {};
  for (const id of removed) if (!byId.has(id)) errors[`removed.${id}`] = 'not_found';

  const edits = new Map<string, { letter: string; baseValue: number | null }>();
  for (const row of input.rows) {
    const parameter = byId.get(row.parameterId);
    if (parameter === undefined) {
      errors[`baseValues.${row.parameterId}`] = 'not_found';
      continue;
    }
    if (removed.has(parameter.id)) continue;
    const { fields, errors: found } = validateParameterInput({ letter: row.letter, name: parameter.name });
    if (found['letter']) errors[`letters.${parameter.id}`] = found['letter'];
    const problem = validateBaseValue(row.baseValue);
    if (problem !== null) errors[`baseValues.${parameter.id}`] = problem;
    edits.set(parameter.id, { letter: fields.letter, baseValue: row.baseValue });
  }

  const added: { fields: ParameterFields; baseValue: number | null }[] = [];
  for (const [index, row] of input.added.entries()) {
    const { fields, errors: found } = validateParameterInput({ letter: row.letter, name: row.name, dictionaryId: row.dictionaryId ?? null });
    for (const [field, code] of Object.entries(found)) errors[`added.${index}.${field}`] = code;
    const dictionaryId = await linkDictionary(repos, fields, null, errors, `added.${index}.dictionaryId`);
    const problem = validateBaseValue(row.baseValue);
    if (problem !== null) errors[`added.${index}.baseValue`] = problem;
    added.push({ fields: { ...fields, dictionaryId }, baseValue: row.baseValue });
  }
  if (hasErrors(errors)) throw validationFailed(errors);

  if (!options.confirmDuplicateLetter) {
    const lines: TableLine[] = [
      ...current
        .filter((p) => !removed.has(p.id))
        .map((p) => {
          const letter = edits.get(p.id)?.letter ?? p.letter;
          return { key: p.id, letter, name: p.name, letterChanged: letter !== p.letter };
        }),
      ...added.map((a, index) => ({ key: `added.${index}`, letter: a.fields.letter, name: a.fields.name, letterChanged: true })),
    ];
    const duplicate = findDuplicate(lines);
    if (duplicate) throw duplicateLetter(duplicate);
  }

  let deactivated = 0;
  for (const id of removed) {
    const parameter = byId.get(id);
    if (parameter && (await removeParameter(repos, parameter, now)) === 'deactivated') deactivated += 1;
  }
  for (const parameter of current) {
    const edit = edits.get(parameter.id);
    if (edit && (edit.letter !== parameter.letter || edit.baseValue !== parameter.baseValue)) {
      await repos.parameters.update({ ...parameter, letter: edit.letter, baseValue: edit.baseValue, updatedAt: now });
    }
  }
  const kept = await repos.parameters.listByModel(modelId);
  for (const [index, row] of added.entries()) {
    await repos.parameters.insert(newParameter(newId(), modelId, row.fields, kept.length + index + 1, row.baseValue, now));
  }
  await renumber(repos, await repos.parameters.listByModel(modelId), now);
  return { parameters: await repos.parameters.listByModel(modelId), deactivated };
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
          const parameter = newParameter(ids.newId(), modelId, fields, existing.length + 1, null, clock.now());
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
          const outcome = await removeParameter(repos, parameter, now);
          await renumber(repos, await repos.parameters.listByModel(parameter.modelId), now);
          logger.info(outcome === 'deactivated' ? 'parameter removed softly' : 'parameter deleted', { modelId: parameter.modelId, parameterId: id });
          return outcome;
        }),
      ),

    saveBaseTable: (modelId, input, options = {}) =>
      run('parameters.saveBaseTable', () =>
        uow.run(async (repos) => {
          const result = await saveBaseTable(repos, modelId, input, options, clock.now(), () => ids.newId());
          logger.info('base table saved', { modelId, rows: input.rows.length, added: input.added.length, removed: input.removed.length });
          return result;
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
