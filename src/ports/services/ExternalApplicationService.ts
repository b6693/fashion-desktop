// Opening workspace files in their Windows application (Illustrator for .ai) and folders in Explorer
// (D-38, capabilities canOpenLocalFile / canOpenLocalFolder). A missing file fails with FILE_NOT_FOUND.

export interface ExternalApplicationService {
  openFile(storageKey: string): Promise<void>;
  openFolder(storageKey: string): Promise<void>;
}
