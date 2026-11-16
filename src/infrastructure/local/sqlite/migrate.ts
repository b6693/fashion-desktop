import { AppErrorException, appError } from '../../../shared/AppError';
import type { Logger } from '../../../ports/services/Logger';
import type { SqlExecutor } from './SqlExecutor';
import type { Migration } from './migrations';
import { mapSqliteError } from './errors';

// Schema version lives in PRAGMA user_version (.claude/rules/database.md).
// Each migration runs in its own transaction; a failure rolls back and stops the app.
// Before migrating an existing database, `beforeMigrate` makes a backup (stage 9, BR-17); a failed backup stops the start.

export interface MigrationOutcome {
  readonly fromVersion: number;
  readonly toVersion: number;
}

export const readSchemaVersion = async (executor: SqlExecutor): Promise<number> => {
  const [row] = await executor.select<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
};

const assertMigrationList = (migrations: readonly Migration[]): void => {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new AppErrorException(
        appError('DB_MIGRATION_FAILED', 'migration list must be numbered 1..n without gaps', { name: migration.name }),
      );
    }
  });
};

export const runMigrations = async (
  executor: SqlExecutor,
  migrations: readonly Migration[],
  logger: Logger,
  beforeMigrate?: (fromVersion: number, toVersion: number) => Promise<void>,
): Promise<MigrationOutcome> => {
  assertMigrationList(migrations);
  const latest = migrations.length;
  const fromVersion = await readSchemaVersion(executor);

  if (fromVersion > latest) {
    throw new AppErrorException(
      appError('DB_SCHEMA_TOO_NEW', 'database schema is newer than this application', {
        databaseVersion: fromVersion,
        supportedVersion: latest,
      }),
    );
  }

  if (beforeMigrate && fromVersion > 0 && fromVersion < latest) await beforeMigrate(fromVersion, latest);

  for (const migration of migrations.slice(fromVersion)) {
    logger.info('migration starting', { version: migration.version, name: migration.name });
    await executor.execute('BEGIN IMMEDIATE');
    try {
      await executor.executeBatch(migration.sql);
      // PRAGMA does not accept bound parameters; the version is an internal integer, not user input.
      await executor.select(`PRAGMA user_version = ${migration.version}`);
      await executor.execute('COMMIT');
    } catch (cause) {
      await executor.execute('ROLLBACK').catch(() => undefined);
      const reason = mapSqliteError(cause);
      logger.error('migration failed', { version: migration.version, code: reason.code });
      throw new AppErrorException(
        appError('DB_MIGRATION_FAILED', reason.message, { version: migration.version, name: migration.name }),
      );
    }
    logger.info('migration completed', { version: migration.version });
  }

  return { fromVersion, toVersion: latest };
};
