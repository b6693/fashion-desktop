import { hasErrors } from '../../domain/common/validation';
import { MEASUREMENT_UNIT, validateDictionaryEntryInput, type DictionaryEntry, type DictionaryEntryInput } from '../../domain/parameters/ParameterDictionary';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { DictionaryEntryWithUsage } from '../../ports/repositories/ParameterRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { ParameterDictionaryUseCases } from '../UseCases';
import { createRunner, notFound, validationFailed } from '../common/useCaseRunner';

// Parameter library in Settings [SYS §14, BP §10]. Using it is optional; it never blocks free names.

export interface DictionaryDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

const toEntry = ({ usageCount: _u, ...entry }: DictionaryEntryWithUsage): DictionaryEntry => entry;

const requireEntry = async (repos: Repositories, id: string): Promise<DictionaryEntryWithUsage> => {
  const entry = await repos.parameterDictionary.get(id);
  if (entry === null) throw notFound('parameterDictionary', id);
  return entry;
};

const validate = async (repos: Repositories, input: DictionaryEntryInput, ownId: string | null) => {
  const { fields, errors } = validateDictionaryEntryInput(input);
  if (hasErrors(errors)) throw validationFailed(errors);
  const sameName = await repos.parameterDictionary.findByName(fields.name);
  if (sameName !== null && sameName.id !== ownId) throw validationFailed({ name: 'duplicate' });
  return fields;
};

export const makeDictionaryUseCases = ({ uow, clock, ids, logger }: DictionaryDeps): ParameterDictionaryUseCases => {
  const run = createRunner(logger);
  return {
    list: (options = {}) =>
      run('parameterDictionary.list', () =>
        uow.run(async (repos) => {
          const entries = await repos.parameterDictionary.list();
          return options.includeInactive ? entries : entries.filter((e) => e.isActive);
        }),
      ),

    create: (input) =>
      run('parameterDictionary.create', () =>
        uow.run(async (repos) => {
          const fields = await validate(repos, input, null);
          const now = clock.now();
          const entry: DictionaryEntry = { id: ids.newId(), ...fields, unit: MEASUREMENT_UNIT, isActive: true, createdAt: now, updatedAt: now };
          await repos.parameterDictionary.insert(entry);
          logger.info('dictionary entry created', { entryId: entry.id });
          return entry;
        }),
      ),

    update: (id, input) =>
      run('parameterDictionary.update', () =>
        uow.run(async (repos) => {
          const existing = toEntry(await requireEntry(repos, id));
          const fields = await validate(repos, input, id);
          // Renaming does not rename existing parameters – the name was copied (docs/03-data-model.md §10).
          const entry: DictionaryEntry = { ...existing, ...fields, updatedAt: clock.now() };
          await repos.parameterDictionary.update(entry);
          logger.info('dictionary entry updated', { entryId: id });
          return entry;
        }),
      ),

    setActive: (id, active) =>
      run('parameterDictionary.setActive', () =>
        uow.run(async (repos) => {
          const entry: DictionaryEntry = { ...toEntry(await requireEntry(repos, id)), isActive: active, updatedAt: clock.now() };
          await repos.parameterDictionary.update(entry);
          logger.info(active ? 'dictionary entry activated' : 'dictionary entry deactivated', { entryId: id });
          return entry;
        }),
      ),

    delete: (id) =>
      run('parameterDictionary.delete', () =>
        uow.run(async (repos) => {
          const entry = await requireEntry(repos, id);
          if (entry.usageCount > 0) {
            await repos.parameterDictionary.update({ ...toEntry(entry), isActive: false, updatedAt: clock.now() });
            logger.info('dictionary entry in use deactivated instead of deleted', { entryId: id });
            return 'deactivated' as const;
          }
          await repos.parameterDictionary.delete(id);
          logger.info('dictionary entry deleted', { entryId: id });
          return 'deleted' as const;
        }),
      ),
  };
};
