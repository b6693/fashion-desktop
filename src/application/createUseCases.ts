import type { UnitOfWork } from '../ports/UnitOfWork';
import type { Clock } from '../ports/services/Clock';
import type { DatabaseDiagnostics } from '../ports/services/DatabaseDiagnostics';
import type { IdGenerator } from '../ports/services/IdGenerator';
import type { Logger } from '../ports/services/Logger';
import type { UseCases } from './UseCases';
import { makeGetSystemInfo, type AppInfo } from './system/getSystemInfo';
import { makeRecordAppLaunch } from './system/recordAppLaunch';
import { makeRunHealthCheck } from './system/runHealthCheck';

export interface UseCaseDeps {
  readonly uow: UnitOfWork;
  readonly diagnostics: DatabaseDiagnostics;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  readonly appInfo: AppInfo;
}

export const createUseCases = (deps: UseCaseDeps): UseCases => ({
  getSystemInfo: makeGetSystemInfo(deps),
  recordAppLaunch: makeRecordAppLaunch(deps),
  runHealthCheck: makeRunHealthCheck(deps),
});
