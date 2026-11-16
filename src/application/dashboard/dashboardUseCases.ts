import { isOutstanding, isOverdue, totalsByCurrency } from '../../domain/payments/Payment';
import type { UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { ModelSummary } from '../../ports/repositories/ModelRepository';

const SHORT_LIST = 5;
const shortList = (models: readonly ModelSummary[]) => ({
  count: models.length,
  models: models.slice(0, SHORT_LIST).map((m) => ({ id: m.id, name: m.name, clientName: m.clientName })),
});
import type { Logger } from '../../ports/services/Logger';
import type { DashboardUseCases } from '../UseCases';
import { createRunner } from '../common/useCaseRunner';

// Dashboard (docs/02-ui-spec.md §1): counts, outstanding and overdue charges (D-22), the running timer (D-21)
// and models waiting for a sample or for corrections.

export const makeDashboardUseCases = ({ uow, clock, logger }: { uow: UnitOfWork; clock: Clock; logger: Logger }): DashboardUseCases => {
  const run = createRunner(logger);
  return {
    getSummary: () =>
      run('dashboard.getSummary', () =>
        uow.run(async (repos) => {
          const payments = await repos.payments.list({});
          const today = clock.today();
          return {
            activeClientCount: await repos.clients.countActive(),
            openModelCount: await repos.models.countOpen(),
            outstandingPayments: totalsByCurrency(payments.filter(isOutstanding)),
            overduePayments: totalsByCurrency(payments.filter((p) => isOverdue(p, today))),
            activeTimer: await repos.timeEntries.getActive(),
            awaitingSample: shortList(await repos.models.list({ status: 'awaiting_sample' })),
            awaitingCorrections: shortList(await repos.models.list({ status: 'awaiting_corrections' })),
          };
        }),
      ),
  };
};
