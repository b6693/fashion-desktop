// Interface only. Implemented in stage 7 (files). Business logic uses relative storage keys only.

export interface FileService {
  exists(storageKey: string): Promise<boolean>;
  createFolder(storageKey: string): Promise<void>;
  /** Copies a file chosen by the user into the workspace and returns its new storage key. */
  copyIntoWorkspace(sourceHandle: string, targetFolderKey: string): Promise<string>;
}
