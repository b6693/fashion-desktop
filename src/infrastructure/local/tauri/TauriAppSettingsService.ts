import { invoke } from '@tauri-apps/api/core';
import type { AppSettingsService, DeviceSettings } from '../../../ports/services/AppSettingsService';

// docs/00-architecture.md §10: device-settings.json in the app data folder, read and written by
// src-tauri/src/device_settings.rs. Kept in memory after the first read.

export class TauriAppSettingsService implements AppSettingsService {
  private cached: DeviceSettings | null = null;

  async getDeviceSettings(): Promise<DeviceSettings> {
    this.cached ??= await invoke<DeviceSettings>('device_settings_read');
    return this.cached;
  }

  async updateDeviceSettings(changes: Partial<DeviceSettings>): Promise<DeviceSettings> {
    const settings = { ...(await this.getDeviceSettings()), ...changes };
    await invoke('device_settings_write', { settings });
    this.cached = settings;
    return settings;
  }
}
