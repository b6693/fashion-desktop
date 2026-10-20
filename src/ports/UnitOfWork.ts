import type { ApplicationSettingsRepository } from './repositories/ApplicationSettingsRepository';
import type { ClientRepository } from './repositories/ClientRepository';
import type { ModelCategoryRepository, ModelTypeRepository } from './repositories/LookupRepository';
import type { ModelRepository } from './repositories/ModelRepository';
import type { SeasonRepository } from './repositories/SeasonRepository';

/** All repositories available inside one transaction. Grows stage by stage. */
export interface Repositories {
  readonly applicationSettings: ApplicationSettingsRepository;
  readonly clients: ClientRepository;
  readonly seasons: SeasonRepository;
  readonly models: ModelRepository;
  readonly modelTypes: ModelTypeRepository;
  readonly modelCategories: ModelCategoryRepository;
}

export interface UnitOfWork {
  /**
   * Runs `work` in a single transaction: commit when it resolves, rollback when it throws.
   * Calls are serialized; `work` must not start another `run`.
   */
  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T>;
}
