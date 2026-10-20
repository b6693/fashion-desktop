import type { JsonValue } from '../../shared/json';
import { isIsoDateTime } from '../../shared/time';
import type { Repositories } from '../../ports/UnitOfWork';
import type { LaunchStats } from '../UseCases';

export const LAUNCH_STATS_KEY = 'diagnostics.launchStats';

const parseLaunchStats = (value: JsonValue | undefined): LaunchStats | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { launchCount, firstLaunchAt, lastLaunchAt } = value as Record<string, JsonValue>;
  if (typeof launchCount !== 'number' || !Number.isInteger(launchCount) || launchCount < 1) return null;
  if (typeof firstLaunchAt !== 'string' || !isIsoDateTime(firstLaunchAt)) return null;
  if (typeof lastLaunchAt !== 'string' || !isIsoDateTime(lastLaunchAt)) return null;
  return { launchCount, firstLaunchAt, lastLaunchAt };
};

export const readLaunchStats = async (repos: Repositories): Promise<LaunchStats | null> =>
  parseLaunchStats((await repos.applicationSettings.get(LAUNCH_STATS_KEY))?.value);

export const toJson = (stats: LaunchStats): JsonValue => ({ ...stats });
