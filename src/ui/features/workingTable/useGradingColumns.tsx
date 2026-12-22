import { useCallback, useState } from 'react';
import type { ParameterGrading } from '../../../application/UseCases';
import { formatMeasurement } from '../../../domain/grading/precision';
import { he } from '../../i18n/he';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { GradingRuleEditor } from '../parameters/GradingRuleEditor';
import { gradingProblems, gradingStatus, methodLabel, parameterRuleSummary } from '../parameters/gradingMessages';
import type { GridInfoColumn } from './WorkingTableGrid';

const t = he.workingTable;

/**
 * The base value and the grading rule of every parameter, as columns of the working table – so they are seen
 * while working, on the parameter's own row (2026-12-22). A click on the rule opens the rule editor dialog;
 * "recalculate parameter" there refreshes the table through `onRecalculated`.
 */
export const useGradingColumns = (modelId: string, onRecalculated: () => void) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.gradingRules.overview(modelId), [useCases, modelId]);
  const { state, refresh } = useAsyncResult(load);
  const [editingId, setEditingId] = useState<string | null>(null);

  if (state.status !== 'success') return { columns: [], dialog: null, failed: state.status === 'error' };
  const overview = state.value;
  const byId = new Map<string, ParameterGrading>(overview.parameters.map((g) => [g.parameter.id, g]));

  const columns: GridInfoColumn[] = [
    {
      key: 'baseValue',
      header: t.baseValueColumn,
      cell: (id) => {
        const value = byId.get(id)?.parameter.baseValue ?? null;
        return value === null ? <span className="badge badge--warning">{he.baseValues.missingMark}</span> : <bdi dir="ltr">{formatMeasurement(value)}</bdi>;
      },
    },
    {
      key: 'rule',
      header: t.ruleColumn,
      cell: (id) => {
        const g = byId.get(id);
        if (!g) return null;
        const summary = parameterRuleSummary(g, overview);
        const status = gradingStatus(g);
        const method = methodLabel(g.parameter.gradingMethod);
        return (
          <button
            type="button"
            className="rule-button"
            aria-label={fill(t.editRule, { letter: g.parameter.letter, name: g.parameter.name })}
            title={[`${method}${summary ? `: ${summary}` : ''}`, gradingProblems(g)].filter(Boolean).join('\n')}
            onClick={() => setEditingId(id)}
          >
            <span className="muted">{method}</span>
            {summary && <bdi dir="ltr">{summary}</bdi>}
            {status !== 'ok' && <span className={`badge badge--${status}`}>{he.grading.status[status]}</span>}
          </button>
        );
      },
    },
  ];

  const editing = editingId === null ? undefined : byId.get(editingId);
  const dialog = editing ? (
    <GradingRuleEditor
      key={editing.parameter.id}
      overview={overview}
      grading={editing}
      onSaved={() => void refresh()}
      onRecalculated={onRecalculated}
      onClose={() => setEditingId(null)}
    />
  ) : null;

  return { columns, dialog, failed: false };
};
