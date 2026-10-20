// Interface only. Implemented in stage 7 (opening Illustrator files and model folders).

export interface ExternalApplicationService {
  openFile(storageKey: string): Promise<void>;
  openFolder(storageKey: string): Promise<void>;
}
