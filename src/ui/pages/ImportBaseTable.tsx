import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { BaseTablePreview, ImportTarget } from '../../application/UseCases';
import { deriveGrading } from '../../domain/import/deriveGrading';
import { ActionError } from '../components/StatusViews';
import { useToast } from '../components/Toast';
import { ImportMasterFields, type ImportMasterValues } from '../features/import/ImportMasterFields';
import { ImportParametersTable } from '../features/import/ImportParametersTable';
import { ImportSizesPanel } from '../features/import/ImportSizesPanel';
import { ImportTargetStep } from '../features/import/ImportTargetStep';
import { initialChoices, toImportChoices, type PreviewChoices } from '../features/import/importState';
import { fill } from '../features/labels';
import { emptyModelForm, ModelDetailsFields, type ModelFormValues } from '../features/models/ModelDetailsFields';
import { he } from '../i18n/he';
import { errorMessage } from '../lib/errorMessages';
import { fieldErrorMessages, type FieldErrorMessages } from '../lib/fieldErrors';
import { useSubmit } from '../lib/useSubmit';
import { prepareNewModel } from '../features/files/prepareNewModel';
import { routes } from '../routes';
import { useCapabilities, useUseCases } from '../ServicesProvider';

const t = he.baseTableImport;

// docs/02-ui-spec.md §13: target → file → preview → details (BR-23). The target comes first (2026-11-10).
const STEPS = ['target', 'file', 'preview', 'details'] as const;
type Step = (typeof STEPS)[number];

const emptyMaster = (fileName: string): ImportMasterValues => ({
  name: fileName.replace(/\.xlsx$/i, ''),
  modelTypeId: '',
  categoryId: '',
  status: 'active',
  notes: fill(t.defaultNotes, { name: fileName }),
  setChoice: 'new',
  sizeSetId: '',
  newSizeSetName: fill(t.newSetName, { name: fileName.replace(/\.xlsx$/i, '') }),
});

/** Checks of the preview before moving on; the use case stays the authority. */
const previewErrors = (choices: PreviewChoices): FieldErrorMessages => {
  const errors: Record<string, string> = {};
  if (!choices.baseSizeKey || !choices.sizes[choices.baseSizeKey]) errors['baseSizeKey'] = t.chooseBase;
  if (!Object.values(choices.rows).some((r) => r.included)) errors['parameters'] = t.noParameters;
  return errors;
};

/** Importing a base table from Excel into a master or a model (BR-23). */
export const ImportBaseTablePage = () => {
  const useCases = useUseCases();
  const capabilities = useCapabilities();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const reading = useSubmit();
  const saving = useSubmit();
  const [step, setStep] = useState<Step>('target');
  const [kind, setKind] = useState<ImportTarget['type']>(params.get('kind') === 'model' ? 'model' : 'master');
  const [preview, setPreview] = useState<BaseTablePreview | null>(null);
  const [choices, setChoices] = useState<PreviewChoices | null>(null);
  const [model, setModel] = useState<ModelFormValues>(() => emptyModelForm());
  const [master, setMaster] = useState<ImportMasterValues>(() => emptyMaster(''));
  const [localErrors, setLocalErrors] = useState<FieldErrorMessages>({});

  const errors = { ...fieldErrorMessages(saving.error, { modelNumber: he.duplicateMessages.modelNumber, newSizeSetName: he.duplicateMessages.sizeSet }), ...localErrors };
  const index = STEPS.indexOf(step);

  const readFile = async () => {
    const result = await reading.submit(() => useCases.baseTableImport.readFile());
    if (!result?.ok || result.value === null) return;
    const read = result.value;
    setPreview(read);
    setChoices(initialChoices(read));
    setMaster(emptyMaster(read.fileName));
    setModel((m) => ({ ...m, name: m.name || read.fileName.replace(/\.xlsx$/i, ''), notes: m.notes || fill(t.defaultNotes, { name: read.fileName }) }));
    setStep('preview');
  };

  const next = () => {
    if (step === 'preview' && choices) {
      const found = previewErrors(choices);
      setLocalErrors(found);
      if (Object.keys(found).length > 0) return;
    }
    setLocalErrors({});
    const following = STEPS[index + 1];
    if (following) setStep(following);
  };

  const save = async () => {
    if (!preview || !choices) return;
    const target: ImportTarget =
      kind === 'model'
        ? { type: 'model', model }
        : {
            type: 'master',
            master: {
              name: master.name,
              modelTypeId: master.modelTypeId,
              categoryId: master.categoryId || null,
              status: master.status,
              notes: master.notes,
              sizeSetId: master.setChoice === 'existing' ? master.sizeSetId : null,
              newSizeSetName: master.setChoice === 'new' ? master.newSizeSetName : null,
            },
          };
    const result = await saving.submit(() => useCases.baseTableImport.save({ table: preview.table, choices: toImportChoices(preview.table, choices), target }));
    if (!result) return;
    if (result.ok) {
      const notes = result.value.kind === 'model' ? await prepareNewModel(useCases, result.value.id) : [];
      toast([result.value.kind === 'model' ? t.savedModel : t.savedMaster, ...notes].join(' '));
      navigate(result.value.kind === 'model' ? routes.modelCard(result.value.id) : routes.masterModelCard(result.value.id));
      return;
    }
    // Errors of the preview choices (a parameter name, the base size) belong to the preview step.
    const fields = Object.keys(fieldErrorMessages(result.error));
    if (fields.some((f) => f.includes(':') || f === 'baseSizeKey' || f === 'sizeKeys' || f === 'parameters')) setStep('preview');
  };

  const ruleError = saving.error && Object.keys(fieldErrorMessages(saving.error)).length === 0 ? saving.error : null;
  // An active master needs a method for every parameter; a missing value is not filled in (BR-23, 2026-11-25),
  // so the hint names the sizes without a value and the two ways out.
  const missingSizes =
    ruleError?.details?.['reason'] === 'master_parameters_without_method' && preview && choices
      ? [...new Set(deriveGrading(preview.table, toImportChoices(preview.table, choices)).parameters.flatMap((p) => p.missing))]
      : [];

  return (
    <section>
      <h1>{t.title}</h1>
      <ol className="wizard-steps" aria-label={t.stepsLabel}>
        {STEPS.map((s, i) => (
          <li key={s} className={s === step ? 'wizard-step wizard-step--current' : 'wizard-step'} aria-current={s === step ? 'step' : undefined}>
            <bdi dir="ltr">{i + 1}</bdi>. {t.steps[s]}
          </li>
        ))}
      </ol>
      <div className="model-form import-form">
        <h2>{t.steps[step]}</h2>
        {preview && step !== 'target' && <p className="muted">{fill(t.fileName, { name: preview.fileName })}</p>}

        {step === 'target' && <ImportTargetStep value={kind} onChange={setKind} />}

        {step === 'file' &&
          (capabilities.canImportFile ? (
            <>
              <p className="field-hint">{t.fileHint}</p>
              <button type="button" className="button" onClick={readFile} disabled={reading.submitting}>
                {reading.submitting ? t.reading : t.chooseFile}
              </button>
              {reading.error && (
                <p className="form-error" role="alert">
                  {errorMessage(reading.error)}
                </p>
              )}
            </>
          ) : (
            <p className="notice">{t.unavailable}</p>
          ))}

        {step === 'preview' && preview && choices && (
          <>
            {preview.table.warnings.map((w) => (
              <p key={w.code} className="notice">
                {fill(t.letterColumnsDiffer, { columns: w.columns.join(', ') })}
              </p>
            ))}
            <ImportSizesPanel preview={preview} choices={choices} onChange={setChoices} error={errors['baseSizeKey'] ?? errors['sizeKeys']} />
            <h3>{t.parametersTitle}</h3>
            <ImportParametersTable preview={preview} choices={choices} onChange={setChoices} errors={errors} />
            {errors['parameters'] && (
              <p className="field-error" role="alert">
                {errors['parameters']}
              </p>
            )}
            <p className="field-hint">{t.rangesFallback}</p>
          </>
        )}

        {step === 'details' &&
          (kind === 'model' ? (
            <ModelDetailsFields values={model} onChange={setModel} errors={errors} clientEditable />
          ) : (
            <ImportMasterFields values={master} onChange={setMaster} errors={errors} />
          ))}

        {ruleError && (
          <>
            <p className="form-error" role="alert">
              {ruleError.code === 'VALIDATION_FAILED' ? errorMessage(ruleError) : t.failed}
            </p>
            {missingSizes.length > 0 && <p className="field-hint">{fill(t.missingHint, { sizes: missingSizes.join(', ') })}</p>}
            {ruleError.code !== 'VALIDATION_FAILED' && <ActionError error={ruleError} />}
          </>
        )}

        <div className="form-actions">
          {step === 'details' ? (
            <button type="button" className="button" onClick={save} disabled={saving.submitting}>
              {saving.submitting ? he.app.saving : kind === 'model' ? t.saveModel : t.saveMaster}
            </button>
          ) : (
            step !== 'file' && (
              <button type="button" className="button" onClick={next}>
                {he.wizard.next}
              </button>
            )
          )}
          {index > 0 && (
            <button type="button" className="button button--secondary" onClick={() => setStep(STEPS[index - 1] ?? 'target')}>
              {he.wizard.back}
            </button>
          )}
          <button type="button" className="button button--ghost" onClick={() => navigate(-1)}>
            {he.app.cancel}
          </button>
        </div>
      </div>
    </section>
  );
};
