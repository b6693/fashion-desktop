import { hasErrors } from '../../domain/common/validation';
import { validateSeasonInput, type Season } from '../../domain/seasons/Season';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { SeasonSummary } from '../../ports/repositories/SeasonRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { SeasonUseCases } from '../UseCases';
import { createRunner, hasDependents, notFound, validationFailed } from '../common/useCaseRunner';

export interface SeasonDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

const requireSeason = async (repos: Repositories, id: string): Promise<SeasonSummary> => {
  const season = await repos.seasons.get(id);
  if (season === null) throw notFound('season', id);
  return season;
};

/** Season names are unique per client (docs/03 §3, AT-01). */
const assertNameFree = async (repos: Repositories, clientId: string, name: string, ownId: string | null) => {
  const existing = await repos.seasons.findByName(clientId, name);
  if (existing !== null && existing.id !== ownId) throw validationFailed({ name: 'duplicate' });
};

const toSeason = (summary: SeasonSummary): Season => {
  const { clientName: _c, modelCount: _m, ...season } = summary;
  return season;
};

export const makeSeasonUseCases = ({ uow, clock, ids, logger }: SeasonDeps): SeasonUseCases => {
  const run = createRunner(logger);

  return {
    listByClient: (clientId) =>
      run('seasons.listByClient', () =>
        uow.run(async (repos) => {
          if ((await repos.clients.get(clientId)) === null) throw notFound('client', clientId);
          return repos.seasons.listByClient(clientId);
        }),
      ),

    get: (id) => run('seasons.get', () => uow.run((r) => requireSeason(r, id))),

    create: (clientId, input) =>
      run('seasons.create', () =>
        uow.run(async (repos) => {
          const client = await repos.clients.get(clientId);
          if (client === null) throw notFound('client', clientId);
          const { fields, errors } = validateSeasonInput(input);
          if (hasErrors(errors)) throw validationFailed(errors);
          await assertNameFree(repos, client.id, fields.name, null);
          const now = clock.now();
          const season: Season = { id: ids.newId(), clientId: client.id, ...fields, createdAt: now, updatedAt: now };
          await repos.seasons.insert(season);
          logger.info('season created', { seasonId: season.id, clientId: client.id });
          return season;
        }),
      ),

    update: (id, input) =>
      run('seasons.update', () =>
        uow.run(async (repos) => {
          const existing = toSeason(await requireSeason(repos, id));
          const { fields, errors } = validateSeasonInput(input);
          if (hasErrors(errors)) throw validationFailed(errors);
          await assertNameFree(repos, existing.clientId, fields.name, existing.id);
          const season: Season = { ...existing, ...fields, updatedAt: clock.now() };
          await repos.seasons.update(season);
          logger.info('season updated', { seasonId: id });
          return season;
        }),
      ),

    delete: (id) =>
      run('seasons.delete', () =>
        uow.run(async (repos) => {
          const season = await requireSeason(repos, id);
          if (season.modelCount > 0) throw hasDependents('season_has_models', season.modelCount);
          const payments = await repos.payments.list({ seasonId: id });
          if (payments.length > 0) throw hasDependents('season_has_payments', payments.length);
          const productFiles = await repos.productFiles.list({ seasonId: id, includeArchived: true });
          if (productFiles.length > 0) throw hasDependents('season_has_product_files', productFiles.length);
          await repos.seasons.delete(id);
          logger.info('season deleted', { seasonId: id });
          return null;
        }),
      ),
  };
};
