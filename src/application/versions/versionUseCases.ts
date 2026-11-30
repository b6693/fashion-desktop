import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { clipboardTable } from '../../domain/export/clipboard';
import { buildExportTable, isEmptyExport, safeFileName } from '../../domain/export/exportTable';
import { unsupportedPdfText, writePdf } from '../../domain/export/pdf';
import { writeXlsx } from '../../domain/export/xlsx';
import { buildSnapshot } from '../../domain/versions/buildSnapshot';
import { nextVersionNumber, validateVersionInput, type MeasurementVersion, type VersionValue } from '../../domain/versions/Version';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { VersionSummary } from '../../ports/repositories/VersionRepository';
import type { ClipboardService } from '../../ports/services/ClipboardService';
import type { Clock } from '../../ports/services/Clock';
import type { ExportService } from '../../ports/services/ExportService';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { VersionDetail, VersionUseCases } from '../UseCases';
import { createRunner, notFound, ruleViolation, validationFailed } from '../common/useCaseRunner';

// Versions (BR-13; docs/02-ui-spec.md §8.8): a frozen snapshot of the working table, created in one
// transaction (D-14 numbering, D-27 completeness, D-05 marks) and exported to a file (D-11).

export interface VersionDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  /** Absent where the runtime cannot save files – export then fails with CAPABILITY_UNAVAILABLE. */
  readonly exportService?: ExportService;
  /** Absent where the runtime has no clipboard – copying then fails with CAPABILITY_UNAVAILABLE (D-43). */
  readonly clipboardService?: ClipboardService;
}

const requireVersion = async (repos: Repositories, id: string): Promise<VersionSummary> => {
  const version = await repos.versions.get(id);
  if (version === null) throw notFound('version', id);
  return version;
};

const toVersion = (v: VersionSummary): MeasurementVersion => ({
  id: v.id,
  modelId: v.modelId,
  versionNumber: v.versionNumber,
  status: v.status,
  notes: v.notes,
  baseSizeId: v.baseSizeId,
  baseSizeLabel: v.baseSizeLabel,
  modelNameSnapshot: v.modelNameSnapshot,
  createdAt: v.createdAt,
  updatedAt: v.updatedAt,
});

/** Columns and rows of a version from its own copies – never from the current model (BR-13). */
const toDetail = (version: VersionSummary, values: readonly VersionValue[]): VersionDetail => {
  const sizes = [...new Map(values.map((v) => [v.sizeId, v])).values()].sort((a, b) => a.sizeSortOrder - b.sizeSortOrder);
  const parameters = [...new Map(values.map((v) => [v.sourceModelParameterId, v])).values()].sort(
    (a, b) => a.parameterSortOrder - b.parameterSortOrder,
  );
  return {
    version,
    sizes: sizes.map((s) => ({ sizeId: s.sizeId, label: s.sizeLabel })),
    parameters: parameters.map((p) => ({ id: p.sourceModelParameterId, letter: p.letter, name: p.parameterName })),
    values,
  };
};

export const makeVersionUseCases = ({ uow, clock, ids, logger, exportService, clipboardService }: VersionDeps): VersionUseCases => {
  const run = createRunner(logger);

  return {
    list: (modelId) =>
      run('versions.list', () =>
        uow.run(async (repos) => {
          if ((await repos.models.get(modelId)) === null) throw notFound('model', modelId);
          return repos.versions.listByModel(modelId);
        }),
      ),

    get: (id) =>
      run('versions.get', () =>
        uow.run(async (repos) => {
          const version = await requireVersion(repos, id);
          return toDetail(version, await repos.versions.listValues(id));
        }),
      ),

    create: (modelId, input) =>
      run('versions.create', () =>
        uow.run(async (repos) => {
          const model = await repos.models.get(modelId);
          if (model === null) throw notFound('model', modelId);
          const errors: FieldErrors = {};
          const fields = validateVersionInput(input, errors);
          if (hasErrors(errors)) throw validationFailed(errors);
          if (model.baseSizeId === null || model.baseSizeLabel === null) throw ruleViolation('version_no_base_size');

          const activeSizes = (await repos.modelSizes.listByModel(modelId)).filter((s) => s.isActive);
          const parameters = await repos.parameters.listByModel(modelId);
          const snapshot = buildSnapshot({
            parameters,
            sizes: activeSizes.map((s) => ({ sizeId: s.sizeId, modelSizeId: s.id, label: s.label, sortOrder: s.sortOrder })),
            cells: await repos.workingTable.listByModel(modelId),
          });
          if (!snapshot.ok) {
            // D-27: a version goes to the factory, so it must be complete.
            if (snapshot.reason === 'empty') throw ruleViolation('version_table_empty');
            throw new AppErrorException(
              appError('VALIDATION_FAILED', 'version_table_incomplete', { reason: 'version_table_incomplete', count: snapshot.missing }),
            );
          }

          const now = clock.now();
          const version: MeasurementVersion = {
            id: ids.newId(),
            modelId: model.id,
            versionNumber: nextVersionNumber(await repos.versions.highestNumber(modelId)),
            status: fields.status,
            notes: fields.notes,
            baseSizeId: model.baseSizeId,
            baseSizeLabel: model.baseSizeLabel,
            modelNameSnapshot: model.name,
            createdAt: now,
            updatedAt: now,
          };
          await repos.versions.insert(version);
          await repos.versions.insertValues(snapshot.values.map((v) => ({ ...v, id: ids.newId(), versionId: version.id as Uuid, createdAt: now })));
          // D-05: the marks of this round went into the version; the working table starts the next round clean.
          const cleared = await repos.workingTable.clearCorrections(modelId, now);
          logger.info('version created', { modelId, versionId: version.id, versionNumber: version.versionNumber, values: snapshot.values.length, cleared });
          return version;
        }),
      ),

    update: (id, input) =>
      run('versions.update', () =>
        uow.run(async (repos) => {
          const current = await requireVersion(repos, id);
          const errors: FieldErrors = {};
          const fields = validateVersionInput(input, errors);
          if (hasErrors(errors)) throw validationFailed(errors);
          const updated: MeasurementVersion = { ...toVersion(current), ...fields, updatedAt: clock.now() };
          await repos.versions.update(updated);
          logger.info('version updated', { versionId: id, status: fields.status });
          return updated;
        }),
      ),

    export: (id, request) =>
      run('versions.export', async () => {
        if (!exportService) throw new AppErrorException(appError('CAPABILITY_UNAVAILABLE', 'export is not available'));
        const { version, values } = await uow.run(async (repos) => ({
          version: await requireVersion(repos, id),
          values: await repos.versions.listValues(id),
        }));
        const table = buildExportTable(values, version.baseSizeId, request.kind);
        if (isEmptyExport(table)) throw ruleViolation('version_table_empty');
        if (request.format === 'pdf') {
          const unsupported = unsupportedPdfText(table);
          if (unsupported !== null) {
            throw new AppErrorException(appError('VALIDATION_FAILED', 'export_text_unsupported', { reason: 'export_text_unsupported', text: unsupported }));
          }
        }
        const content = request.format === 'pdf' ? writePdf(table) : writeXlsx(table);
        // The file is written outside the database transaction (.claude/rules/database.md).
        const saved = await exportService.saveFile(safeFileName(request.fileName), request.format, content);
        logger.info(saved ? 'version exported' : 'version export cancelled', { versionId: id, kind: request.kind, format: request.format });
        return { saved };
      }),

    copyTable: (id, kind) =>
      run('versions.copyTable', async () => {
        if (!clipboardService) throw new AppErrorException(appError('CAPABILITY_UNAVAILABLE', 'clipboard is not available'));
        const { version, values } = await uow.run(async (repos) => ({
          version: await requireVersion(repos, id),
          values: await repos.versions.listValues(id),
        }));
        const table = buildExportTable(values, version.baseSizeId, kind);
        if (isEmptyExport(table)) throw ruleViolation('table_copy_empty');
        await clipboardService.write(clipboardTable(table));
        logger.info('version table copied', { versionId: id, kind });
        return null;
      }),
  };
};
