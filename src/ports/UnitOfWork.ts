import type { ApplicationSettingsRepository } from './repositories/ApplicationSettingsRepository';
import type { ClientRepository } from './repositories/ClientRepository';
import type { ModelCategoryRepository, ModelTypeRepository } from './repositories/LookupRepository';
import type { GradingRuleRepository } from './repositories/GradingRuleRepository';
import type { FileReferenceRepository } from './repositories/FileReferenceRepository';
import type { PaymentRepository } from './repositories/PaymentRepository';
import type { TimeEntryRepository } from './repositories/TimeEntryRepository';
import type { ProductFileRepository } from './repositories/ProductFileRepository';
import type { BackupHistoryRepository } from './repositories/BackupHistoryRepository';
import type { MasterModelRepository } from './repositories/MasterModelRepository';
import type { ModelRepository } from './repositories/ModelRepository';
import type { ParameterDictionaryRepository, ParameterRepository } from './repositories/ParameterRepository';
import type { SeasonRepository } from './repositories/SeasonRepository';
import type { ModelSizeRepository, SizeRepository, SizeSetRepository } from './repositories/SizeRepository';
import type { VersionRepository } from './repositories/VersionRepository';
import type { WorkingTableRepository } from './repositories/WorkingTableRepository';

/** All repositories available inside one transaction. Grows stage by stage. */
export interface Repositories {
  readonly applicationSettings: ApplicationSettingsRepository;
  readonly clients: ClientRepository;
  readonly seasons: SeasonRepository;
  readonly models: ModelRepository;
  readonly modelTypes: ModelTypeRepository;
  readonly modelCategories: ModelCategoryRepository;
  readonly sizes: SizeRepository;
  readonly sizeSets: SizeSetRepository;
  readonly modelSizes: ModelSizeRepository;
  readonly parameterDictionary: ParameterDictionaryRepository;
  readonly parameters: ParameterRepository;
  readonly gradingRules: GradingRuleRepository;
  readonly workingTable: WorkingTableRepository;
  readonly versions: VersionRepository;
  readonly masterModels: MasterModelRepository;
  readonly files: FileReferenceRepository;
  readonly payments: PaymentRepository;
  readonly timeEntries: TimeEntryRepository;
  readonly productFiles: ProductFileRepository;
  readonly backupHistory: BackupHistoryRepository;
}

export interface UnitOfWork {
  /**
   * Runs `work` in a single transaction: commit when it resolves, rollback when it throws.
   * Calls are serialized; `work` must not start another `run`.
   */
  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T>;
}
