// Disk work inside the workspace folder (D-09, docs/00-architecture.md §7). No folders are created. Business logic passes
// relative storage keys only; the implementation finds the workspace through AppSettingsService.
// Failures: FILE_NOT_FOUND (missing file) or FILE_ERROR (details.reason, e.g. workspace_not_found).

export interface WorkspaceFile {
  readonly storageKey: string;
  readonly displayName: string;
  /** True when copied in from outside the workspace; false when linked in place. */
  readonly copied: boolean;
  readonly sizeBytes: number;
}

export interface FileService {
  exists(storageKey: string): Promise<boolean>;
  /** A file chosen in the dialog: linked in place when inside the workspace, otherwise copied into the folder. */
  importFile(sourceHandle: string, targetFolderKey: string): Promise<WorkspaceFile>;
  /** D-18: copies a workspace file into another workspace folder (a free name is chosen). */
  copyFile(storageKey: string, targetFolderKey: string): Promise<WorkspaceFile>;
  /** The storage key of a chosen folder or file, or null when it is outside the workspace. */
  keyOf(handle: string): Promise<string | null>;
  /** Cover images only. */
  readImage(storageKey: string): Promise<Uint8Array>;
}
