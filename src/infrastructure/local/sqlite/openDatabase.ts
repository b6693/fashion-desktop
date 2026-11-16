import type { Logger } from '../../../ports/services/Logger';
import type { Repositories } from '../../../ports/UnitOfWork';
import { SerialQueue } from './SerialQueue';
import type { SqlExecutor } from './SqlExecutor';
import { SqliteApplicationSettingsRepository } from './SqliteApplicationSettingsRepository';
import { SqliteDatabaseDiagnostics } from './SqliteDatabaseDiagnostics';
import { SqliteUnitOfWork } from './SqliteUnitOfWork';
import { SqliteClientRepository } from './repositories/SqliteClientRepository';
import { SqliteLookupRepository } from './repositories/SqliteLookupRepository';
import { SqliteModelRepository } from './repositories/SqliteModelRepository';
import {
  SqliteGradingRuleRepository,
  SqliteParameterDictionaryRepository,
  SqliteParameterRepository,
} from './repositories/SqliteParameterRepository';
import { SqliteSeasonRepository } from './repositories/SqliteSeasonRepository';
import { SqliteVersionRepository } from './repositories/SqliteVersionRepository';
import { SqliteMasterModelRepository } from './repositories/SqliteMasterModelRepository';
import { SqliteFileReferenceRepository } from './repositories/SqliteFileReferenceRepository';
import { SqlitePaymentRepository } from './repositories/SqlitePaymentRepository';
import { SqliteTimeEntryRepository } from './repositories/SqliteTimeEntryRepository';
import { SqliteProductFileRepository } from './repositories/SqliteProductFileRepository';
import { SqliteBackupHistoryRepository } from './repositories/SqliteBackupHistoryRepository';
import { SqliteWorkingTableRepository } from './repositories/SqliteWorkingTableRepository';
import { SqliteModelSizeRepository, SqliteSizeRepository, SqliteSizeSetRepository } from './repositories/SqliteSizeRepository';
import { configureConnection } from './connection';
import { withErrorMapping } from './errors';
import { runMigrations, type MigrationOutcome } from './migrate';
import { MIGRATIONS, type Migration } from './migrations';

// Shared startup sequence for production (Tauri bridge) and node tests (node:sqlite):
// error mapping → PRAGMAs → migrations → UnitOfWork + diagnostics.

export const createRepositories = (executor: SqlExecutor): Repositories => ({
  applicationSettings: new SqliteApplicationSettingsRepository(executor),
  clients: new SqliteClientRepository(executor),
  seasons: new SqliteSeasonRepository(executor),
  models: new SqliteModelRepository(executor),
  modelTypes: new SqliteLookupRepository(executor, 'modelTypes'),
  modelCategories: new SqliteLookupRepository(executor, 'modelCategories'),
  sizes: new SqliteSizeRepository(executor),
  sizeSets: new SqliteSizeSetRepository(executor),
  modelSizes: new SqliteModelSizeRepository(executor),
  parameterDictionary: new SqliteParameterDictionaryRepository(executor),
  parameters: new SqliteParameterRepository(executor),
  gradingRules: new SqliteGradingRuleRepository(executor),
  workingTable: new SqliteWorkingTableRepository(executor),
  versions: new SqliteVersionRepository(executor),
  masterModels: new SqliteMasterModelRepository(executor),
  files: new SqliteFileReferenceRepository(executor),
  payments: new SqlitePaymentRepository(executor),
  timeEntries: new SqliteTimeEntryRepository(executor),
  productFiles: new SqliteProductFileRepository(executor),
  backupHistory: new SqliteBackupHistoryRepository(executor),
});

export interface OpenedDatabase {
  readonly uow: SqliteUnitOfWork;
  readonly diagnostics: SqliteDatabaseDiagnostics;
  readonly migration: MigrationOutcome;
}

export const openDatabase = async (
  rawExecutor: SqlExecutor,
  options: {
    readonly databaseLocation: string;
    readonly logger: Logger;
    readonly migrations?: readonly Migration[];
    /** Stage 9: a backup of an existing database before it is migrated. */
    readonly beforeMigrate?: (fromVersion: number, toVersion: number) => Promise<void>;
  },
): Promise<OpenedDatabase> => {
  const executor = withErrorMapping(rawExecutor);
  const queue = new SerialQueue();
  const migrations = options.migrations ?? MIGRATIONS;

  const migration = await queue.exclusive(async () => {
    await configureConnection(executor);
    return runMigrations(executor, migrations, options.logger, options.beforeMigrate);
  });

  return {
    uow: new SqliteUnitOfWork(executor, queue, createRepositories),
    diagnostics: new SqliteDatabaseDiagnostics(executor, queue, {
      databaseLocation: options.databaseLocation,
      latestKnownSchemaVersion: migrations.length,
    }),
    migration,
  };
};
