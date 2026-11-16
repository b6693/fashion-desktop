import { fileKindOf, fileNameOf, isValidStorageKey, parentKey, type FileReference } from '../../domain/files/FileReference';
import type { Repositories } from '../../ports/UnitOfWork';
import type { DialogService } from '../../ports/services/DialogService';
import type { FileService, WorkspaceFile } from '../../ports/services/FileService';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { IsoDateTime } from '../../shared/time';
import { ruleViolation } from '../common/useCaseRunner';

// Shared rules for bringing a chosen file into the workspace (D-09): used by model files, payment
// documents (D-12) and product files.

/** A folder chosen in the dialog, as a workspace key; null when cancelled. */
export const pickWorkspaceFolder = async (service: FileService, dialogs: DialogService): Promise<string | null> => {
  const handle = await dialogs.pickFolder('folder');
  if (handle === null) return null;
  const key = await service.keyOf(handle);
  if (key === null || !isValidStorageKey(key)) throw ruleViolation('outside_workspace');
  return key;
};

/**
 * D-09: a chosen file inside the workspace stays where it is; a file outside is copied into the folder
 * `targetFolder` returns (it may ask the user). Null = cancelled.
 */
export const importChosenFile = async (
  service: FileService,
  handle: string,
  targetFolder: () => Promise<string | null>,
): Promise<WorkspaceFile | null> => {
  const inside = await service.keyOf(handle);
  if (inside !== null) return service.importFile(handle, parentKey(inside) || inside);
  const folder = await targetFolder();
  if (folder === null) return null;
  return service.importFile(handle, folder);
};

/** The reference of a workspace file – the existing one with the same key, or a new one. */
export const referenceFor = async (repos: Repositories, ids: IdGenerator, file: WorkspaceFile, now: IsoDateTime): Promise<FileReference> => {
  const existing = await repos.files.findByKey(file.storageKey);
  if (existing !== null) return existing;
  const kind = fileKindOf(file.displayName);
  const reference: FileReference = {
    id: ids.newId(),
    storageProvider: 'local',
    storageKey: file.storageKey,
    displayName: file.displayName || fileNameOf(file.storageKey),
    fileType: kind.type,
    mimeType: kind.mime,
    sizeBytes: file.sizeBytes,
    createdAt: now,
    updatedAt: now,
  };
  await repos.files.insertReference(reference);
  return reference;
};

/** Drops a reference that nothing points to any more; the file on disk stays. */
export const dropIfUnused = async (repos: Repositories, referenceId: string): Promise<void> => {
  if ((await repos.files.countUsage(referenceId)) === 0) await repos.files.deleteReference(referenceId);
};

/** The reference of an existing workspace folder (file type "folder") – reused when already known. */
export const folderReferenceFor = async (repos: Repositories, ids: IdGenerator, key: string, now: IsoDateTime): Promise<FileReference> => {
  const existing = await repos.files.findByKey(key);
  if (existing !== null) return existing;
  const reference: FileReference = {
    id: ids.newId(),
    storageProvider: 'local',
    storageKey: key,
    displayName: fileNameOf(key),
    fileType: 'folder',
    mimeType: null,
    sizeBytes: null,
    createdAt: now,
    updatedAt: now,
  };
  await repos.files.insertReference(reference);
  return reference;
};
