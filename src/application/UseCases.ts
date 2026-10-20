import type { Result } from '../shared/Result';
import type { IsoDateTime } from '../shared/time';
import type { Client, ClientInput, ClientStatus } from '../domain/clients/Client';
import type { LookupItem } from '../domain/lookups/LookupItem';
import type { Model, ModelInput, NewModelInput } from '../domain/models/Model';
import type { Season, SeasonInput } from '../domain/seasons/Season';
import type { RemovalOutcome, Size, SizeInput } from '../domain/sizes/Size';
import type { SizeSet, SizeSetInput } from '../domain/sizes/SizeSet';
import type { ClientListFilter, ClientSummary } from '../ports/repositories/ClientRepository';
import type { LookupItemWithUsage } from '../ports/repositories/LookupRepository';
import type { ModelListFilter, ModelSummary } from '../ports/repositories/ModelRepository';
import type { SeasonSummary } from '../ports/repositories/SeasonRepository';
import type { ModelSizeView, SizeSetDetail, SizeWithUsage } from '../ports/repositories/SizeRepository';
import type { DatabaseInfo } from '../ports/services/DatabaseDiagnostics';

// The single entry point the UI uses (docs/00-architecture.md §3.2).
// Every method returns a serializable Result so a future remote implementation can match it.
// Ids arrive as plain strings (route parameters); the use case validates that they exist.

export interface SystemInfo {
  readonly appName: string;
  readonly appVersion: string;
  readonly database: DatabaseInfo;
}

export interface LaunchStats {
  readonly launchCount: number;
  readonly firstLaunchAt: IsoDateTime;
  readonly lastLaunchAt: IsoDateTime;
}

export type HealthCheckId =
  | 'foreign_keys'
  | 'journal_mode'
  | 'schema_version'
  | 'transaction_commit'
  | 'transaction_rollback';

export interface HealthCheckItem {
  readonly id: HealthCheckId;
  readonly passed: boolean;
  /** Raw technical value (e.g. "wal", "1/1"); labels come from the UI text file. */
  readonly detail: string;
}

export interface HealthCheckReport {
  readonly checkedAt: IsoDateTime;
  readonly allPassed: boolean;
  readonly checks: readonly HealthCheckItem[];
  readonly database: DatabaseInfo;
  readonly launchStats: LaunchStats | null;
}

export interface SystemUseCases {
  getSystemInfo(): Promise<Result<SystemInfo>>;
  /** Called once at startup; increments the persisted launch counter. */
  recordAppLaunch(): Promise<Result<LaunchStats>>;
  /** Temporary stage 0 diagnostics: database state, commit and rollback self-test. */
  runHealthCheck(): Promise<Result<HealthCheckReport>>;
}

export interface ClientUseCases {
  list(filter?: ClientListFilter): Promise<Result<ClientSummary[]>>;
  get(id: string): Promise<Result<ClientSummary>>;
  create(input: ClientInput): Promise<Result<Client>>;
  update(id: string, input: ClientInput): Promise<Result<Client>>;
  setStatus(id: string, status: ClientStatus): Promise<Result<Client>>;
  /** Only without seasons or models (BR-18); otherwise CONFLICT_FOREIGN_KEY. */
  delete(id: string): Promise<Result<null>>;
}

export interface SeasonUseCases {
  listByClient(clientId: string): Promise<Result<SeasonSummary[]>>;
  get(id: string): Promise<Result<SeasonSummary>>;
  create(clientId: string, input: SeasonInput): Promise<Result<Season>>;
  update(id: string, input: SeasonInput): Promise<Result<Season>>;
  /** Only without models (BR-18); otherwise CONFLICT_FOREIGN_KEY. */
  delete(id: string): Promise<Result<null>>;
}

export interface ModelUseCases {
  list(filter?: ModelListFilter): Promise<Result<ModelSummary[]>>;
  get(id: string): Promise<Result<ModelSummary>>;
  /** Source "scratch" with its sizes and base size (BR-01, D-20), in one transaction. Files: stage 7. */
  create(input: NewModelInput): Promise<Result<Model>>;
  update(id: string, input: ModelInput): Promise<Result<Model>>;
  archive(id: string): Promise<Result<Model>>;
  unarchive(id: string): Promise<Result<Model>>;
  /** D-23: only without versions, payments, time entries or duplicates (enforced by FK RESTRICT). */
  delete(id: string): Promise<Result<null>>;
}

export interface LookupUseCases {
  /** Active values only, unless includeInactive (settings screen). */
  list(options?: { readonly includeInactive?: boolean }): Promise<Result<LookupItemWithUsage[]>>;
  create(name: string): Promise<Result<LookupItem>>;
  rename(id: string, name: string): Promise<Result<LookupItem>>;
  /** Moves one value up or down by one place. */
  move(id: string, direction: 'up' | 'down'): Promise<Result<null>>;
  setActive(id: string, active: boolean): Promise<Result<LookupItem>>;
  /** Only when unused (D-25); a used value must be deactivated instead. */
  delete(id: string): Promise<Result<null>>;
}

export interface SizeUseCases {
  /** Active sizes by general order, unless includeInactive (settings screen). */
  list(options?: { readonly includeInactive?: boolean }): Promise<Result<SizeWithUsage[]>>;
  /** insertAt = 0-based place in the general order; default last. */
  create(input: SizeInput & { readonly insertAt?: number | null }): Promise<Result<Size>>;
  update(id: string, input: SizeInput): Promise<Result<Size>>;
  move(id: string, direction: 'up' | 'down'): Promise<Result<null>>;
  setActive(id: string, active: boolean): Promise<Result<Size>>;
  /** A size in use is deactivated instead (BR-18). */
  delete(id: string): Promise<Result<RemovalOutcome>>;
}

export interface SizeSetUseCases {
  /** Active sets by name, unless includeInactive (settings screen). */
  list(options?: { readonly includeInactive?: boolean }): Promise<Result<SizeSetDetail[]>>;
  get(id: string): Promise<Result<SizeSetDetail>>;
  /** Saves the set with its sizes in the given order. */
  create(input: SizeSetInput): Promise<Result<SizeSet>>;
  update(id: string, input: SizeSetInput): Promise<Result<SizeSet>>;
  setActive(id: string, active: boolean): Promise<Result<SizeSet>>;
  /** A set that models were created from is deactivated instead (BR-18). */
  delete(id: string): Promise<Result<RemovalOutcome>>;
}

/** The size list of one model (BR-06, BR-07, D-19, D-20). Ids are model size ids unless named otherwise. */
export interface ModelSizeUseCases {
  /** All sizes of the model, active and inactive, in model order. */
  list(modelId: string): Promise<Result<ModelSizeView[]>>;
  /** BR-06: placed by general order; a size removed earlier is reactivated. */
  add(modelId: string, sizeId: string): Promise<Result<ModelSizeView>>;
  /** Adds the active sizes of a set that the model lacks; returns the added ones. */
  addFromSet(modelId: string, sizeSetId: string): Promise<Result<ModelSizeView[]>>;
  move(id: string, direction: 'up' | 'down'): Promise<Result<null>>;
  /** D-20: the base size cannot be deactivated. */
  setActive(id: string, active: boolean): Promise<Result<ModelSizeView>>;
  /** D-20: only an active size of the model. */
  setBase(id: string): Promise<Result<Model>>;
  /** BR-07; the base size cannot be deleted. */
  delete(id: string): Promise<Result<RemovalOutcome>>;
}

export interface DashboardSummary {
  readonly activeClientCount: number;
  readonly openModelCount: number;
}

export interface DashboardUseCases {
  getSummary(): Promise<Result<DashboardSummary>>;
}

export interface UseCases {
  readonly system: SystemUseCases;
  readonly clients: ClientUseCases;
  readonly seasons: SeasonUseCases;
  readonly models: ModelUseCases;
  readonly modelTypes: LookupUseCases;
  readonly modelCategories: LookupUseCases;
  readonly sizes: SizeUseCases;
  readonly sizeSets: SizeSetUseCases;
  readonly modelSizes: ModelSizeUseCases;
  readonly dashboard: DashboardUseCases;
}
