import {
  fileKindOf,
  fileNameOf,
  isCoverImage,
  isValidStorageKey,
  parentKey,
  type FileReference,
  type ModelFile,
  type ModelFileRole,
} from '../../domain/files/FileReference';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { ModelFileView } from '../../ports/repositories/FileReferenceRepository';
import type { AppSettingsService } from '../../ports/services/AppSettingsService';
import type { Clock } from '../../ports/services/Clock';
import type { DialogService } from '../../ports/services/DialogService';
import type { ExternalApplicationService } from '../../ports/services/ExternalApplicationService';
import type { FileService, WorkspaceFile } from '../../ports/services/FileService';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { FileUseCases, ModelFilesView, NewModelFilesOutcome } from '../UseCases';
import { createRunner, notFound, ruleViolation } from '../common/useCaseRunner';

// Model folders and model files (D-09, D-18, D-38; BR-16א; docs/02-ui-spec.md §8.2). The program never creates
// folders: files inside the workspace are linked in place, the model folder is a link to an existing folder.
// Disk work is outside the database transaction: first the disk (copy), then the database.

export interface FileDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  /** Absent where the runtime has no local files (capabilities). */
  readonly fileService?: FileService;
  readonly dialogService?: DialogService;
  readonly externalApps?: ExternalApplicationService;
  readonly appSettings?: AppSettingsService;
}

/** The images a cover can be (the Rust side reads the same list). */
const COVER_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp'];

const unavailable = (what: string) => new AppErrorException(appError('CAPABILITY_UNAVAILABLE', `${what} is not available`));

/** Base64 without Node APIs (btoa exists in browsers and in Node). */
const toDataUrl = (bytes: Uint8Array, mime: string): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(binary)}`;
};

export const makeFileUseCases = (deps: FileDeps): FileUseCases => {
  const { uow, clock, ids, logger, fileService, dialogService, externalApps, appSettings } = deps;
  const run = createRunner(logger);

  const files = () => {
    if (!fileService) throw unavailable('files');
    return fileService;
  };
  const dialogs = () => {
    if (!dialogService) throw unavailable('dialogs');
    return dialogService;
  };
  const workspaceSet = async () => (appSettings ? (await appSettings.getDeviceSettings()).workspaceRoot !== null : false);
  /** D-09: every file action needs a workspace folder chosen in the settings. */
  const requireWorkspace = async () => {
    if (!fileService || !appSettings) throw unavailable('files');
    if (!(await workspaceSet())) throw ruleViolation('workspace_not_set');
    return fileService;
  };

  const requireModel = async (repos: Repositories, modelId: string) => {
    const model = await repos.models.get(modelId);
    if (model === null) throw notFound('model', modelId);
    return model;
  };
  const requireModelFile = async (repos: Repositories, id: string) => {
    const file = await repos.files.getModelFile(id);
    if (file === null) throw notFound('model_file', id);
    return file;
  };

  const newReference = (file: WorkspaceFile, now: ReturnType<Clock['now']>): FileReference => {
    const kind = fileKindOf(file.displayName);
    return {
      id: ids.newId(),
      storageProvider: 'local',
      storageKey: file.storageKey,
      displayName: file.displayName,
      fileType: kind.type,
      mimeType: kind.mime,
      sizeBytes: file.sizeBytes,
      createdAt: now,
      updatedAt: now,
    };
  };

  /** Links an existing workspace folder as the model folder; it may be shared by several models (D-09). */
  const linkFolder = (modelId: string, key: string) =>
    uow.run(async (repos) => {
      const now = clock.now();
      const previous = await repos.files.getModelFolder(modelId);
      let reference = await repos.files.findByKey(key);
      if (reference === null) {
        reference = { id: ids.newId(), storageProvider: 'local', storageKey: key, displayName: fileNameOf(key), fileType: 'folder', mimeType: null, sizeBytes: null, createdAt: now, updatedAt: now };
        await repos.files.insertReference(reference);
      }
      await repos.files.setModelFolder(modelId, reference.id);
      if (previous !== null && previous.id !== reference.id) await dropIfUnused(repos, previous.id);
      logger.info('model folder linked', { modelId, referenceId: reference.id });
      return reference;
    });

  /** A folder chosen in the dialog, as a workspace key; null when cancelled. */
  const pickWorkspaceFolder = async (service: FileService): Promise<string | null> => {
    const handle = await dialogs().pickFolder('folder');
    if (handle === null) return null;
    const key = await service.keyOf(handle);
    if (key === null || !isValidStorageKey(key)) throw ruleViolation('outside_workspace');
    return key;
  };

  /**
   * D-09: a chosen file inside the workspace stays where it is; a file outside is copied into the model
   * folder – when the model has none, the user picks one and it becomes the model folder. Null = cancelled.
   */
  const bringIn = async (service: FileService, modelId: string, handle: string): Promise<WorkspaceFile | null> => {
    const inside = await service.keyOf(handle);
    if (inside !== null) return service.importFile(handle, parentKey(inside) || inside);
    let folder = await uow.run((r) => r.files.getModelFolder(modelId));
    if (folder === null || !(await exists(folder.storageKey))) {
      const key = await pickWorkspaceFolder(service);
      if (key === null) return null;
      folder = await linkFolder(modelId, key);
    }
    return service.importFile(handle, folder.storageKey);
  };

  /** BR-16א: one cover per model – the previous cover becomes an ordinary file. */
  const makeCover = async (repos: Repositories, modelFileId: string): Promise<ModelFileView> => {
    const file = await requireModelFile(repos, modelFileId);
    if (!isCoverImage(file.reference.displayName)) throw ruleViolation('cover_not_image');
    const now = clock.now();
    for (const other of await repos.files.listModelFiles(file.modelId)) {
      if (other.role === 'cover' && other.id !== file.id) await repos.files.updateModelFile({ ...other, role: 'attachment', updatedAt: now });
    }
    const cover: ModelFile = { ...file, role: 'cover', updatedAt: now };
    await repos.files.updateModelFile(cover);
    logger.info('cover set', { modelId: file.modelId, modelFileId });
    return { ...cover, reference: file.reference };
  };

  /** Links a workspace file to a model: an existing reference with the same key is reused. */
  const linkFile = (modelId: string, file: WorkspaceFile, role: ModelFileRole | 'auto') => uow.run((repos) => linkFileIn(repos, modelId, file, role));

  const linkFileIn = async (repos: Repositories, modelId: string, file: WorkspaceFile, role: ModelFileRole | 'auto'): Promise<ModelFileView> => {
    const now = clock.now();
    const reference = (await repos.files.findByKey(file.storageKey)) ?? newReference(file, now);
    if ((await repos.files.getReference(reference.id)) === null) await repos.files.insertReference(reference);
    const current = await repos.files.listModelFiles(modelId);
    if (current.some((f) => f.fileReferenceId === reference.id)) throw ruleViolation('file_already_linked');
    const resolved: ModelFileRole =
      role !== 'auto' ? role : reference.fileType === 'illustrator' && !current.some((f) => f.role === 'illustrator_main') ? 'illustrator_main' : 'attachment';
    const modelFile: ModelFile = { id: ids.newId(), modelId: modelId as Uuid, fileReferenceId: reference.id, role: resolved, notes: null, createdAt: now, updatedAt: now };
    await repos.files.insertModelFile(modelFile);
    return { ...modelFile, reference };
  };

  /** Drops a reference that nothing points to any more; the file on disk stays. */
  const dropIfUnused = async (repos: Repositories, referenceId: string) => {
    if ((await repos.files.countUsage(referenceId)) === 0) await repos.files.deleteReference(referenceId);
  };

  const exists = async (key: string) => (fileService && isValidStorageKey(key) ? fileService.exists(key).catch(() => false) : false);

  return {
    list: (modelId) =>
      run('files.list', async (): Promise<ModelFilesView> => {
        const { folder, list } = await uow.run(async (repos) => {
          await requireModel(repos, modelId);
          return { folder: await repos.files.getModelFolder(modelId), list: await repos.files.listModelFiles(modelId) };
        });
        const isSet = await workspaceSet();
        // Without a workspace nothing can be checked – nothing is shown as missing.
        const missing = async (key: string) => (isSet ? !(await exists(key)) : false);
        return {
          workspaceSet: isSet,
          folder: folder === null ? null : { reference: folder, missing: await missing(folder.storageKey) },
          files: await Promise.all(list.map(async (f) => ({ ...f, missing: await missing(f.reference.storageKey) }))),
        };
      }),

    prepareNewModel: (modelId) =>
      run('files.prepareNewModel', async (): Promise<NewModelFilesOutcome> => {
        const model = await uow.run((r) => requireModel(r, modelId));
        if (!fileService || !(await workspaceSet())) return { workspaceSet: false, copiedFiles: 0, failedFiles: 0 };
        let copiedFiles = 0;
        let failedFiles = 0;
        // D-18: each Illustrator file of the source is copied next to itself with a free name ("x (2).ai").
        if (model.sourceType === 'duplicate' && model.sourceModelId !== null) {
          const sourceId = model.sourceModelId;
          const sources = (await uow.run((r) => r.files.listModelFiles(sourceId))).filter((f) => f.reference.fileType === 'illustrator');
          for (const source of sources) {
            try {
              const copy = await fileService.copyFile(source.reference.storageKey, parentKey(source.reference.storageKey));
              await linkFile(modelId, copy, source.role === 'illustrator_main' ? 'illustrator_main' : 'attachment');
              copiedFiles += 1;
            } catch (cause) {
              failedFiles += 1;
              logger.warn('illustrator file not copied', { modelId, message: cause instanceof Error ? cause.message : String(cause) });
            }
          }
        }
        return { workspaceSet: true, copiedFiles, failedFiles };
      }),

    linkModelFolder: (modelId) =>
      run('files.linkModelFolder', async () => {
        const service = await requireWorkspace();
        await uow.run((r) => requireModel(r, modelId));
        const key = await pickWorkspaceFolder(service);
        return key === null ? null : linkFolder(modelId, key);
      }),

    attach: (modelId) =>
      run('files.attach', async () => {
        const service = await requireWorkspace();
        await uow.run((r) => requireModel(r, modelId));
        const handle = await dialogs().pickFile({ title: 'file' });
        if (handle === null) return null;
        const file = await bringIn(service, modelId, handle);
        if (file === null) return null;
        const linked = await linkFile(modelId, file, 'auto');
        logger.info('file attached', { modelId, modelFileId: linked.id, copied: file.copied, type: linked.reference.fileType });
        return linked;
      }),

    open: (modelFileId) =>
      run('files.open', async () => {
        await requireWorkspace();
        if (!externalApps) throw unavailable('open file');
        const file = await uow.run((r) => requireModelFile(r, modelFileId));
        if (!(await exists(file.reference.storageKey))) {
          throw new AppErrorException(appError('FILE_NOT_FOUND', 'file not found', { name: file.reference.displayName }));
        }
        await externalApps.openFile(file.reference.storageKey);
        return null;
      }),

    openFolder: (modelId) =>
      run('files.openFolder', async () => {
        await requireWorkspace();
        if (!externalApps) throw unavailable('open folder');
        const folder = await uow.run(async (repos) => {
          await requireModel(repos, modelId);
          return repos.files.getModelFolder(modelId);
        });
        if (folder === null) throw ruleViolation('model_without_folder');
        if (!(await exists(folder.storageKey))) throw new AppErrorException(appError('FILE_NOT_FOUND', 'folder not found', { name: folder.displayName }));
        await externalApps.openFolder(folder.storageKey);
        return null;
      }),

    relink: (modelFileId) =>
      run('files.relink', async () => {
        const service = await requireWorkspace();
        const current = await uow.run((r) => requireModelFile(r, modelFileId));
        const handle = await dialogs().pickFile({ title: 'file' });
        if (handle === null) return null;
        const file = await bringIn(service, current.modelId, handle);
        if (file === null) return null;
        return uow.run(async (repos) => {
          const other = await repos.files.findByKey(file.storageKey);
          if (other !== null && other.id !== current.fileReferenceId) throw ruleViolation('file_already_linked');
          const kind = fileKindOf(file.displayName);
          const reference: FileReference = {
            ...current.reference,
            storageKey: file.storageKey,
            displayName: file.displayName,
            fileType: kind.type,
            mimeType: kind.mime,
            sizeBytes: file.sizeBytes,
            updatedAt: clock.now(),
          };
          await repos.files.updateReference(reference);
          // A cover must stay an image.
          if (current.role === 'cover' && reference.fileType !== 'image') await repos.files.updateModelFile({ ...current, role: 'attachment', updatedAt: reference.updatedAt });
          logger.info('file relinked', { modelFileId, copied: file.copied });
          return { ...current, reference };
        });
      }),

    unlink: (modelFileId) =>
      run('files.unlink', () =>
        uow.run(async (repos) => {
          const file = await requireModelFile(repos, modelFileId);
          await repos.files.deleteModelFile(file.id);
          await dropIfUnused(repos, file.fileReferenceId);
          logger.info('file unlinked', { modelFileId });
          return null;
        }),
      ),

    setCover: (modelFileId) => run('files.setCover', () => uow.run((repos) => makeCover(repos, modelFileId))),

    chooseCover: (modelId) =>
      run('files.chooseCover', async () => {
        const service = await requireWorkspace();
        await uow.run((r) => requireModel(r, modelId));
        const handle = await dialogs().pickFile({ title: 'image', extensions: COVER_EXTENSIONS });
        if (handle === null) return null;
        const file = await bringIn(service, modelId, handle);
        if (file === null) return null;
        if (!isCoverImage(file.displayName)) throw ruleViolation('cover_not_image');
        return uow.run(async (repos) => {
          // An image already linked to the model is reused.
          const linked = (await repos.files.listModelFiles(modelId)).find((f) => f.reference.storageKey === file.storageKey);
          const target = linked ?? (await linkFileIn(repos, modelId, file, 'attachment'));
          return makeCover(repos, target.id);
        });
      }),

    coverImage: (modelId) =>
      run('files.coverImage', async () => {
        if (!fileService || !(await workspaceSet())) return null;
        const cover = (await uow.run((r) => r.files.listModelFiles(modelId))).find((f) => f.role === 'cover');
        if (!cover) return null;
        try {
          const bytes = await files().readImage(cover.reference.storageKey);
          return toDataUrl(bytes, cover.reference.mimeType ?? 'image/png');
        } catch {
          // A missing cover shows the placeholder (docs/02-ui-spec.md §6).
          return null;
        }
      }),
  };
};
