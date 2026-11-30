import { hasErrors, type FieldErrors } from '../../domain/common/validation';
import { validateCorrection } from '../../domain/corrections/Correction';
import { clipboardTable } from '../../domain/export/clipboard';
import { buildGridExportTable, isEmptyExport } from '../../domain/export/exportTable';
import { calculateGrading } from '../../domain/grading/engine';
import { applyCalculation, editValue, revertToComputed, validateCellValue, type CalculationMode } from '../../domain/workingTable/overrideRules';
import type { WorkingTableCell } from '../../domain/workingTable/WorkingTableCell';
import type { ModelParameter } from '../../domain/parameters/ModelParameter';
import { AppErrorException, appError } from '../../shared/AppError';
import type { Uuid } from '../../shared/ids';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { ClipboardService } from '../../ports/services/ClipboardService';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { GradingIssue, GradingWarning } from '../../domain/grading/rules';
import type { CalculationSummary, ParameterProblem, WorkingTableUseCases, WorkingTableView } from '../UseCases';
import { createRunner, notFound, ruleViolation, validationFailed } from '../common/useCaseRunner';
import { loadGradingContext, rulesOf, type GradingContext } from '../parameters/gradingContext';

// The working table (BR-09–BR-12; docs/02-ui-spec.md §8.7). The engine is pure (domain/grading/engine);
// this module reads the model, runs it and writes the cells by the override rules – in one transaction.

export interface WorkingTableDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  /** D-43: absent where the runtime has no clipboard – copying then fails with CAPABILITY_UNAVAILABLE. */
  readonly clipboardService?: ClipboardService;
}

const cellKey = (parameterId: string, modelSizeId: string) => `${parameterId}|${modelSizeId}`;

const toView = (context: GradingContext, cells: readonly WorkingTableCell[]): WorkingTableView => {
  const sizes = context.activeSizes.map((s) => ({ ...s, modelSizeId: context.modelSizeIdOf.get(s.id) ?? '' }));
  const visibleSizes = new Set(sizes.map((s) => s.modelSizeId));
  const parameterIds = new Set(context.parameters.map((p) => p.id as string));
  const visible = cells.filter((c) => visibleSizes.has(c.modelSizeId) && parameterIds.has(c.modelParameterId));
  const times = visible.map((c) => c.calculatedAt).filter((t): t is NonNullable<typeof t> => t !== null);
  return {
    sizes,
    baseSizeId: context.model.baseSizeId,
    parameters: context.parameters.map((p) => ({ id: p.id, letter: p.letter, name: p.name })),
    cells: visible,
    lastCalculatedAt: times.length > 0 ? times.reduce((a, b) => (a > b ? a : b)) : null,
    missingCells: context.parameters.length * sizes.length - visible.length,
    manualCount: visible.filter((c) => c.isManuallyEdited).length,
  };
};

const requireCell = async (repos: Repositories, id: string): Promise<WorkingTableCell> => {
  const cell = await repos.workingTable.get(id);
  if (cell === null) throw notFound('workingTableCell', id);
  return cell;
};

/** D-43: the working table in the export layout – sizes in model order, final values, current marks. */
const exportGridOf = (view: WorkingTableView) => ({
  sizes: view.sizes.map((s) => ({ id: s.modelSizeId, label: s.label })),
  parameters: view.parameters,
  values: view.cells.map((c) => ({ parameterId: c.modelParameterId, sizeId: c.modelSizeId, value: c.finalValue, correctionType: c.correctionType })),
});

export const makeWorkingTableUseCases = ({ uow, clock, ids, logger, clipboardService }: WorkingTableDeps): WorkingTableUseCases => {
  const run = createRunner(logger);

  /** Runs the engine for `parameters` and writes the cells by the override rules (BR-10). */
  const calculateInto = async (
    repos: Repositories,
    context: GradingContext,
    parameters: readonly ModelParameter[],
    mode: CalculationMode,
  ): Promise<CalculationSummary> => {
    const engine = calculateGrading({
      activeSizes: context.activeSizes,
      baseSizeId: context.model.baseSizeId,
      parameters: parameters.map((p) => ({ ...p, ...rulesOf(context, p.id) })),
      sizes: context.sizes,
    });
    const failed: ParameterProblem<GradingIssue>[] = [];
    const warnings: ParameterProblem<GradingWarning>[] = [];
    const counts = { updated: 0, manualKept: 0, manualOverwritten: 0 };
    if (engine.blocking.length > 0) return { blocking: engine.blocking, ...counts, failed, warnings };

    const existing = new Map((await repos.workingTable.listByModel(context.model.id)).map((c) => [cellKey(c.modelParameterId, c.modelSizeId), c]));
    const now = clock.now();
    for (const result of engine.results) {
      const parameter = parameters.find((p) => p.id === result.parameterId);
      if (!parameter) continue;
      const who = { id: parameter.id, letter: parameter.letter, name: parameter.name };
      if (!result.ok) {
        // BR-10: a parameter that fails keeps its cells unchanged.
        failed.push({ ...who, items: result.issues });
        continue;
      }
      if (result.warnings.length > 0) warnings.push({ ...who, items: result.warnings });
      for (const [sizeId, value] of Object.entries(result.values)) {
        const modelSizeId = context.modelSizeIdOf.get(sizeId);
        if (!modelSizeId) continue;
        const current = existing.get(cellKey(parameter.id, modelSizeId)) ?? null;
        const { cell, outcome } = applyCalculation(current, value, mode);
        if (outcome === 'manual_kept') counts.manualKept += 1;
        else counts.updated += 1;
        if (outcome === 'manual_overwritten') counts.manualOverwritten += 1;
        if (current === null) {
          await repos.workingTable.insert({
            id: ids.newId(),
            modelId: context.model.id,
            modelParameterId: parameter.id,
            modelSizeId: modelSizeId as Uuid,
            ...cell,
            correctionType: null,
            correctionNote: null,
            calculatedAt: now,
            createdAt: now,
            updatedAt: now,
          });
        } else {
          await repos.workingTable.update({ ...current, ...cell, calculatedAt: now, updatedAt: now });
        }
      }
    }
    return { blocking: engine.blocking, ...counts, failed, warnings };
  };

  return {
    get: (modelId) =>
      run('workingTable.get', () =>
        uow.run(async (repos) => {
          const context = await loadGradingContext(repos, modelId);
          return toView(context, await repos.workingTable.listByModel(modelId));
        }),
      ),

    calculate: (modelId, mode) =>
      run('workingTable.calculate', () =>
        uow.run(async (repos) => {
          const context = await loadGradingContext(repos, modelId);
          const summary = await calculateInto(repos, context, context.parameters, mode);
          logger.info('working table calculated', {
            modelId,
            mode,
            updated: summary.updated,
            manualKept: summary.manualKept,
            failed: summary.failed.length,
          });
          return summary;
        }),
      ),

    calculateParameter: (parameterId) =>
      run('workingTable.calculateParameter', () =>
        uow.run(async (repos) => {
          const parameter = await repos.parameters.get(parameterId);
          if (parameter === null || parameter.removedAt !== null) throw notFound('parameter', parameterId);
          const context = await loadGradingContext(repos, parameter.modelId);
          const summary = await calculateInto(repos, context, [parameter], 'calculate');
          logger.info('parameter recalculated', { parameterId, updated: summary.updated });
          return summary;
        }),
      ),

    editCell: (cellId, finalValue) =>
      run('workingTable.editCell', () =>
        uow.run(async (repos) => {
          const cell = await requireCell(repos, cellId);
          const problem = validateCellValue(finalValue);
          if (problem !== null) throw validationFailed({ finalValue: problem });
          const updated: WorkingTableCell = { ...cell, ...editValue(cell, finalValue), updatedAt: clock.now() };
          await repos.workingTable.update(updated);
          logger.info('working table cell edited', { cellId });
          return updated;
        }),
      ),

    revertCell: (cellId) =>
      run('workingTable.revertCell', () =>
        uow.run(async (repos) => {
          const cell = await requireCell(repos, cellId);
          const reverted = revertToComputed(cell);
          if (reverted === null) throw ruleViolation('cell_not_calculated');
          const updated: WorkingTableCell = { ...cell, ...reverted, updatedAt: clock.now() };
          await repos.workingTable.update(updated);
          logger.info('working table cell reverted', { cellId });
          return updated;
        }),
      ),

    markCorrection: (cellId, input) =>
      run('workingTable.markCorrection', () =>
        uow.run(async (repos) => {
          const cell = await requireCell(repos, cellId);
          const errors: FieldErrors = {};
          const mark = validateCorrection(input, errors);
          if (hasErrors(errors)) throw validationFailed(errors);
          // D-05: a mark never changes the value – a new value is a manual edit (BR-12).
          const updated: WorkingTableCell = { ...cell, ...mark, updatedAt: clock.now() };
          await repos.workingTable.update(updated);
          logger.info('correction marked', { cellId, correctionType: mark.correctionType });
          return updated;
        }),
      ),

    clearCorrection: (cellId) =>
      run('workingTable.clearCorrection', () =>
        uow.run(async (repos) => {
          const cell = await requireCell(repos, cellId);
          const updated: WorkingTableCell = { ...cell, correctionType: null, correctionNote: null, updatedAt: clock.now() };
          await repos.workingTable.update(updated);
          logger.info('correction cleared', { cellId });
          return updated;
        }),
      ),

    copyTable: (modelId, kind) =>
      run('workingTable.copyTable', async () => {
        if (!clipboardService) throw new AppErrorException(appError('CAPABILITY_UNAVAILABLE', 'clipboard is not available'));
        const view = await uow.run(async (repos) => toView(await loadGradingContext(repos, modelId), await repos.workingTable.listByModel(modelId)));
        const base = view.sizes.find((s) => s.id === view.baseSizeId)?.modelSizeId ?? null;
        const table = buildGridExportTable(exportGridOf(view), base, kind);
        if (view.cells.length === 0 || isEmptyExport(table)) throw ruleViolation('table_copy_empty');
        await clipboardService.write(clipboardTable(table));
        logger.info('working table copied', { modelId, kind });
        return null;
      }),
  };
};
