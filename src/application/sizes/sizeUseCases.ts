import { hasErrors } from '../../domain/common/validation';
import { moveItem } from '../../domain/sizes/ModelSize';
import { validateSizeInput, type Size, type SizeInput } from '../../domain/sizes/Size';
import type { IsoDateTime } from '../../shared/time';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { SizeWithUsage } from '../../ports/repositories/SizeRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { SizeUseCases } from '../UseCases';
import { createRunner, notFound, validationFailed } from '../common/useCaseRunner';

// The general size table (docs/02-ui-spec.md §11, docs/03-data-model.md §6).

export interface SizeDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

export const toSize = ({ usageCount: _u, ...size }: SizeWithUsage): Size => size;

const requireSize = async (repos: Repositories, id: string): Promise<SizeWithUsage> => {
  const size = await repos.sizes.get(id);
  if (size === null) throw notFound('size', id);
  return size;
};

/** Writes sort_order 1..n in the given order, only where it changed. */
const renumber = async (repos: Repositories, sizes: readonly Size[], now: IsoDateTime) => {
  for (const [position, size] of sizes.entries()) {
    if (size.sortOrder !== position + 1) await repos.sizes.update({ ...size, sortOrder: position + 1, updatedAt: now });
  }
};

export const makeSizeUseCases = ({ uow, clock, ids, logger }: SizeDeps): SizeUseCases => {
  const run = createRunner(logger);

  const validate = async (repos: Repositories, input: SizeInput, ownId: string | null) => {
    const { fields, errors } = validateSizeInput(input);
    if (hasErrors(errors)) throw validationFailed(errors);
    const existing = await repos.sizes.findByLabel(fields.sizeType, fields.label);
    if (existing !== null && existing.id !== ownId) throw validationFailed({ label: 'duplicate' });
    return fields;
  };

  return {
    list: (options = {}) =>
      run('sizes.list', () =>
        uow.run(async (repos) => {
          const sizes = await repos.sizes.list();
          return options.includeInactive ? sizes : sizes.filter((s) => s.isActive);
        }),
      ),

    create: (input) =>
      run('sizes.create', () =>
        uow.run(async (repos) => {
          const fields = await validate(repos, input, null);
          const now = clock.now();
          const size: Size = { id: ids.newId(), ...fields, sortOrder: 0, isActive: true, createdAt: now, updatedAt: now };
          const others = (await repos.sizes.list()).map(toSize);
          const at = input.insertAt ?? others.length;
          const position = Math.min(Math.max(0, Math.trunc(at)), others.length);
          const ordered = [...others.slice(0, position), size, ...others.slice(position)];
          const created: Size = { ...size, sortOrder: position + 1 };
          await repos.sizes.insert(created);
          await renumber(repos, ordered.map((s) => (s.id === size.id ? created : s)), now);
          logger.info('size created', { sizeId: size.id });
          return created;
        }),
      ),

    update: (id, input) =>
      run('sizes.update', () =>
        uow.run(async (repos) => {
          const existing = toSize(await requireSize(repos, id));
          const fields = await validate(repos, input, id);
          const size: Size = { ...existing, ...fields, updatedAt: clock.now() };
          await repos.sizes.update(size);
          logger.info('size updated', { sizeId: id });
          return size;
        }),
      ),

    move: (id, direction) =>
      run('sizes.move', () =>
        uow.run(async (repos) => {
          await requireSize(repos, id);
          const sizes = (await repos.sizes.list()).map(toSize);
          const moved = moveItem(sizes, sizes.findIndex((s) => s.id === id), direction);
          await renumber(repos, moved, clock.now());
          return null;
        }),
      ),

    setActive: (id, active) =>
      run('sizes.setActive', () =>
        uow.run(async (repos) => {
          const existing = toSize(await requireSize(repos, id));
          const size: Size = { ...existing, isActive: active, updatedAt: clock.now() };
          await repos.sizes.update(size);
          logger.info(active ? 'size activated' : 'size deactivated', { sizeId: id });
          return size;
        }),
      ),

    delete: (id) =>
      run('sizes.delete', () =>
        uow.run(async (repos) => {
          const size = await requireSize(repos, id);
          // BR-18: a size in use is deactivated, never deleted.
          if (size.usageCount > 0) {
            await repos.sizes.update({ ...toSize(size), isActive: false, updatedAt: clock.now() });
            logger.info('size in use deactivated instead of deleted', { sizeId: id });
            return 'deactivated' as const;
          }
          await repos.sizes.delete(id);
          logger.info('size deleted', { sizeId: id });
          return 'deleted' as const;
        }),
      ),
  };
};
