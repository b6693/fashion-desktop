import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { moveItem } from '../../domain/sizes/ModelSize';
import { validateProductFileInput, type ProductFile, type ProductFileFields } from '../../domain/productFiles/ProductFile';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { ProductFileSummary } from '../../ports/repositories/ProductFileRepository';
import type { AppSettingsService } from '../../ports/services/AppSettingsService';
import type { Clock } from '../../ports/services/Clock';
import type { DialogService } from '../../ports/services/DialogService';
import type { ExternalApplicationService } from '../../ports/services/ExternalApplicationService';
import type { FileService } from '../../ports/services/FileService';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { ProductFileDetail, ProductFileUseCases } from '../UseCases';
import { createRunner, hasDependents, notFound, ruleViolation, validationFailed } from '../common/useCaseRunner';
import { dropIfUnused, folderReferenceFor, importChosenFile, pickWorkspaceFolder, referenceFor } from '../files/workspaceFiles';
import { isValidStorageKey } from '../../domain/files/FileReference';

// Product files (BR-20, D-06, D-09; docs/02-ui-spec.md §14, §8.10): one product file per model, only models of
// the product file's season; a linked folder and files – never created by the program.

export interface ProductFileDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  readonly fileService?: FileService;
  readonly dialogService?: DialogService;
  readonly externalApps?: ExternalApplicationService;
  readonly appSettings?: AppSettingsService;
}

const unavailable = (what: string) => new AppErrorException(appError('CAPABILITY_UNAVAILABLE', `${what} is not available`));

const toProductFile = (summary: ProductFileSummary): ProductFile => {
  const { clientName: _c, seasonName: _s, modelCount: _m, folder: _f, ...productFile } = summary;
  return productFile;
};

/** D-06: the model is in another product file – the message names it. */
const inOtherProductFile = (name: string) =>
  new AppErrorException(appError('VALIDATION_FAILED', 'model_in_other_product_file', { reason: 'model_in_other_product_file', text: name }));

export const makeProductFileUseCases = (deps: ProductFileDeps): ProductFileUseCases => {
  const { uow, clock, ids, logger, fileService, dialogService, externalApps, appSettings } = deps;
  const run = createRunner(logger);

  const requireProductFile = async (repos: Repositories, id: string) => {
    const productFile = await repos.productFiles.get(id);
    if (productFile === null) throw notFound('product_file', id);
    return productFile;
  };
  const requireModel = async (repos: Repositories, id: string) => {
    const model = await repos.models.get(id);
    if (model === null) throw notFound('model', id);
    return model;
  };

  const workspaceSet = async () => (appSettings ? (await appSettings.getDeviceSettings()).workspaceRoot !== null : false);
  const requireWorkspace = async () => {
    if (!fileService || !appSettings || !dialogService) throw unavailable('files');
    if (!(await workspaceSet())) throw ruleViolation('workspace_not_set');
    return { service: fileService, dialogs: dialogService };
  };
  const exists = async (key: string) => (fileService && isValidStorageKey(key) ? fileService.exists(key).catch(() => false) : false);

  /** The season belongs to the client; the name is unique in the season. */
  const checkFields = async (repos: Repositories, fields: ProductFileFields, ownId: string | null): Promise<FieldErrors> => {
    const errors: FieldErrors = {};
    const season = await repos.seasons.get(fields.seasonId);
    if (season === null) errors['seasonId'] = 'not_found';
    else if (season.clientId !== fields.clientId) errors['seasonId'] = 'season_not_in_client';
    if ((await repos.clients.get(fields.clientId)) === null) errors['clientId'] = 'not_found';
    const same = errors['seasonId'] === undefined ? await repos.productFiles.findByName(fields.seasonId, fields.name) : null;
    if (same !== null && same.id !== ownId) errors['name'] = 'duplicate';
    return errors;
  };

  const linkFolder = (id: string, key: string) =>
    uow.run(async (repos) => {
      const current = toProductFile(await requireProductFile(repos, id));
      const folder = await folderReferenceFor(repos, ids, key, clock.now());
      await repos.productFiles.update({ ...current, folderFileReferenceId: folder.id, updatedAt: clock.now() });
      if (current.folderFileReferenceId !== null && current.folderFileReferenceId !== folder.id) await dropIfUnused(repos, current.folderFileReferenceId);
      logger.info('product file folder linked', { productFileId: id });
      return requireProductFile(repos, id);
    });

  const detail = async (id: string): Promise<ProductFileDetail> => {
    const { productFile, models, files } = await uow.run(async (repos) => ({
      productFile: await requireProductFile(repos, id),
      models: await repos.productFiles.listModels(id),
      files: await repos.productFiles.listFiles(id),
    }));
    const isSet = await workspaceSet();
    const missing = async (key: string) => (isSet ? !(await exists(key)) : false);
    return {
      productFile,
      models,
      files: await Promise.all(files.map(async (f) => ({ ...f, missing: await missing(f.reference.storageKey) }))),
      folderMissing: productFile.folder === null ? false : await missing(productFile.folder.storageKey),
      workspaceSet: isSet,
    };
  };

  const save = (name: string, id: string | null, input: Parameters<ProductFileUseCases['create']>[0]) =>
    run(name, () =>
      uow.run(async (repos) => {
        const existing = id === null ? null : toProductFile(await requireProductFile(repos, id));
        const { fields, errors } = validateProductFileInput(existing ? { ...input, clientId: existing.clientId } : input);
        if (hasErrors(errors)) throw validationFailed(errors);
        const referenceErrors = await checkFields(repos, fields, id);
        if (existing !== null && fields.seasonId !== existing.seasonId && (await repos.productFiles.listModels(existing.id)).length > 0) {
          referenceErrors['seasonId'] = 'invalid_value';
        }
        if (hasErrors(referenceErrors)) throw validationFailed(referenceErrors);
        const now = clock.now();
        const productFile: ProductFile = {
          id: existing?.id ?? ids.newId(),
          clientId: fields.clientId as Uuid,
          seasonId: fields.seasonId as Uuid,
          name: fields.name,
          status: fields.status,
          notes: fields.notes,
          folderFileReferenceId: existing?.folderFileReferenceId ?? null,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        if (existing === null) await repos.productFiles.insert(productFile);
        else await repos.productFiles.update(productFile);
        logger.info(existing === null ? 'product file created' : 'product file updated', { productFileId: productFile.id });
        return requireProductFile(repos, productFile.id);
      }),
    );

  /** Writes sort_order 1..n in the given order. */
  const renumber = async (repos: Repositories, productFileId: string, order: readonly string[]) => {
    const now = clock.now();
    for (const link of await repos.productFiles.listModels(productFileId)) {
      const position = order.indexOf(link.id) + 1;
      if (position > 0 && link.sortOrder !== position) {
        const { modelName: _n, modelNumber: _m, modelStatus: _s, ...plain } = link;
        await repos.productFiles.updateModel({ ...plain, sortOrder: position, updatedAt: now });
      }
    }
  };

  return {
    list: (filter = {}) => run('productFiles.list', () => uow.run((r) => r.productFiles.list(filter))),

    get: (id) => run('productFiles.get', () => detail(id)),

    create: (input) => save('productFiles.create', null, input),

    update: (id, input) => save('productFiles.update', id, input),

    delete: (id) =>
      run('productFiles.delete', () =>
        uow.run(async (repos) => {
          const productFile = await requireProductFile(repos, id);
          if (productFile.modelCount > 0) throw hasDependents('product_file_has_models', productFile.modelCount);
          const files = await repos.productFiles.listFiles(id);
          await repos.productFiles.delete(id);
          for (const f of files) await dropIfUnused(repos, f.fileReferenceId);
          if (productFile.folderFileReferenceId !== null) await dropIfUnused(repos, productFile.folderFileReferenceId);
          logger.info('product file deleted', { productFileId: id });
          return null;
        }),
      ),

    forModel: (modelId) =>
      run('productFiles.forModel', () =>
        uow.run(async (repos) => {
          const model = await requireModel(repos, modelId);
          const current = await repos.productFiles.findByModel(modelId);
          return {
            productFile: current,
            models: current === null ? [] : await repos.productFiles.listModels(current.id),
            // D-06: product files of the model's season that it could join.
            candidates: current === null ? await repos.productFiles.list({ seasonId: model.seasonId }) : [],
          };
        }),
      ),

    addModel: (productFileId, modelId) =>
      run('productFiles.addModel', () =>
        uow.run(async (repos) => {
          const productFile = await requireProductFile(repos, productFileId);
          const model = await requireModel(repos, modelId);
          if (model.seasonId !== productFile.seasonId) throw ruleViolation('model_not_in_product_file_season');
          const current = await repos.productFiles.findByModel(modelId);
          if (current !== null && current.id === productFileId) throw ruleViolation('model_already_in_product_file');
          if (current !== null) throw inOtherProductFile(current.name);
          const links = await repos.productFiles.listModels(productFileId);
          const now = clock.now();
          await repos.productFiles.insertModel({ id: ids.newId(), productFileId: productFile.id, modelId: model.id, sortOrder: links.length + 1, createdAt: now, updatedAt: now });
          logger.info('model added to product file', { productFileId, modelId });
          return repos.productFiles.listModels(productFileId);
        }),
      ),

    removeModel: (productFileId, modelId) =>
      run('productFiles.removeModel', () =>
        uow.run(async (repos) => {
          await requireProductFile(repos, productFileId);
          const links = await repos.productFiles.listModels(productFileId);
          const link = links.find((l) => l.modelId === modelId);
          if (!link) throw notFound('product_file_model', modelId);
          await repos.productFiles.deleteModel(link.id);
          await renumber(repos, productFileId, links.filter((l) => l.id !== link.id).map((l) => l.id));
          logger.info('model removed from product file', { productFileId, modelId });
          return repos.productFiles.listModels(productFileId);
        }),
      ),

    moveModel: (productFileId, modelId, direction) =>
      run('productFiles.moveModel', () =>
        uow.run(async (repos) => {
          const links = await repos.productFiles.listModels(productFileId);
          const index = links.findIndex((l) => l.modelId === modelId);
          if (index < 0) throw notFound('product_file_model', modelId);
          await renumber(repos, productFileId, moveItem(links, index, direction).map((l) => l.id));
          return repos.productFiles.listModels(productFileId);
        }),
      ),

    linkFolder: (id) =>
      run('productFiles.linkFolder', async () => {
        const { service, dialogs } = await requireWorkspace();
        await uow.run((r) => requireProductFile(r, id));
        const key = await pickWorkspaceFolder(service, dialogs);
        return key === null ? null : linkFolder(id, key);
      }),

    openFolder: (id) =>
      run('productFiles.openFolder', async () => {
        await requireWorkspace();
        if (!externalApps) throw unavailable('open folder');
        const productFile = await uow.run((r) => requireProductFile(r, id));
        if (productFile.folder === null) throw ruleViolation('product_file_without_folder');
        if (!(await exists(productFile.folder.storageKey))) throw new AppErrorException(appError('FILE_NOT_FOUND', 'folder not found', { name: productFile.folder.displayName }));
        await externalApps.openFolder(productFile.folder.storageKey);
        return null;
      }),

    attachFile: (id) =>
      run('productFiles.attachFile', async () => {
        const { service, dialogs } = await requireWorkspace();
        await uow.run((r) => requireProductFile(r, id));
        const handle = await dialogs.pickFile({ title: 'file' });
        if (handle === null) return null;
        // D-09: from outside – into the product file folder, or a folder the user picks (then linked).
        const file = await importChosenFile(service, handle, async () => {
          const productFile = await uow.run((r) => requireProductFile(r, id));
          if (productFile.folder !== null && (await exists(productFile.folder.storageKey))) return productFile.folder.storageKey;
          const key = await pickWorkspaceFolder(service, dialogs);
          return key === null ? null : ((await linkFolder(id, key)).folder?.storageKey ?? key);
        });
        if (file === null) return null;
        return uow.run(async (repos) => {
          const now = clock.now();
          const reference = await referenceFor(repos, ids, file, now);
          if ((await repos.productFiles.listFiles(id)).some((f) => f.fileReferenceId === reference.id)) throw ruleViolation('file_already_linked');
          const link = { id: ids.newId(), productFileId: id as Uuid, fileReferenceId: reference.id, createdAt: now, updatedAt: now };
          await repos.productFiles.insertFile(link);
          logger.info('product file document attached', { productFileId: id, copied: file.copied });
          return { ...link, reference };
        });
      }),

    openFile: (fileId) =>
      run('productFiles.openFile', async () => {
        await requireWorkspace();
        if (!externalApps) throw unavailable('open file');
        const file = await uow.run(async (repos) => {
          const found = await repos.productFiles.getFile(fileId);
          if (found === null) throw notFound('product_file_file', fileId);
          return found;
        });
        if (!(await exists(file.reference.storageKey))) throw new AppErrorException(appError('FILE_NOT_FOUND', 'file not found', { name: file.reference.displayName }));
        await externalApps.openFile(file.reference.storageKey);
        return null;
      }),

    unlinkFile: (fileId) =>
      run('productFiles.unlinkFile', () =>
        uow.run(async (repos) => {
          const file = await repos.productFiles.getFile(fileId);
          if (file === null) throw notFound('product_file_file', fileId);
          await repos.productFiles.deleteFile(fileId);
          await dropIfUnused(repos, file.fileReferenceId);
          logger.info('product file document unlinked', { fileId });
          return null;
        }),
      ),
  };
};
