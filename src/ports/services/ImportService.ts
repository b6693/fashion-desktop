// BR-23: choosing an Excel file to import and reading its bytes. The file itself is never changed.
// Locally: Tauri dialog `open` + the import_read_file command (capability canImportFile).

export interface ImportedFile {
  /** File name only, without folders. */
  readonly name: string;
  readonly content: Uint8Array;
}

export interface ImportService {
  /** Asks for an .xlsx file; null when the user cancelled the dialog. */
  pickFile(): Promise<ImportedFile | null>;
}
