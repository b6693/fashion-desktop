import { useCallback, useState } from 'react';
import { EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { GradingRuleEditor } from './GradingRuleEditor';
import { IntegrityPanel } from './IntegrityPanel';
import { gradingProblems, gradingStatus, methodLabel, parameterRuleSummary } from './gradingMessages';

const t = he.grading;

/**
 * Model card → Grading rules tab (docs/02-ui-spec.md §8.6): every parameter with its method, rule and state.
 * "Define rule" opens the editor as a dialog at the top of the screen – no scrolling down (2026-12-22).
 */
export const GradingRulesTab = ({ modelId }: { modelId: string }) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.gradingRules.overview(modelId), [useCases, modelId]);
  const { state, reload, refresh } = useAsyncResult(load);
  const [editingId, setEditingId] = useState<string | null>(null);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const overview = state.value;
  if (overview.parameters.length === 0) return <EmptyView message={t.noParameters} />;
  const editing = overview.parameters.find((g) => g.parameter.id === editingId) ?? null;

  return (
    <section aria-label={t.title}>
      {overview.activeSizes.length === 0 && <p className="notice">{t.noSizes}</p>}
      <table className="table">
        <thead>
          <tr>
            <th>{t.columns.letter}</th>
            <th>{t.columns.name}</th>
            <th>{t.columns.method}</th>
            <th>{t.columns.summary}</th>
            <th>{t.columns.status}</th>
            <th>
              <span className="visually-hidden">{t.edit}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {overview.parameters.map((g) => {
            const p = g.parameter;
            const status = gradingStatus(g);
            return (
              <tr key={p.id} className={p.id === editingId ? 'row--selected' : undefined}>
                <td>
                  <bdi dir="ltr" className="parameter-letter">
                    {p.letter}
                  </bdi>
                </td>
                <td>{p.name}</td>
                <td>{methodLabel(p.gradingMethod)}</td>
                <td>
                  <bdi dir="ltr">{parameterRuleSummary(g, overview)}</bdi>
                </td>
                <td>
                  <span className={`badge badge--${status}`} title={gradingProblems(g) || undefined}>
                    {t.status[status]}
                  </span>
                </td>
                <td>
                  <button type="button" className="button button--ghost button--small" onClick={() => setEditingId(p.id)}>
                    {t.edit}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {editing && (
        <GradingRuleEditor
          key={editing.parameter.id}
          overview={overview}
          grading={editing}
          // The table behind the dialog is re-read in place: the dialog stays open and shows the saved warnings.
          onSaved={() => void refresh()}
          onClose={() => setEditingId(null)}
        />
      )}
      <IntegrityPanel modelId={modelId} />
    </section>
  );
};
