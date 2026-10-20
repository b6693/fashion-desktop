import { useState, type FormEvent } from 'react';
import type { Model } from '../../../domain/models/Model';
import type { Result } from '../../../shared/Result';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useSubmit } from '../../lib/useSubmit';
import { ModelDetailsFields, type ModelFormValues } from './ModelDetailsFields';

/** Edit form for model details (docs/02-ui-spec.md §8.1). New models use the wizard (pages/NewModel). */
export const ModelForm = ({
  initial,
  submitLabel,
  onSubmit,
  onSaved,
  onCancel,
}: {
  initial: ModelFormValues;
  submitLabel: string;
  onSubmit: (values: ModelFormValues) => Promise<Result<Model>>;
  onSaved: (model: Model) => void;
  onCancel?: () => void;
}) => {
  const { submitting, error, submit } = useSubmit();
  const [values, setValues] = useState(initial);
  const errors = fieldErrorMessages(error, { modelNumber: he.duplicateMessages.modelNumber });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await submit(() => onSubmit(values));
    if (result?.ok) onSaved(result.value);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="model-form">
      <ModelDetailsFields values={values} onChange={setValues} errors={errors} clientEditable={false} />
      {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
      <div className="form-actions">
        <button type="submit" className="button" disabled={submitting}>
          {submitting ? he.app.saving : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            {he.app.cancel}
          </button>
        )}
      </div>
    </form>
  );
};
