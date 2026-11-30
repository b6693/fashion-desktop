import { useCallback, useState, type FormEvent } from 'react';
import type { ModelParameter } from '../../../domain/parameters/ModelParameter';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { ActionError, ErrorView, LoadingView } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { decimalText, parseDecimal } from '../../lib/numbers';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { IntegrityPanel } from './IntegrityPanel';

const t = he.baseValues;

/** Model card → Base size tab (docs/02-ui-spec.md §8.5): base values of all parameters, saved together. */
export const BaseValuesTab = ({ model }: { model: ModelSummary }) => {
  const useCases = useUseCases();
  const load = useCallback(() => useCases.parameters.list(model.id), [useCases, model.id]);
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  if (model.baseSizeId === null) return <p className="notice">{t.noBaseSize}</p>;
  if (state.value.length === 0) return <p className="notice">{t.noParameters}</p>;
  return <BaseValuesForm model={model} parameters={state.value} onSaved={() => void reload()} />;
};

const BaseValuesForm = ({ model, parameters, onSaved }: { model: ModelSummary; parameters: readonly ModelParameter[]; onSaved: () => void }) => {
  const useCases = useUseCases();
  const toast = useToast();
  const { submitting, error, submit } = useSubmit();
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(parameters.map((p) => [p.id, decimalText(p.baseValue)])));
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const serverErrors = fieldErrorMessages(error);
  const missing = parameters.filter((p) => (texts[p.id] ?? '').trim() === '').length;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    const values = parameters.map((p) => {
      const parsed = parseDecimal(texts[p.id] ?? '');
      if (parsed === 'invalid') found[p.id] = he.fieldErrors.invalid_number;
      return { parameterId: p.id, baseValue: parsed === 'invalid' ? null : parsed };
    });
    setLocalErrors(found);
    if (Object.keys(found).length > 0) return;
    const result = await submit(() => useCases.parameters.saveBaseValues(model.id, values));
    if (result?.ok) {
      toast(t.saved);
      onSaved();
    }
  };

  return (
    <section aria-label={t.title}>
      <h2>{fill(t.heading, { label: model.baseSizeLabel ?? '' })}</h2>
      <form className="base-values-form" onSubmit={onSubmit} noValidate>
        <table className="table table--fit">
          <thead>
            <tr>
              <th>{t.columns.letter}</th>
              <th className="table-name-col">{t.columns.name}</th>
              <th>{t.columns.value}</th>
            </tr>
          </thead>
          <tbody>
            {parameters.map((p) => {
              const fieldError = localErrors[p.id] ?? serverErrors[`baseValues.${p.id}`];
              const empty = (texts[p.id] ?? '').trim() === '';
              return (
                <tr key={p.id}>
                  <td>
                    <bdi dir="ltr" className="parameter-letter">
                      {p.letter}
                    </bdi>
                  </td>
                  <td>{p.name}</td>
                  <td>
                    <input
                      className="number-input"
                      dir="ltr"
                      inputMode="decimal"
                      aria-label={`${p.letter} – ${p.name}`}
                      aria-invalid={fieldError ? true : undefined}
                      value={texts[p.id] ?? ''}
                      onChange={(e) => setTexts((current) => ({ ...current, [p.id]: e.target.value }))}
                    />
                    {empty && <span className="badge badge--warning">{t.missingMark}</span>}
                    {fieldError && <p className="field-error">{fieldError}</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {missing > 0 && <p className="notice">{fill(t.missingCount, { count: missing })}</p>}
        <p className="muted">{t.displayHint}</p>
        {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
        <div className="form-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : he.app.save}
          </button>
        </div>
      </form>
      <IntegrityPanel modelId={model.id} />
    </section>
  );
};
