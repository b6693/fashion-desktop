// Interface only (stage 0). Device settings (workspaceRoot, backupDir) are stored outside the
// database in device-settings.json and are implemented in stage 7 (docs/05-implementation-plan.md).
// Portable settings are accessed by use cases through ApplicationSettingsRepository.

export interface DeviceSettings {
  /** Absolute local path chosen by the user; never stored in business tables. */
  readonly workspaceRoot: string | null;
  readonly backupDir: string | null;
}

export interface AppSettingsService {
  getDeviceSettings(): Promise<DeviceSettings>;
  updateDeviceSettings(changes: Partial<DeviceSettings>): Promise<DeviceSettings>;
}
