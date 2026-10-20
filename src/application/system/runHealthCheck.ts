import { toAppError } from '../../shared/AppError';
import { err, ok, type Result } from '../../shared/Result';
import type { UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { DatabaseDiagnostics } from '../../ports/services/DatabaseDiagnostics';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { HealthCheckItem, HealthCheckReport } from '../UseCases';
import { readLaunchStats } from './launchStats';

// Temporary stage 0 diagnostics. The commit / rollback probes verify D-40 in the real runtime:
// several statements in one UnitOfWork run on the same connection, and a failure undoes all of them.

// Probe keys are unique per run, so concurrent checks (e.g. React StrictMode running effects twice)
// never read or delete each other's rows.
const probeKeys = (runId: string, kind: 'commit' | 'rollback') =>
  [`diagnostics.selfTest.${runId}.${kind}A`, `diagnostics.selfTest.${runId}.${kind}B`] as const;

class RollbackProbe extends Error {}

export interface RunHealthCheckDeps {
  readonly uow: UnitOfWork;
  readonly diagnostics: DatabaseDiagnostics;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

export const makeRunHealthCheck =
  ({ uow, diagnostics, clock, ids, logger }: RunHealthCheckDeps) =>
  async (): Promise<Result<HealthCheckReport>> => {
    try {
      const database = await diagnostics.getInfo();
      const checks: HealthCheckItem[] = [
        { id: 'foreign_keys', passed: database.foreignKeysEnabled, detail: String(database.foreignKeysEnabled) },
        { id: 'journal_mode', passed: database.journalMode.toLowerCase() === 'wal', detail: database.journalMode },
        {
          id: 'schema_version',
          passed: database.schemaVersion === database.latestKnownSchemaVersion,
          detail: `${database.schemaVersion}/${database.latestKnownSchemaVersion}`,
        },
      ];

      const token = ids.newId();
      const now = clock.now();
      const COMMIT_KEYS = probeKeys(token, 'commit');
      const ROLLBACK_KEYS = probeKeys(token, 'rollback');

      await uow.run(async ({ applicationSettings }) => {
        for (const key of COMMIT_KEYS) await applicationSettings.set(key, token, now);
      });
      const committed = await uow.run(async ({ applicationSettings }) => {
        let found = 0;
        for (const key of COMMIT_KEYS) {
          if ((await applicationSettings.get(key))?.value === token) found += 1;
          await applicationSettings.delete(key);
        }
        return found;
      });
      checks.push({
        id: 'transaction_commit',
        passed: committed === COMMIT_KEYS.length,
        detail: `${committed}/${COMMIT_KEYS.length}`,
      });

      try {
        await uow.run(async ({ applicationSettings }) => {
          for (const key of ROLLBACK_KEYS) await applicationSettings.set(key, token, now);
          throw new RollbackProbe('intentional rollback probe');
        });
      } catch (cause) {
        if (!(cause instanceof RollbackProbe)) throw cause;
      }
      const leaked = await uow.run(async ({ applicationSettings }) => {
        let count = 0;
        for (const key of ROLLBACK_KEYS) {
          if ((await applicationSettings.get(key)) !== null) {
            count += 1;
            await applicationSettings.delete(key);
          }
        }
        return count;
      });
      checks.push({ id: 'transaction_rollback', passed: leaked === 0, detail: `${leaked}/${ROLLBACK_KEYS.length}` });

      const launchStats = await uow.run(readLaunchStats);
      const allPassed = checks.every((check) => check.passed);
      const failed = checks.filter((check) => !check.passed).map((check) => check.id).join(',');
      if (allPassed) logger.info('health check passed');
      else logger.warn('health check failed', { failed });

      return ok({ checkedAt: clock.now(), allPassed, checks, database, launchStats });
    } catch (cause) {
      const error = toAppError(cause);
      logger.error('runHealthCheck failed', { code: error.code });
      return err(error);
    }
  };
