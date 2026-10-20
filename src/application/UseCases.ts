import type { Result } from '../shared/Result';
import type { IsoDateTime } from '../shared/time';
import type { DatabaseInfo } from '../ports/services/DatabaseDiagnostics';

// The single entry point the UI uses (docs/00-architecture.md §3.2).
// Every method returns a serializable Result so a future remote implementation can match it.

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

export interface UseCases {
  getSystemInfo(): Promise<Result<SystemInfo>>;
  /** Called once at startup; increments the persisted launch counter. */
  recordAppLaunch(): Promise<Result<LaunchStats>>;
  /** Temporary stage 0 diagnostics: database state, commit and rollback self-test. */
  runHealthCheck(): Promise<Result<HealthCheckReport>>;
}
