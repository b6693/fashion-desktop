import type { AppSettingsService } from '../../../ports/services/AppSettingsService';
import type { FileService, WorkspaceFile } from '../../../ports/services/FileService';
import { workspaceInvoke } from './workspaceInvoke';

// D-09: disk work inside the workspace folder through the Rust workspace commands. Nothing is deleted or moved.

export class TauriFileService implements FileService {
  constructor(private readonly settings: AppSettingsService) {}

  exists(storageKey: string): Promise<boolean> {
    return workspaceInvoke(this.settings, 'workspace_exists', { key: storageKey });
  }

  importFile(sourceHandle: string, targetFolderKey: string): Promise<WorkspaceFile> {
    return workspaceInvoke(this.settings, 'workspace_import_file', { source: sourceHandle, folderKey: targetFolderKey });
  }

  copyFile(storageKey: string, targetFolderKey: string): Promise<WorkspaceFile> {
    return workspaceInvoke(this.settings, 'workspace_copy_file', { key: storageKey, folderKey: targetFolderKey });
  }

  keyOf(handle: string): Promise<string | null> {
    return workspaceInvoke(this.settings, 'workspace_key_of', { path: handle });
  }

  async readImage(storageKey: string): Promise<Uint8Array> {
    return new Uint8Array(await workspaceInvoke<number[]>(this.settings, 'workspace_read_image', { key: storageKey }));
  }
}
