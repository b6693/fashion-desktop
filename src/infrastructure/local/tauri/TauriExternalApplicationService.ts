import type { AppSettingsService } from '../../../ports/services/AppSettingsService';
import type { ExternalApplicationService } from '../../../ports/services/ExternalApplicationService';
import { workspaceInvoke } from './workspaceInvoke';

// D-38: Windows opens the file in its application (Illustrator for .ai) or the folder in Explorer –
// the workspace_open command (opener plugin on the Rust side only).

export class TauriExternalApplicationService implements ExternalApplicationService {
  constructor(private readonly settings: AppSettingsService) {}

  openFile(storageKey: string): Promise<void> {
    return workspaceInvoke(this.settings, 'workspace_open', { key: storageKey });
  }

  openFolder(storageKey: string): Promise<void> {
    return workspaceInvoke(this.settings, 'workspace_open', { key: storageKey });
  }
}
