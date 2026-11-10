import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type { ImportedFile, ImportService } from '../../../ports/services/ImportService';

// BR-23: "Open" dialog (plugin dialog), then the import_read_file command reads the bytes
// (src-tauri/src/import.rs – .xlsx only, read only). Rust errors arrive as { message }.

export class TauriImportService implements ImportService {
  async pickFile(): Promise<ImportedFile | null> {
    const path = await open({ multiple: false, directory: false, filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
    if (path === null) return null;
    let bytes: number[];
    try {
      bytes = await invoke<number[]>('import_read_file', { path });
    } catch (cause) {
      const message = typeof cause === 'object' && cause !== null && 'message' in cause ? String(cause.message) : String(cause);
      throw new Error(message, { cause });
    }
    const name = path.split(/[\\/]/).pop() ?? path;
    return { name, content: new Uint8Array(bytes) };
  }
}
