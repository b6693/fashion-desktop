import type { ExportFormat } from '../../domain/export/exportTable';

// D-11: saves a version export where the user chooses ("Save as" dialog). Locally: Tauri dialog +
// the export_write_file command (capability canExportFile). Not part of a database transaction.

export interface ExportService {
  /** Asks where to save and writes the file; false when the user cancelled the dialog. */
  saveFile(suggestedName: string, format: ExportFormat, content: Uint8Array): Promise<boolean>;
}
