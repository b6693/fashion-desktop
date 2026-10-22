import { useCallback, useState } from 'react';
import type { ParameterGrading } from '../../../application/UseCases';
import { EmptyView, ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { GradingRuleEditor } from './GradingRuleEditor';
import { IntegrityPanel } from './IntegrityPanel';
import { issueMessage, methodLabel, ruleSummary, warningMessage } from './gradingMessages';

const t = he.grading;

const statusOf = (g: ParameterGrading): keyof typeof t.status => (g.issues.length > 0 ? 'missing' : g.warnings.length > 0 ? 'warning' : 'ok');

/** Model card → Grading rules tab (docs/02-ui-spec.md §8.6): every parameter with its method, rule and state. */
export const GradingRulesTab = ({ modelId }: { modelId: string }) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.gradingRules.overview(modelId), [useCases, modelId]);
  const { state, reload } = useAsyncResult(load);
  const [editingId, setEditingId] = useState<string | null>(null);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const overview = state.value;
  if (overview.parameters.length === 0) return <EmptyView message={t.noParameters} />;
  const labelOf = (id: string) => overview.sizes.find((s) => s.id === id)?.label ?? '?';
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
            const rows = p.gradingMethod === 'range' ? g.ranges : p.gradingMethod === 'manual' ? g.manual : [];
            const status = statusOf(g);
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
                  <bdi dir="ltr">{ruleSummary(p.gradingMethod, p.fixedIncrement, rows, labelOf, p.gradingMethod === 'manual' ? '→' : '–')}</bdi>
                </td>
                <td>
                  <span className={`badge badge--${status}`} title={[...g.issues.map(issueMessage), ...g.warnings.map(warningMessage)].join('\n') || undefined}>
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
          onSaved={() => void reload()}
          onClose={() => setEditingId(null)}
        />
      )}
      <IntegrityPanel modelId={modelId} />
    </section>
  );
};
