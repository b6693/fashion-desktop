// Device settings (workspaceRoot, backupDir) live outside the database in device-settings.json
// (docs/00-architecture.md §10). Portable settings are accessed through ApplicationSettingsRepository.

export interface DeviceSettings {
  /** Absolute local path chosen by the user; never stored in business tables. */
  readonly workspaceRoot: string | null;
  readonly backupDir: string | null;
  /** Stage 9: the first-run wizard was completed or skipped. */
  readonly setupCompleted?: boolean;
  /** Stage 9: a restore to record in the restored database at the next start. */
  readonly pendingRestore?: PendingRestore | null;
}

export interface PendingRestore {
  readonly folderName: string;
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly checksumSha256: string;
  readonly sizeBytes: number;
  readonly startedAt: string;
  readonly finishedAt: string;
}

export interface AppSettingsService {
  getDeviceSettings(): Promise<DeviceSettings>;
  updateDeviceSettings(changes: Partial<DeviceSettings>): Promise<DeviceSettings>;
}
