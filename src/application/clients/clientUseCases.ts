import { validateClientInput, type Client, type ClientStatus } from '../../domain/clients/Client';
import { hasErrors } from '../../domain/common/validation';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { ClientSummary } from '../../ports/repositories/ClientRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { ClientUseCases } from '../UseCases';
import { createRunner, hasDependents, notFound, validationFailed } from '../common/useCaseRunner';

export interface ClientDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

const requireClient = async (repos: Repositories, id: string): Promise<ClientSummary> => {
  const client = await repos.clients.get(id);
  if (client === null) throw notFound('client', id);
  return client;
};

/** D-28: client names are unique, ignoring case and surrounding spaces. */
const assertNameFree = async (repos: Repositories, name: string, ownId: string | null): Promise<void> => {
  const existing = await repos.clients.findByName(name);
  if (existing !== null && existing.id !== ownId) throw validationFailed({ name: 'duplicate' });
};

const toClient = (summary: ClientSummary): Client => {
  const { seasonCount: _s, modelCount: _m, openModelCount: _o, ...client } = summary;
  return client;
};

export const makeClientUseCases = ({ uow, clock, ids, logger }: ClientDeps): ClientUseCases => {
  const run = createRunner(logger);

  return {
    list: (filter = {}) => run('clients.list', () => uow.run((r) => r.clients.list(filter))),

    get: (id) => run('clients.get', () => uow.run((r) => requireClient(r, id))),

    create: (input) =>
      run('clients.create', () =>
        uow.run(async (repos) => {
          const { fields, errors } = validateClientInput(input);
          if (hasErrors(errors)) throw validationFailed(errors);
          await assertNameFree(repos, fields.name, null);
          const now = clock.now();
          const client: Client = { id: ids.newId(), ...fields, createdAt: now, updatedAt: now };
          await repos.clients.insert(client);
          logger.info('client created', { clientId: client.id });
          return client;
        }),
      ),

    update: (id, input) =>
      run('clients.update', () =>
        uow.run(async (repos) => {
          const existing = toClient(await requireClient(repos, id));
          const { fields, errors } = validateClientInput(input);
          if (hasErrors(errors)) throw validationFailed(errors);
          await assertNameFree(repos, fields.name, existing.id);
          const client: Client = { ...existing, ...fields, updatedAt: clock.now() };
          await repos.clients.update(client);
          logger.info('client updated', { clientId: id });
          return client;
        }),
      ),

    setStatus: (id, status: ClientStatus) =>
      run('clients.setStatus', () =>
        uow.run(async (repos) => {
          const existing = toClient(await requireClient(repos, id));
          const { fields, errors } = validateClientInput({ ...existing, status });
          if (hasErrors(errors)) throw validationFailed(errors);
          const client: Client = { ...existing, status: fields.status, updatedAt: clock.now() };
          await repos.clients.update(client);
          logger.info('client status changed', { clientId: id, status: client.status });
          return client;
        }),
      ),

    delete: (id) =>
      run('clients.delete', () =>
        uow.run(async (repos) => {
          const client = await requireClient(repos, id);
          if (client.seasonCount > 0) throw hasDependents('client_has_seasons', client.seasonCount);
          if (client.modelCount > 0) throw hasDependents('client_has_models', client.modelCount);
          const payments = await repos.payments.list({ clientId: id });
          if (payments.length > 0) throw hasDependents('client_has_payments', payments.length);
          await repos.clients.delete(id);
          logger.info('client deleted', { clientId: id });
          return null;
        }),
      ),
  };
};
