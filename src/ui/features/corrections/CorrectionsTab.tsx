import { useCallback, useState } from 'react';
import { formatMeasurement } from '../../../domain/grading/precision';
import type { WorkingTableCell } from '../../../domain/workingTable/WorkingTableCell';
import { ActionError, EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { correctionTypeLabel, fill } from '../labels';
import { CorrectionDialog } from './CorrectionDialog';
import { CorrectionIcon, CorrectionLegend } from './CorrectionLegend';

const t = he.corrections;

/**
 * Model card → Corrections tab (docs/02-ui-spec.md §8.9; D-04, D-05): the marks of the current round,
 * read from the working table. Marking a new cell and changing values happen in the working table.
 */
export const CorrectionsTab = ({ modelId }: { modelId: string }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const action = useSubmit();
  const load = useCallback(() => useCases.workingTable.get(modelId), [useCases, modelId]);
  const { state, reload } = useAsyncResult(load);
  const [editing, setEditing] = useState<{ cell: WorkingTableCell; label: string } | null>(null);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const view = state.value;
  const rows = view.parameters.flatMap((p) =>
    view.sizes.flatMap((s) => {
      const cell = view.cells.find((c) => c.modelParameterId === p.id && c.modelSizeId === s.modelSizeId && c.correctionType !== null);
      return cell ? [{ parameter: p, size: s, cell }] : [];
    }),
  );

  const remove = async (cell: WorkingTableCell) => {
    const result = await action.submit(() => useCases.workingTable.clearCorrection(cell.id));
    if (result?.ok) {
      toast(t.removed);
      await reload();
    }
  };

  return (
    <section aria-label={t.title}>
      <p className="field-hint">{t.intro}</p>
      {rows.length === 0 ? (
        <EmptyView message={t.empty} />
      ) : (
        <>
          <CorrectionLegend />
          <table className="table">
            <thead>
              <tr>
                {(['letter', 'parameter', 'size', 'value', 'type', 'note', 'actions'] as const).map((c) => (
                  <th key={c}>{t.columns[c]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ parameter, size, cell }) => (
                <tr key={cell.id}>
                  <td>
                    <bdi dir="ltr">{parameter.letter}</bdi>
                  </td>
                  <td>{parameter.name}</td>
                  <td>
                    <bdi dir="ltr">{size.label}</bdi>
                  </td>
                  <td>
                    <bdi dir="ltr">{formatMeasurement(cell.finalValue)}</bdi>
                  </td>
                  <td className={cell.correctionType ? `cell--${cell.correctionType}` : undefined}>
                    {cell.correctionType && (
                      <>
                        <CorrectionIcon type={cell.correctionType} /> {correctionTypeLabel(cell.correctionType)}
                      </>
                    )}
                  </td>
                  <td>{cell.correctionNote ?? he.app.none}</td>
                  <td>
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => setEditing({ cell, label: fill(he.workingTable.cellLabel, { letter: parameter.letter, size: size.label }) })}
                    >
                      {he.app.edit}
                    </button>
                    <button type="button" className="button button--ghost button--small" onClick={() => void remove(cell)} disabled={action.submitting}>
                      {t.remove}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <ActionError error={action.error} />
      {editing && (
        <CorrectionDialog
          cell={editing.cell}
          cellLabel={editing.label}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            toast(message);
            void reload();
          }}
        />
      )}
    </section>
  );
};
