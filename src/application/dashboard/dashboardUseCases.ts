import { isOutstanding, isOverdue, totalsByCurrency } from '../../domain/payments/Payment';
import type { UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { Logger } from '../../ports/services/Logger';
import type { DashboardUseCases } from '../UseCases';
import { createRunner } from '../common/useCaseRunner';

// Dashboard (docs/02-ui-spec.md §1): counts, and from stage 8א the outstanding and overdue charges (D-22).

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
          };
        }),
      ),
  };
};
