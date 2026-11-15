// Device settings (workspaceRoot, backupDir) live outside the database in device-settings.json
// (docs/00-architecture.md §10). Portable settings are accessed through ApplicationSettingsRepository.

export interface DeviceSettings {
  /** Absolute local path chosen by the user; never stored in business tables. */
  readonly workspaceRoot: string | null;
  readonly backupDir: string | null;
}

export interface AppSettingsService {
  getDeviceSettings(): Promise<DeviceSettings>;
  updateDeviceSettings(changes: Partial<DeviceSettings>): Promise<DeviceSettings>;
}
