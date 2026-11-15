import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { SourceDefaults } from '../../application/UseCases';
import type { Result } from '../../shared/Result';
import { ActionError } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { emptyModelForm, ModelDetailsFields, type ModelFormValues } from '../features/models/ModelDetailsFields';
import { emptyWizardSizes, WizardSizesStep, type WizardSizes } from '../features/models/WizardSizesStep';
import { toSourceInput, WizardSourceStep, type WizardSource } from '../features/models/WizardSourceStep';
import { WizardSummary } from '../features/models/WizardSummary';
import { prepareNewModel } from '../features/files/prepareNewModel';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';
import { fieldErrorMessages, type FieldErrorMessages } from '../lib/fieldErrors';
import { useSubmit } from '../lib/useSubmit';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.wizard;

// docs/02-ui-spec.md §7: details → source → sizes → summary ("files" comes in stage 7).
const STEPS = ['details', 'source', 'sizes', 'summary'] as const;
type Step = (typeof STEPS)[number];

const SIZE_FIELDS = new Set(['sizeSetId', 'sizeIds', 'baseSizeId']);

/** Client-side checks before moving on; the use case stays the authority (.claude/rules/frontend.md). */
const stepErrors = (step: Step, details: ModelFormValues, source: WizardSource, sizes: WizardSizes): FieldErrorMessages => {
  const errors: Record<string, string> = {};
  const required = he.fieldErrors.required;
  if (step === 'details') {
    if (!details.clientId) errors['clientId'] = required;
    if (!details.seasonId) errors['seasonId'] = required;
    if (!details.name.trim()) errors['name'] = required;
    if (!details.modelTypeId) errors['modelTypeId'] = required;
  }
  if (step === 'source' && source.type !== 'scratch' && !source.id) errors['sourceId'] = source.type === 'master' ? t.chooseMaster : t.chooseModel;
  if (step === 'sizes') {
    if (sizes.sizeIds.length === 0) errors['sizeIds'] = required;
    else if (!sizes.sizeIds.includes(sizes.baseSizeId)) errors['baseSizeId'] = t.chooseBase;
  }
  return errors;
};

/** The source given in the URL – "create from this master" (§9) or "duplicate" (§6, §8). */
const presetSource = (params: URLSearchParams): WizardSource => {
  const masterId = params.get('masterId');
  const duplicateOf = params.get('duplicateOf');
  if (masterId) return { type: 'master', id: masterId };
  if (duplicateOf) return { type: 'duplicate', id: duplicateOf };
  return { type: 'scratch', id: '' };
};

/** New model wizard – from scratch, from a master or as a duplicate (BR-01 – BR-03, D-20). */
export const NewModelPage = () => {
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { submitting, error, submit } = useSubmit();
  const [step, setStep] = useState<Step>('details');
  const [details, setDetails] = useState(() => emptyModelForm({ clientId: params.get('clientId'), seasonId: params.get('seasonId') }));
  const [source, setSource] = useState<WizardSource>(() => presetSource(params));
  const [defaults, setDefaults] = useState<SourceDefaults | null>(null);
  const [describeError, setDescribeError] = useState<string | null>(null);
  const [sizes, setSizes] = useState<WizardSizes>(emptyWizardSizes);
  const [localErrors, setLocalErrors] = useState<FieldErrorMessages>({});

  const serverErrors = fieldErrorMessages(error, { modelNumber: he.duplicateMessages.modelNumber });
  const errors = { ...serverErrors, ...localErrors };
  const index = STEPS.indexOf(step);

  const describe = useCallback(
    async (chosen: WizardSource): Promise<Result<SourceDefaults> | null> => {
      const input = toSourceInput(chosen);
      return input.type === 'scratch' ? null : useCases.models.describeSource(input);
    },
    [useCases],
  );

  /** A chosen source proposes sizes, base size, type and category (all editable). */
  const applyDefaults = useCallback((result: Result<SourceDefaults> | null) => {
    if (result === null) return;
    if (!result.ok) {
      setDescribeError(errorMessage(result.error));
      return;
    }
    const found = result.value;
    setDefaults(found);
    setSizes({ sizeSetId: found.sizeSetId ?? '', sizeIds: found.sizeIds, baseSizeId: found.baseSizeId ?? '' });
    setDetails((d) => ({ ...d, modelTypeId: d.modelTypeId || found.modelTypeId, categoryId: d.categoryId || (found.categoryId ?? '') }));
  }, []);

  const chooseSource = (chosen: WizardSource) => {
    setSource(chosen);
    setDefaults(null);
    setDescribeError(null);
    if (chosen.id) void describe(chosen).then(applyDefaults);
  };

  // A source from the URL is described once, so step 1 already shows its type and category.
  const [preset] = useState(source);
  useEffect(() => {
    let active = true;
    if (preset.id) {
      void describe(preset).then((result) => {
        if (active) applyDefaults(result);
      });
    }
    return () => {
      active = false;
    };
  }, [preset, describe, applyDefaults]);

  const next = () => {
    const found = stepErrors(step, details, source, sizes);
    setLocalErrors(found);
    const following = STEPS[index + 1];
    if (Object.keys(found).length === 0 && following) setStep(following);
  };

  const create = async () => {
    const result = await submit(() =>
      useCases.models.create({
        ...details,
        sizeSetId: sizes.sizeSetId || null,
        sizeIds: sizes.sizeIds,
        baseSizeId: sizes.baseSizeId,
        source: toSourceInput(source),
      }),
    );
    if (result === null) return;
    if (result.ok) {
      const notes = await prepareNewModel(useCases, result.value.id);
      toast([he.models.created, ...notes].join(' '));
      navigate(routes.modelCard(result.value.id));
      return;
    }
    // Show field errors on the step that owns the field.
    const fields = Object.keys(fieldErrorMessages(result.error));
    if (fields.includes('sourceId')) setStep('source');
    else if (fields.some((field) => !SIZE_FIELDS.has(field))) setStep('details');
    else if (fields.length > 0) setStep('sizes');
  };

  return (
    <section>
      <h1>{he.models.createTitle}</h1>
      <ol className="wizard-steps" aria-label={t.stepsLabel}>
        {STEPS.map((s, i) => (
          <li key={s} className={s === step ? 'wizard-step wizard-step--current' : 'wizard-step'} aria-current={s === step ? 'step' : undefined}>
            <bdi dir="ltr">{i + 1}</bdi>. {t.steps[s]}
          </li>
        ))}
      </ol>
      <div className="model-form">
        <h2>{t.steps[step]}</h2>
        {step === 'details' && <ModelDetailsFields values={details} onChange={setDetails} errors={errors} clientEditable />}
        {step === 'source' && (
          <WizardSourceStep value={source} defaults={defaults} onChange={chooseSource} errors={errors} />
        )}
        {step === 'source' && describeError && (
          <p className="form-error" role="alert">
            {describeError}
          </p>
        )}
        {step === 'sizes' && defaults && <p className="field-hint">{t.sourceDefaultsNotice}</p>}
        {step === 'sizes' && <WizardSizesStep value={sizes} onChange={setSizes} errors={errors} />}
        {step === 'summary' && <WizardSummary details={details} source={source} defaults={defaults} sizes={sizes} />}
        {error && error.code !== 'VALIDATION_FAILED' && (
          <>
            <p className="form-error" role="alert">
              {t.createFailed}
            </p>
            <ActionError error={error} />
          </>
        )}
        <div className="form-actions">
          {step === 'summary' ? (
            <button type="button" className="button" onClick={create} disabled={submitting}>
              {submitting ? he.app.saving : he.models.create}
            </button>
          ) : (
            <button type="button" className="button" onClick={next}>
              {t.next}
            </button>
          )}
          {index > 0 && (
            <button type="button" className="button button--secondary" onClick={() => setStep(STEPS[index - 1] ?? 'details')}>
              {t.back}
            </button>
          )}
          <button type="button" className="button button--ghost" onClick={() => navigate(-1)}>
            {he.app.cancel}
          </button>
        </div>
      </div>
      <p className="muted">{t.laterSteps}</p>
    </section>
  );
};
