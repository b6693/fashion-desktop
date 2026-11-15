// Opening workspace files in their Windows application (Illustrator for .ai) and folders in Explorer
// (D-38, capabilities canOpenLocalFile / canOpenLocalFolder). A missing file fails with FILE_NOT_FOUND.

export interface ExternalApplicationService {
  openFile(storageKey: string): Promise<void>;
  openFolder(storageKey: string): Promise<void>;
  /** D-12: an invoice link in the default browser – http / https only. */
  openUrl(url: string): Promise<void>;
}
