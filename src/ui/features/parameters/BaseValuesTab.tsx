import { useCallback, useId, useState, type FormEvent } from 'react';
import type { ModelParameter } from '../../../domain/parameters/ModelParameter';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { ConfirmDialog, Dialog } from '../../components/Dialog';
import { ActionError, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { ExistingRowView, NewRowView } from './BaseTableRows';
import { initialRows, missingValues, newRow, toBaseTableInput, type ExistingRow, type NewRow } from './baseTableState';
import { IntegrityPanel } from './IntegrityPanel';

const t = he.baseValues;

/**
 * Model card → Base size tab (docs/02-ui-spec.md §8.5): the base value of every parameter. Letters can be
 * changed, parameters removed ("✕") or added ("+") – e.g. a model made from a master that needs fewer or more
 * measuring points (2026-12-22). Everything is saved together, in one transaction.
 */
export const BaseValuesTab = ({ model }: { model: ModelSummary }) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.parameters.list(model.id), [useCases, model.id]);
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  if (model.baseSizeId === null) return <p className="notice">{t.noBaseSize}</p>;
  return (
    <section aria-label={t.title}>
      <h2>{fill(t.heading, { label: model.baseSizeLabel ?? '' })}</h2>
      <BaseTableForm modelId={model.id} parameters={state.value} onSaved={() => void reload()} />
      <IntegrityPanel modelId={model.id} />
    </section>
  );
};

const BaseTableForm = ({ modelId, parameters, onSaved }: { modelId: string; parameters: readonly ModelParameter[]; onSaved: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const { submitting, error, submit, clearError } = useSubmit();
  const loadLibrary = useCallback(() => useCases.parameterDictionary.list(), [useCases]);
  const library = useAsyncResult(loadLibrary).state;
  const entries = library.status === 'success' ? library.value : [];
  const listId = useId();
  const [rows, setRows] = useState<readonly ExistingRow[]>(() => initialRows(parameters));
  const [added, setAdded] = useState<readonly NewRow[]>([]);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const errors = { ...fieldErrorMessages(error), ...localErrors };
  const duplicate = error?.details?.['reason'] === 'duplicate_letter' ? error.details : null;
  const removed = rows.filter((r) => r.removed);
  const missing = missingValues(rows, added);

  const changeRow = (id: string, change: Partial<ExistingRow>) => setRows((all) => all.map((r) => (r.parameter.id === id ? { ...r, ...change } : r)));
  const changeNew = (key: string, change: Partial<NewRow>) => setAdded((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)));
  // Indexes of new rows shift: errors keyed by index no longer point at the right row.
  const resetErrors = () => {
    setLocalErrors({});
    clearError();
  };

  const check = () => {
    const prepared = toBaseTableInput(rows, added, entries);
    setLocalErrors(prepared.errors);
    return Object.keys(prepared.errors).length === 0 ? prepared.input : null;
  };

  const save = async (confirmDuplicateLetter: boolean) => {
    setConfirmingRemoval(false);
    const input = check();
    if (input === null) return;
    const result = await submit(() => useCases.parameters.saveBaseTable(modelId, input, { confirmDuplicateLetter }));
    if (result?.ok) {
      toast(result.value.deactivated > 0 ? `${t.saved}. ${t.keptInVersion}` : t.saved);
      onSaved();
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (check() === null) return;
    // Removing deletes the parameter's rules and cells – explicit confirmation first (BR-18, BR-19).
    if (removed.length > 0) setConfirmingRemoval(true);
    else void save(false);
  };

  return (
    <>
      <form className="base-values-form" onSubmit={onSubmit} noValidate>
        {rows.length + added.length === 0 ? (
          <p className="notice">{t.noParameters}</p>
        ) : (
          <table className="table table--fit">
            <thead>
              <tr>
                <th>{t.columns.letter}</th>
                <th className="table-name-col">{t.columns.name}</th>
                <th>{t.columns.value}</th>
                <th>
                  <span className="visually-hidden">{t.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <ExistingRowView key={row.parameter.id} row={row} errors={errors} onChange={(change) => changeRow(row.parameter.id, change)} />
              ))}
              {added.map((row, index) => (
                <NewRowView
                  key={row.key}
                  row={row}
                  index={index}
                  listId={listId}
                  errors={errors}
                  onChange={(change) => changeNew(row.key, change)}
                  onRemove={() => {
                    setAdded((all) => all.filter((r) => r.key !== row.key));
                    resetErrors();
                  }}
                />
              ))}
            </tbody>
          </table>
        )}
        {added.length > 0 && (
          <datalist id={listId}>
            {entries.map((e) => (
              <option key={e.id} value={e.name} />
            ))}
          </datalist>
        )}
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => {
            setAdded((all) => [...all, newRow()]);
            resetErrors();
          }}
        >
          {t.addRow}
        </button>
        {added.length > 0 && entries.length > 0 && <p className="field-hint">{t.newNameHint}</p>}
        {missing > 0 && <p className="notice">{fill(t.missingCount, { count: missing })}</p>}
        <p className="muted">{t.displayHint}</p>
        {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
        <div className="form-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : he.app.save}
          </button>
        </div>
      </form>
      {confirmingRemoval && (
        <ConfirmDialog
          title={t.removeTitle}
          message={fill(t.removeConfirm, { letters: removed.map((r) => r.parameter.letter).join(', ') })}
          confirmLabel={t.removeAndSave}
          busy={submitting}
          error={null}
          onCancel={() => setConfirmingRemoval(false)}
          onConfirm={() => void save(false)}
        />
      )}
      {duplicate && (
        <Dialog title={he.parameters.duplicateLetterTitle} onClose={clearError}>
          <p>{fill(he.parameters.duplicateLetterConfirm, { letter: String(duplicate['letter']), name: String(duplicate['parameterName']) })}</p>
          <div className="dialog-actions">
            <button type="button" className="button" disabled={submitting} onClick={() => void save(true)}>
              {he.parameters.continue}
            </button>
            <button type="button" className="button button--secondary" onClick={clearError}>
              {he.app.cancel}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
};
