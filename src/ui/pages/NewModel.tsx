import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ActionError } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { emptyModelForm, ModelDetailsFields, type ModelFormValues } from '../features/models/ModelDetailsFields';
import { emptyWizardSizes, WizardSizesStep, type WizardSizes } from '../features/models/WizardSizesStep';
import { WizardSummary } from '../features/models/WizardSummary';
import { he } from '../i18n/he';
import { fieldErrorMessages, type FieldErrorMessages } from '../lib/fieldErrors';
import { useSubmit } from '../lib/useSubmit';
import { routes } from '../routes';
import { useUseCases } from '../ServicesProvider';

const t = he.wizard;

// docs/02-ui-spec.md §7. Stage 2 steps: details → sizes → summary ("source" and "files" come in stages 6, 7).
const STEPS = ['details', 'sizes', 'summary'] as const;
type Step = (typeof STEPS)[number];

const SIZE_FIELDS = new Set(['sizeSetId', 'sizeIds', 'baseSizeId']);

/** Client-side checks before moving on; the use case stays the authority (.claude/rules/frontend.md). */
const stepErrors = (step: Step, details: ModelFormValues, sizes: WizardSizes): FieldErrorMessages => {
  const errors: Record<string, string> = {};
  const required = he.fieldErrors.required;
  if (step === 'details') {
    if (!details.clientId) errors['clientId'] = required;
    if (!details.seasonId) errors['seasonId'] = required;
    if (!details.name.trim()) errors['name'] = required;
    if (!details.modelTypeId) errors['modelTypeId'] = required;
  }
  if (step === 'sizes') {
    if (sizes.sizeIds.length === 0) errors['sizeIds'] = required;
    else if (!sizes.sizeIds.includes(sizes.baseSizeId)) errors['baseSizeId'] = t.chooseBase;
  }
  return errors;
};

/** New model wizard – from scratch with sizes and a base size (BR-01, D-20). */
export const NewModelPage = () => {
  const useCases = useUseCases();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { submitting, error, submit } = useSubmit();
  const [step, setStep] = useState<Step>('details');
  const [details, setDetails] = useState(() => emptyModelForm({ clientId: params.get('clientId'), seasonId: params.get('seasonId') }));
  const [sizes, setSizes] = useState<WizardSizes>(emptyWizardSizes);
  const [localErrors, setLocalErrors] = useState<FieldErrorMessages>({});

  const serverErrors = fieldErrorMessages(error, { modelNumber: he.duplicateMessages.modelNumber });
  const errors = { ...serverErrors, ...localErrors };
  const index = STEPS.indexOf(step);

  const next = () => {
    const found = stepErrors(step, details, sizes);
    setLocalErrors(found);
    const following = STEPS[index + 1];
    if (Object.keys(found).length === 0 && following) setStep(following);
  };

  const create = async () => {
    const result = await submit(() =>
      useCases.models.create({ ...details, sizeSetId: sizes.sizeSetId || null, sizeIds: sizes.sizeIds, baseSizeId: sizes.baseSizeId }),
    );
    if (result === null) return;
    if (result.ok) {
      toast(he.models.created);
      navigate(routes.modelCard(result.value.id));
      return;
    }
    // Show field errors on the step that owns the field.
    const fields = Object.keys(fieldErrorMessages(result.error));
    if (fields.some((field) => !SIZE_FIELDS.has(field))) setStep('details');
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
        {step === 'sizes' && <WizardSizesStep value={sizes} onChange={setSizes} errors={errors} />}
        {step === 'summary' && <WizardSummary details={details} sizes={sizes} />}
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
