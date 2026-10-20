import type { UnitOfWork } from '../../ports/UnitOfWork';
import type { Logger } from '../../ports/services/Logger';
import type { DashboardUseCases } from '../UseCases';
import { createRunner } from '../common/useCaseRunner';

// Stage 1 dashboard: client and open-model counts only. The rest arrives with stages 5 and 8.

export const makeDashboardUseCases = ({ uow, logger }: { uow: UnitOfWork; logger: Logger }): DashboardUseCases => {
  const run = createRunner(logger);
  return {
    getSummary: () =>
      run('dashboard.getSummary', () =>
        uow.run(async (repos) => ({
          activeClientCount: await repos.clients.countActive(),
          openModelCount: await repos.models.countOpen(),
        })),
      ),
  };
};
