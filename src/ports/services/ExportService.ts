// Interface only. Format and content depend on D-11 (not decided yet).

export interface ExportService {
  /** Writes an export file into the workspace and returns its storage key. */
  writeExport(targetFolderKey: string, fileName: string, content: Uint8Array): Promise<string>;
}
