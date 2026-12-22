import { useState, type FormEvent } from 'react';
import { GRADING_METHODS, type GradingMethod, type GradingRulesInput } from '../../../domain/grading/rules';
import type { GradingOverview, ParameterGrading } from '../../../application/UseCases';
import { Dialog } from '../../components/Dialog';
import { SelectField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { useToast } from '../../components/Toast';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { decimalText, parseDecimal } from '../../lib/numbers';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';
import { blockingMessage, issueMessage, warningMessage } from './gradingMessages';
import { RangeRowsEditor, type RangeRowState } from './RangeRowsEditor';

const t = he.grading;
const pairKey = (from: string, to: string) => `${from}>${to}`;

// React keys for range rows (rows have no id until saved).
let lastRowKey = 0;
const newKey = () => `row-${(lastRowKey += 1)}`;

/**
 * Method and rules of one parameter (docs/02-ui-spec.md §8.6; BR-08, D-15, D-19), saved together. A dialog at the
 * top of the screen (2026-12-22), opened from the grading rules tab and from the working table.
 */
export const GradingRuleEditor = ({
  overview,
  grading,
  onSaved,
  onRecalculated,
  onClose,
}: {
  overview: GradingOverview;
  grading: ParameterGrading;
  onSaved: () => void;
  /** After "recalculate parameter" changed the working table. */
  onRecalculated?: () => void;
  onClose: () => void;
}) => {
  const useCases = useUseCases();
  const toast = useToast();
  const { submitting, error, submit } = useSubmit();
  const { parameter } = grading;

  const [method, setMethod] = useState<GradingMethod | ''>(parameter.gradingMethod ?? '');
  const [fixedText, setFixedText] = useState(decimalText(parameter.fixedIncrement));
  const [ranges, setRanges] = useState<readonly RangeRowState[]>(() =>
    grading.ranges.map((r) => ({ key: newKey(), fromSizeId: r.fromSizeId, toSizeId: r.toSizeId, incrementText: decimalText(r.increment), notes: r.notes ?? '' })),
  );
  const [manualTexts, setManualTexts] = useState<Record<string, string>>(() =>
    Object.fromEntries(grading.manual.map((r) => [pairKey(r.fromSizeId, r.toSizeId), decimalText(r.increment)])),
  );
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [recalcProblems, setRecalcProblems] = useState<readonly string[]>([]);

  const labelOf = new Map(overview.sizes.map((s) => [s.id, s.label]));
  const current = new Set(overview.transitions.map((tr) => pairKey(tr.from.id, tr.to.id)));
  // D-19: rules of transitions the model no longer has are kept and sent back unchanged.
  const unused = grading.manual.filter((r) => !current.has(pairKey(r.fromSizeId, r.toSizeId)));
  const errors = { ...fieldErrorMessages(error), ...localErrors };

  const parse = (key: string, text: string, found: Record<string, string>) => {
    const value = parseDecimal(text);
    if (value === 'invalid') found[key] = he.fieldErrors.invalid_number;
    return value === 'invalid' ? null : value;
  };

  const recalculate = async () => {
    const result = await submit(() => useCases.workingTable.calculateParameter(parameter.id));
    if (!result?.ok) return;
    onRecalculated?.();
    const failure = result.value.failed[0] ?? null;
    if (result.value.blocking.length === 0 && failure === null) {
      toast(fill(he.workingTable.parameterRecalculated, { updated: result.value.updated, kept: result.value.manualKept }));
    }
    setRecalcProblems([...result.value.blocking.map(blockingMessage), ...(failure ? failure.items.map(issueMessage) : [])]);
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    const input: GradingRulesInput = {
      method: method || null,
      fixedIncrement: parse('fixedIncrement', fixedText, found),
      ranges: ranges.map((r, i) => ({ fromSizeId: r.fromSizeId, toSizeId: r.toSizeId, increment: parse(`ranges.${i}.increment`, r.incrementText, found), notes: r.notes })),
      manual: [
        ...overview.transitions.map((tr, i) => ({
          fromSizeId: tr.from.id,
          toSizeId: tr.to.id,
          increment: parse(`manual.${i}.increment`, manualTexts[pairKey(tr.from.id, tr.to.id)] ?? '', found),
        })),
        ...unused.map((r) => ({ fromSizeId: r.fromSizeId, toSizeId: r.toSizeId, increment: r.increment })),
      ],
    };
    setLocalErrors(found);
    if (Object.keys(found).length > 0) return;
    const result = await submit(() => useCases.gradingRules.save(parameter.id, input));
    if (result?.ok) {
      toast(t.saved);
      onSaved();
    }
  };

  return (
    <Dialog title={fill(t.editorTitle, { letter: parameter.letter, name: parameter.name })} onClose={onClose} wide>
      <form className="grading-editor" onSubmit={onSubmit} noValidate>
        <SelectField
          label={t.method}
          value={method}
          onChange={(value) => setMethod(value as GradingMethod | '')}
          options={GRADING_METHODS.map((m) => ({ value: m, label: t.methods[m] }))}
          placeholder={t.chooseMethod}
          error={errors['method']}
        />
        {parameter.gradingMethod !== null && method !== parameter.gradingMethod && <p className="notice">{t.methodChangeNotice}</p>}

        {method === 'fixed' && (
          <label className="field">
            {t.fixedIncrement}
            <input className="number-input" dir="ltr" inputMode="decimal" value={fixedText} onChange={(e) => setFixedText(e.target.value)} />
            {errors['fixedIncrement'] && <span className="field-error">{errors['fixedIncrement']}</span>}
          </label>
        )}

        {method === 'range' && <RangeRowsEditor rows={ranges} sizes={overview.sizes} errors={errors} onChange={setRanges} newKey={newKey} />}

        {method === 'manual' &&
          (overview.transitions.length === 0 ? (
            <p className="notice">{t.tooFewSizes}</p>
          ) : (
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>{t.manualColumns.transition}</th>
                  <th>{t.manualColumns.increment}</th>
                </tr>
              </thead>
              <tbody>
                {overview.transitions.map((tr, i) => {
                  const key = pairKey(tr.from.id, tr.to.id);
                  const label = `${tr.from.label}→${tr.to.label}`;
                  return (
                    <tr key={key}>
                      <td>
                        <bdi dir="ltr">{label}</bdi>
                      </td>
                      <td>
                        <input
                          className="number-input"
                          dir="ltr"
                          inputMode="decimal"
                          aria-label={`${t.manualColumns.increment} ${label}`}
                          value={manualTexts[key] ?? ''}
                          onChange={(e) => setManualTexts((texts) => ({ ...texts, [key]: e.target.value }))}
                        />
                        {errors[`manual.${i}.increment`] && <span className="field-error">{errors[`manual.${i}.increment`]}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}
        {method === 'manual' && errors['manual'] && <p className="field-error">{errors['manual']}</p>}
        {method === 'manual' && unused.length > 0 && (
          <p className="muted">
            {t.unusedRules}{' '}
            {unused.map((r) => (
              <bdi key={r.id} dir="ltr" className="size-chip">
                {`${labelOf.get(r.fromSizeId) ?? '?'}→${labelOf.get(r.toSizeId) ?? '?'}`}
              </bdi>
            ))}
          </p>
        )}

        {/* Saved rules: overlaps, gaps and unused manual rules (D-15, D-19). The tab reloads after saving. */}
        {grading.warnings.length > 0 && (
          <ul className="notice warning-list">
            {grading.warnings.map((w, i) => (
              <li key={i}>{warningMessage(w)}</li>
            ))}
          </ul>
        )}
        {recalcProblems.length > 0 && (
          <ul className="banner banner--fail warning-list" role="alert">
            {recalcProblems.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}
        {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
        <div className="dialog-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : he.app.save}
          </button>
          <button type="button" className="button button--secondary" onClick={() => void recalculate()} disabled={submitting}>
            {he.workingTable.recalculateParameter}
          </button>
          <button type="button" className="button button--secondary" onClick={onClose}>
            {t.closeEditor}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
