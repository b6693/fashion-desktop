import type { ApplicationSettingsRepository } from './repositories/ApplicationSettingsRepository';

/** All repositories available inside one transaction. Grows stage by stage. */
export interface Repositories {
  readonly applicationSettings: ApplicationSettingsRepository;
}

export interface UnitOfWork {
  /**
   * Runs `work` in a single transaction: commit when it resolves, rollback when it throws.
   * Calls are serialized; `work` must not start another `run`.
   */
  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T>;
}
