import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { ParameterGrading, WorkingTableParameter } from '../../../application/UseCases';
import type { ModelParameter } from '../../../domain/parameters/ModelParameter';
import { ConfirmDialog } from '../../components/Dialog';
import { ActionError } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { GradingRuleEditor } from '../parameters/GradingRuleEditor';
import { ParameterFormDialog } from '../parameters/ParameterFormDialog';
import { gradingProblems, gradingStatus, methodLabel, parameterRuleSummary } from '../parameters/gradingMessages';
import { BaseValueCell } from './BaseValueCell';
import type { GridInfoColumn } from './WorkingTableGrid';

const t = he.workingTable;

type Open = { readonly kind: 'rule' | 'edit' | 'remove'; readonly parameter: ModelParameter } | { readonly kind: 'add' } | null;
type Direction = 'up' | 'down';

/**
 * Every parameter of the model edited from the working table (2026-12-22/23) – a model made from a master often
 * needs many changes: the letter and name (a click on the parameter), the base value (in its column), the grading
 * rule (a click on the rule), removal ("✕", after confirmation – BR-19) and new parameters ("+").
 * `onTableChanged` re-reads the working table after a change that affects its rows or values.
 */
export const useParameterEditing = (modelId: string, onTableChanged: () => Promise<void>) => {
  const useCases = useUseCases();
  const toast = useToast();
  const load = useCallback(() => useCases.gradingRules.overview(modelId), [useCases, modelId]);
  const { state, refresh } = useAsyncResult(load);
  const [open, setOpen] = useState<Open>(null);
  const removal = useSubmit();
  const moving = useSubmit();
  // After a move the row is re-drawn in its new place: the arrow that was pressed gets the focus back, so the
  // keyboard can keep moving the same parameter (the other arrow when it reached the top / bottom).
  const [focusAfterMove, setFocusAfterMove] = useState<{ readonly id: string; readonly direction: Direction } | null>(null);

  useEffect(() => {
    if (focusAfterMove === null) return;
    const arrow = (direction: Direction) => document.querySelector<HTMLButtonElement>(`[data-move="${focusAfterMove.id}:${direction}"]`);
    const pressed = arrow(focusAfterMove.direction);
    (pressed?.disabled ? arrow(focusAfterMove.direction === 'up' ? 'down' : 'up') : pressed)?.focus();
  }, [focusAfterMove]);

  const changed = async (rows: boolean) => {
    await Promise.all([refresh(), rows ? onTableChanged() : Promise.resolve()]);
  };
  const afterForm = (message: string) => {
    setOpen(null);
    toast(message);
    void changed(true);
  };
  /** The order of the rows is the order of the parameters everywhere (versions, export) – BR-19. */
  const move = async (id: string, direction: Direction) => {
    const result = await moving.submit(() => useCases.parameters.move(id, direction));
    if (!result?.ok) return;
    await changed(true);
    // A new object each time, so pressing the same arrow twice focuses again.
    setFocusAfterMove({ id, direction });
  };

  const addButton = (
    <button type="button" className="button button--secondary button--small" onClick={() => setOpen({ kind: 'add' })}>
      {t.addParameter}
    </button>
  );

  const overview = state.status === 'success' ? state.value : null;
  const byId = new Map<string, ParameterGrading>(overview?.parameters.map((g) => [g.parameter.id, g]) ?? []);

  const columns: GridInfoColumn[] =
    overview === null
      ? []
      : [
          {
            key: 'baseValue',
            header: t.baseValueColumn,
            cell: (id) => {
              const g = byId.get(id);
              return g ? <BaseValueCell modelId={modelId} parameter={g.parameter} onSaved={() => void changed(false)} /> : null;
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
                  onClick={() => setOpen({ kind: 'rule', parameter: g.parameter })}
                >
                  <span className="muted">{method}</span>
                  {summary && <bdi dir="ltr">{summary}</bdi>}
                  {status !== 'ok' && <span className={`badge badge--${status}`}>{he.grading.status[status]}</span>}
                </button>
              );
            },
          },
        ];

  /** The parameter cell of a row: a click edits letter and name; ▲▼ change the order; "✕" removes the parameter. */
  const renderParameter =
    overview === null
      ? undefined
      : (row: WorkingTableParameter): ReactNode => {
          const parameter = byId.get(row.id)?.parameter;
          const names = { letter: row.letter, name: row.name };
          const text = (
            <>
              <bdi dir="ltr" className="parameter-letter">
                {row.letter}
              </bdi>{' '}
              {row.name}
            </>
          );
          if (!parameter) return text;
          const index = overview.parameters.findIndex((g) => g.parameter.id === row.id);
          const arrow = (direction: Direction, symbol: string, label: string, disabled: boolean) => (
            <button
              type="button"
              className="button button--ghost button--small row-move"
              data-move={`${row.id}:${direction}`}
              aria-label={fill(label, names)}
              title={fill(label, names)}
              disabled={disabled || moving.submitting}
              onClick={() => void move(row.id, direction)}
            >
              {symbol}
            </button>
          );
          return (
            <span className="parameter-cell">
              <button type="button" className="parameter-button" aria-label={fill(t.editParameter, names)} title={fill(t.editParameter, names)} onClick={() => setOpen({ kind: 'edit', parameter })}>
                {text}
              </button>
              {arrow('up', '▲', t.moveUp, index <= 0)}
              {arrow('down', '▼', t.moveDown, index === -1 || index === overview.parameters.length - 1)}
              <button
                type="button"
                className="button button--ghost button--small row-remove"
                aria-label={fill(t.removeParameter, names)}
                title={fill(t.removeParameter, names)}
                onClick={() => setOpen({ kind: 'remove', parameter })}
              >
                ✕
              </button>
            </span>
          );
        };

  // The rule dialog follows the overview, so it shows the saved warnings after "save".
  const ruleGrading = open?.kind === 'rule' ? byId.get(open.parameter.id) : undefined;
  let dialog: ReactNode = null;
  if (open?.kind === 'rule' && ruleGrading && overview) {
    dialog = (
      <GradingRuleEditor
        key={ruleGrading.parameter.id}
        overview={overview}
        grading={ruleGrading}
        onSaved={() => void refresh()}
        onRecalculated={() => void onTableChanged()}
        onClose={() => setOpen(null)}
      />
    );
  } else if (open?.kind === 'edit' || open?.kind === 'add') {
    dialog = (
      <ParameterFormDialog modelId={modelId} parameter={open.kind === 'edit' ? open.parameter : null} onClose={() => setOpen(null)} onSaved={afterForm} />
    );
  } else if (open?.kind === 'remove') {
    const { parameter } = open;
    dialog = (
      <ConfirmDialog
        title={fill(t.removeTitle, { letter: parameter.letter, name: parameter.name })}
        message={t.removeConfirm}
        confirmLabel={t.removeAction}
        busy={removal.submitting}
        error={removal.error ? errorMessage(removal.error) : null}
        onCancel={() => {
          setOpen(null);
          removal.clearError();
        }}
        onConfirm={async () => {
          const result = await removal.submit(() => useCases.parameters.delete(parameter.id));
          if (result?.ok) afterForm(result.value === 'deleted' ? he.parameters.deleted : he.parameters.removedSoftly);
        }}
      />
    );
  }

  return {
    columns,
    renderParameter,
    addButton,
    dialog,
    moveError: moving.error ? <ActionError error={moving.error} /> : null,
    failed: state.status === 'error',
  };
};
