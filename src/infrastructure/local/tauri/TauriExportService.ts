import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import type { ExportFormat } from '../../../domain/export/exportTable';
import type { ExportService } from '../../../ports/services/ExportService';

// D-11: "Save as" dialog (plugin dialog), then the export_write_file command writes the bytes
// (src-tauri/src/export.rs – .pdf and .xlsx only). Rust errors arrive as { message }.

const FILTERS: Readonly<Record<ExportFormat, { name: string; extensions: string[] }>> = {
  pdf: { name: 'PDF', extensions: ['pdf'] },
  xlsx: { name: 'Excel', extensions: ['xlsx'] },
};

export class TauriExportService implements ExportService {
  async saveFile(suggestedName: string, format: ExportFormat, content: Uint8Array): Promise<boolean> {
    const path = await save({ defaultPath: `${suggestedName}.${format}`, filters: [FILTERS[format]] });
    if (path === null) return false;
    try {
      await invoke('export_write_file', { path, content: Array.from(content) });
    } catch (cause) {
      const message = typeof cause === 'object' && cause !== null && 'message' in cause ? String(cause.message) : String(cause);
      throw new Error(message, { cause });
    }
    return true;
  }
}
