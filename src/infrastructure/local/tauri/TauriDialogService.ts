import { open } from '@tauri-apps/plugin-dialog';
import type { DialogService, PickFileOptions } from '../../../ports/services/DialogService';

// Native "Open" dialogs (plugin dialog). The handle is the chosen path; only TauriFileService reads it.

export class TauriDialogService implements DialogService {
  async pickFile(options: PickFileOptions): Promise<string | null> {
    const filters = options.extensions?.length ? [{ name: options.title, extensions: [...options.extensions] }] : undefined;
    return open({ multiple: false, directory: false, ...(filters ? { filters } : {}) });
  }

  async pickFolder(): Promise<string | null> {
    return open({ multiple: false, directory: true });
  }
}
