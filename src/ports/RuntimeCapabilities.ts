/**
 * What the current runtime can do (docs/00-architecture.md §3.3).
 * The UI shows environment-dependent actions only when the matching capability is true.
 */
export interface RuntimeCapabilities {
  readonly canOpenLocalFile: boolean;
  readonly canOpenLocalFolder: boolean;
  readonly canPickLocalFile: boolean;
  readonly canPickLocalFolder: boolean;
  readonly canCopyIntoWorkspace: boolean;
  readonly canBackupLocally: boolean;
  readonly canRestoreLocally: boolean;
  readonly canExportFile: boolean;
  /** BR-23: choosing and reading an Excel file to import. */
  readonly canImportFile: boolean;
  /** D-43: copying a table to the system clipboard (for the product file). */
  readonly canCopyToClipboard: boolean;
}

export const NO_CAPABILITIES: RuntimeCapabilities = {
  canOpenLocalFile: false,
  canOpenLocalFolder: false,
  canPickLocalFile: false,
  canPickLocalFolder: false,
  canCopyIntoWorkspace: false,
  canBackupLocally: false,
  canRestoreLocally: false,
  canExportFile: false,
  canImportFile: false,
  canCopyToClipboard: false,
};
