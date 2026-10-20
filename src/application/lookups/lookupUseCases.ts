import { hasErrors } from '../../domain/common/validation';
import { validateLookupName, type LookupItem } from '../../domain/lookups/LookupItem';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { LookupItemWithUsage, LookupRepository } from '../../ports/repositories/LookupRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { LookupUseCases } from '../UseCases';
import { createRunner, hasDependents, notFound, validationFailed } from '../common/useCaseRunner';

// Model types and model categories (D-25). One implementation, parameterized by repository.

export interface LookupDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

const toItem = ({ usageCount: _u, ...item }: LookupItemWithUsage): LookupItem => item;

export const makeLookupUseCases = (
  { uow, clock, ids, logger }: LookupDeps,
  kind: 'modelTypes' | 'modelCategories',
): LookupUseCases => {
  const run = createRunner(logger);
  const repo = (repos: Repositories): LookupRepository => repos[kind];

  const requireItem = async (repos: Repositories, id: string) => {
    const item = await repo(repos).get(id);
    if (item === null) throw notFound(kind, id);
    return item;
  };

  const assertNameFree = async (repos: Repositories, name: string, ownId: string | null) => {
    const existing = await repo(repos).findByName(name);
    if (existing !== null && existing.id !== ownId) throw validationFailed({ name: 'duplicate' });
  };

  return {
    list: (options = {}) =>
      run(`${kind}.list`, () =>
        uow.run(async (repos) => {
          const items = await repo(repos).list();
          return options.includeInactive ? items : items.filter((item) => item.isActive);
        }),
      ),

    create: (rawName) =>
      run(`${kind}.create`, () =>
        uow.run(async (repos) => {
          const { name, errors } = validateLookupName(rawName);
          if (hasErrors(errors)) throw validationFailed(errors);
          await assertNameFree(repos, name, null);
          const items = await repo(repos).list();
          const now = clock.now();
          const item: LookupItem = {
            id: ids.newId(),
            name,
            sortOrder: items.reduce((max, current) => Math.max(max, current.sortOrder), 0) + 1,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          };
          await repo(repos).insert(item);
          logger.info(`${kind} value created`, { id: item.id });
          return item;
        }),
      ),

    rename: (id, rawName) =>
      run(`${kind}.rename`, () =>
        uow.run(async (repos) => {
          const existing = toItem(await requireItem(repos, id));
          const { name, errors } = validateLookupName(rawName);
          if (hasErrors(errors)) throw validationFailed(errors);
          await assertNameFree(repos, name, id);
          const item: LookupItem = { ...existing, name, updatedAt: clock.now() };
          await repo(repos).update(item);
          logger.info(`${kind} value renamed`, { id });
          return item;
        }),
      ),

    move: (id, direction) =>
      run(`${kind}.move`, () =>
        uow.run(async (repos) => {
          await requireItem(repos, id);
          const items = await repo(repos).list();
          const index = items.findIndex((item) => item.id === id);
          const target = direction === 'up' ? index - 1 : index + 1;
          const current = items[index];
          const neighbour = items[target];
          if (current === undefined || neighbour === undefined) return null;
          const now = clock.now();
          // Renumber the whole list 1..n with the two values swapped, so gaps never accumulate.
          const reordered = [...items];
          reordered[index] = neighbour;
          reordered[target] = current;
          for (const [position, item] of reordered.entries()) {
            if (item.sortOrder !== position + 1) {
              await repo(repos).update({ ...toItem(item), sortOrder: position + 1, updatedAt: now });
            }
          }
          return null;
        }),
      ),

    setActive: (id, active) =>
      run(`${kind}.setActive`, () =>
        uow.run(async (repos) => {
          const existing = toItem(await requireItem(repos, id));
          const item: LookupItem = { ...existing, isActive: active, updatedAt: clock.now() };
          await repo(repos).update(item);
          logger.info(`${kind} value ${active ? 'activated' : 'deactivated'}`, { id });
          return item;
        }),
      ),

    delete: (id) =>
      run(`${kind}.delete`, () =>
        uow.run(async (repos) => {
          const item = await requireItem(repos, id);
          if (item.usageCount > 0) throw hasDependents('lookup_in_use', item.usageCount);
          await repo(repos).delete(id);
          logger.info(`${kind} value deleted`, { id });
          return null;
        }),
      ),
  };
};
