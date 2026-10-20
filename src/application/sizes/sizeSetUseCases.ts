import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { validateSizeSetInput, type SizeSet, type SizeSetFields, type SizeSetItem } from '../../domain/sizes/SizeSet';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { SizeSetDetail } from '../../ports/repositories/SizeRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { SizeSetUseCases } from '../UseCases';
import { createRunner, notFound, validationFailed } from '../common/useCaseRunner';

// Size sets – templates for new models [BP §14–15]; changing a set never changes existing models.

export interface SizeSetDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

const toSet = ({ items: _i, defaultBaseSizeLabel: _l, usageCount: _u, ...set }: SizeSetDetail): SizeSet => set;

const requireSet = async (repos: Repositories, id: string): Promise<SizeSetDetail> => {
  const set = await repos.sizeSets.get(id);
  if (set === null) throw notFound('sizeSet', id);
  return set;
};

/**
 * Validates the input and its references. A size that is already in the set may stay even when it
 * was deactivated meanwhile; a newly added size must be active.
 */
const validate = async (repos: Repositories, input: Parameters<SizeSetUseCases['create']>[0], current: SizeSetDetail | null) => {
  const { fields, errors } = validateSizeSetInput(input);
  const referenceErrors: FieldErrors = {};
  if (!errors['sizeIds']) {
    for (const sizeId of fields.sizeIds) {
      const size = await repos.sizes.get(sizeId);
      if (size === null) referenceErrors['sizeIds'] = 'not_found';
      else if (!size.isActive && !current?.items.some((item) => item.sizeId === sizeId)) referenceErrors['sizeIds'] = 'inactive';
    }
  }
  if (!errors['name']) {
    const sameNameSet = await repos.sizeSets.findByName(fields.name);
    if (sameNameSet !== null && sameNameSet.id !== current?.id) referenceErrors['name'] = 'duplicate';
  }
  const all = { ...errors, ...referenceErrors };
  if (hasErrors(all)) throw validationFailed(all);
  return fields;
};

export const makeSizeSetUseCases = ({ uow, clock, ids, logger }: SizeSetDeps): SizeSetUseCases => {
  const run = createRunner(logger);

  const saveItems = async (repos: Repositories, setId: Uuid, fields: SizeSetFields) => {
    const now = clock.now();
    const items: SizeSetItem[] = fields.sizeIds.map((sizeId, index) => ({
      id: ids.newId(),
      sizeSetId: setId,
      sizeId: sizeId as Uuid,
      sortOrder: index + 1,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }));
    await repos.sizeSets.replaceItems(setId, items);
  };

  return {
    list: (options = {}) =>
      run('sizeSets.list', () =>
        uow.run(async (repos) => {
          const sets = await repos.sizeSets.list();
          return options.includeInactive ? sets : sets.filter((s) => s.isActive);
        }),
      ),

    get: (id) => run('sizeSets.get', () => uow.run((repos) => requireSet(repos, id))),

    create: (input) =>
      run('sizeSets.create', () =>
        uow.run(async (repos) => {
          const fields = await validate(repos, input, null);
          const now = clock.now();
          const set: SizeSet = {
            id: ids.newId(),
            name: fields.name,
            notes: fields.notes,
            defaultBaseSizeId: fields.defaultBaseSizeId as Uuid | null,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          };
          await repos.sizeSets.insert(set);
          await saveItems(repos, set.id, fields);
          logger.info('size set created', { sizeSetId: set.id, sizes: fields.sizeIds.length });
          return set;
        }),
      ),

    update: (id, input) =>
      run('sizeSets.update', () =>
        uow.run(async (repos) => {
          const current = await requireSet(repos, id);
          const fields = await validate(repos, input, current);
          const set: SizeSet = {
            ...toSet(current),
            name: fields.name,
            notes: fields.notes,
            defaultBaseSizeId: fields.defaultBaseSizeId as Uuid | null,
            updatedAt: clock.now(),
          };
          await repos.sizeSets.update(set);
          await saveItems(repos, set.id, fields);
          logger.info('size set updated', { sizeSetId: id, sizes: fields.sizeIds.length });
          return set;
        }),
      ),

    setActive: (id, active) =>
      run('sizeSets.setActive', () =>
        uow.run(async (repos) => {
          const set: SizeSet = { ...toSet(await requireSet(repos, id)), isActive: active, updatedAt: clock.now() };
          await repos.sizeSets.update(set);
          logger.info(active ? 'size set activated' : 'size set deactivated', { sizeSetId: id });
          return set;
        }),
      ),

    delete: (id) =>
      run('sizeSets.delete', () =>
        uow.run(async (repos) => {
          const set = await requireSet(repos, id);
          // BR-18: a set that models were created from is deactivated, never deleted.
          if (set.usageCount > 0) {
            await repos.sizeSets.update({ ...toSet(set), isActive: false, updatedAt: clock.now() });
            logger.info('size set in use deactivated instead of deleted', { sizeSetId: id });
            return 'deactivated' as const;
          }
          await repos.sizeSets.delete(id);
          logger.info('size set deleted', { sizeSetId: id });
          return 'deleted' as const;
        }),
      ),
  };
};
