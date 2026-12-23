import { useCallback, useState } from 'react';
import type { CalculationSummary, WorkingTableView } from '../../../application/UseCases';
import type { CalculationMode } from '../../../domain/workingTable/overrideRules';
import type { WorkingTableCell } from '../../../domain/workingTable/WorkingTableCell';
import type { Result } from '../../../shared/Result';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { formatDateTime } from '../../lib/format';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useStoredFlag } from '../../lib/useStoredFlag';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { CorrectionDialog } from '../corrections/CorrectionDialog';
import { CorrectionLegend } from '../corrections/CorrectionLegend';
import { fill } from '../labels';
import { CreateVersionDialog } from '../versions/CreateVersionDialog';
import { CalculationReport } from './CalculationReport';
import { TableCopy } from '../tableCopy/TableCopy';
import { useParameterEditing } from './useParameterEditing';
import { WorkingTableGrid } from './WorkingTableGrid';

const t = he.workingTable;

/**
 * Model card → Working table tab (docs/02-ui-spec.md §8.7; BR-09–BR-12). Two calculation actions only –
 * "calculate" and "reset and calculate" (D-26); the view reloads after every action. Stage 5: the focused cell
 * can be marked as a correction (BR-14/15), and a version can be created from a complete table (D-27).
 */
export const WorkingTableTab = ({ modelId }: { modelId: string }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const load = useCallback(() => useCases.workingTable.get(modelId), [useCases, modelId]);
  const { state, reload } = useAsyncResult(load);
  const action = useSubmit();
  const [summary, setSummary] = useState<CalculationSummary | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const [creatingVersion, setCreatingVersion] = useState(false);
  // After an action the table is re-read in place, so the grid (and keyboard focus) is not replaced by a loading state.
  const [fresh, setFresh] = useState<WorkingTableView | null>(null);
  const refresh = async () => {
    const result = await useCases.workingTable.get(modelId);
    if (result.ok) setFresh(result.value);
  };
  // Base value, grading rule and editing of every parameter, on its own row (2026-12-22/23); shown by default and
  // the choice is remembered.
  const [editing, setEditing] = useStoredFlag('workingTable.showGrading', true);
  const parameters = useParameterEditing(modelId, refresh);

  const calculate = async (mode: CalculationMode) => {
    const result = await action.submit(() => useCases.workingTable.calculate(modelId, mode));
    setConfirmReset(false);
    if (!result?.ok) return;
    setSummary(result.value);
    if (result.value.blocking.length === 0) {
      toast(mode === 'reset' ? t.resetDone : fill(t.calculated, { updated: result.value.updated, kept: result.value.manualKept }));
    }
    await refresh();
  };

  /** Edits and reverts reload the view; returns whether it succeeded so the grid can close the editor. */
  const change = async (work: () => Promise<Result<WorkingTableCell>>, message: string) => {
    const result = await action.submit(work);
    if (!result?.ok) return false;
    toast(message);
    await refresh();
    return true;
  };

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const view = fresh ?? state.value;
  if (view.parameters.length === 0) {
    return (
      <section aria-label={t.title}>
        <EmptyView message={t.noParameters} />
        {parameters.addButton}
        {parameters.dialog}
      </section>
    );
  }
  if (view.sizes.length === 0) return <EmptyView message={t.noSizes} />;
  const calculatedOnce = view.cells.length > 0;
  const selected = view.cells.find((c) => c.id === selectedId) ?? null;
  const selectedLabel = (() => {
    if (!selected) return '';
    const parameter = view.parameters.find((p) => p.id === selected.modelParameterId);
    const size = view.sizes.find((s) => s.modelSizeId === selected.modelSizeId);
    return fill(t.cellLabel, { letter: parameter?.letter ?? '', size: size?.label ?? '' });
  })();
  const afterDialog = async (message: string) => {
    setMarking(false);
    setCreatingVersion(false);
    toast(message);
    await refresh();
  };
  const grid = (
    <WorkingTableGrid
      view={view}
      busy={action.submitting}
      infoColumns={editing ? parameters.columns : []}
      renderParameter={editing ? parameters.renderParameter : undefined}
      onEdit={(cell, value) => change(() => useCases.workingTable.editCell(cell.id, value), t.edited)}
      onRevert={(cell) => change(() => useCases.workingTable.revertCell(cell.id), t.reverted)}
      onSelect={(cell) => setSelectedId(cell?.id ?? null)}
    />
  );

  return (
    <section aria-label={t.title}>
      <div className="toolbar">
        <button type="button" className="button" onClick={() => calculate('calculate')} disabled={action.submitting}>
          {action.submitting ? t.calculating : t.calculate}
        </button>
        <button type="button" className="button button--secondary" onClick={() => setConfirmReset(true)} disabled={action.submitting || !calculatedOnce}>
          {t.reset}
        </button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setMarking(true)}
          disabled={action.submitting || selected === null}
          title={selected === null ? t.markCorrectionHint : undefined}
        >
          {t.markCorrection}
        </button>
        <button
          type="button"
          className="button button--secondary"
          onClick={() => setCreatingVersion(true)}
          disabled={action.submitting || !calculatedOnce || view.missingCells > 0}
          title={!calculatedOnce || view.missingCells > 0 ? t.createVersionBlocked : undefined}
        >
          {t.createVersion}
        </button>
        {view.lastCalculatedAt && (
          <span className="muted">
            {t.lastCalculated} <bdi dir="ltr">{formatDateTime(view.lastCalculatedAt)}</bdi>
          </span>
        )}
      </div>
      {!confirmReset && <ActionError error={action.error} />}
      {summary && <CalculationReport summary={summary} />}
      {!calculatedOnce && <EmptyView message={t.notCalculated} />}
      {calculatedOnce && view.missingCells > 0 && <p className="notice">{fill(t.notUpToDate, { count: view.missingCells })}</p>}
      <label className="checkbox">
        <input type="checkbox" checked={editing} onChange={(e) => setEditing(e.target.checked)} />
        {t.showGrading}
      </label>
      {editing && parameters.failed && <p className="muted">{t.gradingFailed}</p>}
      {editing && parameters.moveError}
      {/* Before the first calculation the rows are shown only for editing the parameters – there is nothing to copy. */}
      {calculatedOnce ? <TableCopy copy={(kind) => useCases.workingTable.copyTable(modelId, kind)}>{grid}</TableCopy> : editing && grid}
      {editing && (
        <div className="parameter-actions">
          {parameters.addButton}
          <span className="field-hint">{t.parametersHint}</span>
        </div>
      )}
      {calculatedOnce && <CorrectionLegend />}
      {parameters.dialog}
      {marking && selected && (
        <CorrectionDialog cell={selected} cellLabel={selectedLabel} onClose={() => setMarking(false)} onSaved={(message) => void afterDialog(message)} />
      )}
      {creatingVersion && <CreateVersionDialog modelId={modelId} onClose={() => setCreatingVersion(false)} onCreated={(message) => void afterDialog(message)} />}
      {confirmReset && (
        <ConfirmDialog
          title={t.resetTitle}
          message={view.manualCount > 0 ? fill(t.resetConfirm, { count: view.manualCount }) : t.resetConfirmNone}
          confirmLabel={t.reset}
          busy={action.submitting}
          error={action.error ? errorMessage(action.error) : null}
          onCancel={() => {
            setConfirmReset(false);
            action.clearError();
          }}
          onConfirm={() => void calculate('reset')}
        />
      )}
    </section>
  );
};
