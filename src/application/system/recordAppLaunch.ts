import { toAppError } from '../../shared/AppError';
import { err, ok, type Result } from '../../shared/Result';
import type { UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { Logger } from '../../ports/services/Logger';
import type { LaunchStats } from '../UseCases';
import { LAUNCH_STATS_KEY, readLaunchStats, toJson } from './launchStats';

export interface RecordAppLaunchDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly logger: Logger;
}

export const makeRecordAppLaunch =
  ({ uow, clock, logger }: RecordAppLaunchDeps) =>
  async (): Promise<Result<LaunchStats>> => {
    try {
      const stats = await uow.run(async (repos) => {
        const now = clock.now();
        const current = await readLaunchStats(repos);
        const next: LaunchStats = current
          ? { launchCount: current.launchCount + 1, firstLaunchAt: current.firstLaunchAt, lastLaunchAt: now }
          : { launchCount: 1, firstLaunchAt: now, lastLaunchAt: now };
        await repos.applicationSettings.set(LAUNCH_STATS_KEY, toJson(next), now);
        return next;
      });
      logger.info('app launch recorded', { launchCount: stats.launchCount });
      return ok(stats);
    } catch (cause) {
      const error = toAppError(cause);
      logger.error('recordAppLaunch failed', { code: error.code });
      return err(error);
    }
  };
