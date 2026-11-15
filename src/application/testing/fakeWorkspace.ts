import { AppErrorException, appError } from '../../shared/AppError';
import type { AppSettingsService, DeviceSettings } from '../../ports/services/AppSettingsService';
import type { DialogService } from '../../ports/services/DialogService';
import type { ExternalApplicationService } from '../../ports/services/ExternalApplicationService';
import type { FileService, WorkspaceFile } from '../../ports/services/FileService';

// An in-memory workspace for application tests (D-09): the same rules as src-tauri/src/workspace.rs –
// files inside are linked in place, files outside are copied with a free name; nothing is deleted.
// Handles of files inside the workspace start with "ws:" ("ws:a/b.ai"); others are outside paths.

const notFound = (key: string) => new AppErrorException(appError('FILE_NOT_FOUND', `file not found: ${key}`));

export class FakeWorkspace implements FileService, DialogService, ExternalApplicationService, AppSettingsService {
  settings: DeviceSettings = { workspaceRoot: 'D:/עבודה', backupDir: null };
  /** Files and folders in the workspace by key; folders hold null. */
  readonly entries = new Map<string, Uint8Array | null>();
  /** Files outside the workspace by path. */
  readonly outside = new Map<string, Uint8Array>();
  /** What the next dialogs return, in order. */
  readonly picks: (string | null)[] = [];
  readonly opened: string[] = [];
  failCopies = false;

  private free(folder: string, name: string): string {
    if (!this.entries.has(`${folder}/${name}`)) return name;
    const dot = name.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    for (let n = 2; ; n += 1) if (!this.entries.has(`${folder}/${stem} (${n})${ext}`)) return `${stem} (${n})${ext}`;
  }

  private put(folder: string, name: string, data: Uint8Array): WorkspaceFile {
    this.addFolder(folder);
    const free = this.free(folder, name);
    this.entries.set(`${folder}/${free}`, data);
    return { storageKey: `${folder}/${free}`, displayName: free, copied: true, sizeBytes: data.length };
  }

  async exists(key: string) {
    return this.entries.has(key);
  }
  private addFolder(key: string) {
    const parts = key.split('/');
    for (let i = 1; i <= parts.length; i += 1) this.entries.set(parts.slice(0, i).join('/'), null);
  }
  async importFile(handle: string, folder: string) {
    if (handle.startsWith('ws:')) {
      const key = handle.slice(3);
      const data = this.entries.get(key);
      if (!data) throw notFound(key);
      return { storageKey: key, displayName: key.slice(key.lastIndexOf('/') + 1), copied: false, sizeBytes: data.length };
    }
    const data = this.outside.get(handle);
    if (!data) throw notFound(handle);
    return this.put(folder, handle.slice(handle.lastIndexOf('/') + 1), data);
  }
  async copyFile(key: string, folder: string) {
    if (this.failCopies) throw new AppErrorException(appError('FILE_ERROR', 'disk full', { reason: 'file_io' }));
    const data = this.entries.get(key);
    if (!data) throw notFound(key);
    return this.put(folder, key.slice(key.lastIndexOf('/') + 1), data);
  }
  async keyOf(handle: string) {
    return handle.startsWith('ws:') ? handle.slice(3) : null;
  }
  async readImage(key: string) {
    const data = this.entries.get(key);
    if (!data) throw notFound(key);
    return data;
  }

  async pickFile() {
    return this.picks.shift() ?? null;
  }
  async pickFolder() {
    return this.picks.shift() ?? null;
  }

  async openFile(key: string) {
    if (!this.entries.has(key)) throw notFound(key);
    this.opened.push(key);
  }
  async openFolder(key: string) {
    if (!this.entries.has(key)) throw notFound(key);
    this.opened.push(key);
  }

  async openUrl(url: string) {
    this.opened.push(url);
  }

  async getDeviceSettings() {
    return this.settings;
  }
  async updateDeviceSettings(changes: Partial<DeviceSettings>) {
    this.settings = { ...this.settings, ...changes };
    return this.settings;
  }
}
