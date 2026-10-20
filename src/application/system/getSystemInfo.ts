import { toAppError } from '../../shared/AppError';
import { err, ok, type Result } from '../../shared/Result';
import type { DatabaseDiagnostics } from '../../ports/services/DatabaseDiagnostics';
import type { Logger } from '../../ports/services/Logger';
import type { SystemInfo } from '../UseCases';

export interface AppInfo {
  readonly name: string;
  readonly version: string;
}

export interface GetSystemInfoDeps {
  readonly diagnostics: DatabaseDiagnostics;
  readonly appInfo: AppInfo;
  readonly logger: Logger;
}

export const makeGetSystemInfo =
  ({ diagnostics, appInfo, logger }: GetSystemInfoDeps) =>
  async (): Promise<Result<SystemInfo>> => {
    try {
      const database = await diagnostics.getInfo();
      return ok({ appName: appInfo.name, appVersion: appInfo.version, database });
    } catch (cause) {
      const error = toAppError(cause);
      logger.error('getSystemInfo failed', { code: error.code });
      return err(error);
    }
  };
