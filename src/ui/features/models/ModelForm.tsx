import { useCallback, useState, type FormEvent } from 'react';
import type { Model, ModelStatus } from '../../../domain/models/Model';
import { ok, type Result } from '../../../shared/Result';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { modelStatusOptions } from '../labels';
import { LookupSelect } from './LookupSelect';

const t = he.models;

export interface ModelFormValues {
  readonly clientId: string;
  readonly seasonId: string;
  readonly name: string;
  readonly modelNumber: string;
  readonly modelTypeId: string;
  readonly categoryId: string;
  readonly status: ModelStatus;
  readonly notes: string;
}

export const emptyModelForm = (preset: { clientId?: string | null; seasonId?: string | null } = {}): ModelFormValues => ({
  clientId: preset.clientId ?? '',
  seasonId: preset.seasonId ?? '',
  name: '',
  modelNumber: '',
  modelTypeId: '',
  categoryId: '',
  status: 'draft',
  notes: '',
});

/**
 * Model details form (docs/02-ui-spec.md §7 step 1 and §8.1). In edit mode the client is fixed and
 * only seasons of that client are offered (D-28). Sizes and files come in later stages.
 */
export const ModelForm = ({
  initial,
  clientEditable,
  submitLabel,
  onSubmit,
  onSaved,
  onCancel,
}: {
  initial: ModelFormValues;
  clientEditable: boolean;
  submitLabel: string;
  onSubmit: (values: ModelFormValues) => Promise<Result<Model>>;
  onSaved: (model: Model) => void;
  onCancel?: () => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [values, setValues] = useState(initial);
  const set = <K extends keyof ModelFormValues>(key: K) => (value: ModelFormValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  const loadClients = useCallback(() => useCases.clients.list(), [useCases]);
  const clients = useAsyncResult(loadClients).state;
  const loadSeasons = useCallback(
    () => (values.clientId ? useCases.seasons.listByClient(values.clientId) : Promise.resolve(ok([]))),
    [useCases, values.clientId],
  );
  const seasons = useAsyncResult(loadSeasons).state;

  const errors = fieldErrorMessages(error, { modelNumber: he.duplicateMessages.modelNumber });
  const seasonOptions = seasons.status === 'success' ? seasons.value.map((s) => ({ value: s.id, label: s.name })) : [];

  const onClientChange = (clientId: string) => setValues((v) => ({ ...v, clientId, seasonId: '' }));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await submit(() => onSubmit(values));
    if (result?.ok) onSaved(result.value);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="model-form">
      {clientEditable && (
        <SelectField
          label={t.fields.clientId}
          value={values.clientId}
          onChange={onClientChange}
          options={clients.status === 'success' ? clients.value.map((c) => ({ value: c.id, label: c.name })) : []}
          placeholder={t.chooseClient}
          required
          error={errors['clientId']}
        />
      )}
      <SelectField
        label={t.fields.seasonId}
        value={values.seasonId}
        onChange={set('seasonId')}
        options={seasonOptions}
        placeholder={t.chooseSeason}
        required
        error={errors['seasonId']}
        {...(values.clientId && seasons.status === 'success' && seasonOptions.length === 0 ? { hint: t.noSeasonsForClient } : {})}
      />
      <TextField label={t.fields.name} value={values.name} onChange={set('name')} required error={errors['name']} />
      <TextField label={t.fields.modelNumber} value={values.modelNumber} onChange={set('modelNumber')} ltr error={errors['modelNumber']} />
      <LookupSelect
        kind="modelTypes"
        label={t.fields.modelTypeId}
        addLabel={he.lookups.addType}
        value={values.modelTypeId}
        onChange={set('modelTypeId')}
        placeholder={t.chooseType}
        required
        error={errors['modelTypeId']}
      />
      <LookupSelect
        kind="modelCategories"
        label={t.fields.categoryId}
        addLabel={he.lookups.addCategory}
        value={values.categoryId}
        onChange={set('categoryId')}
        placeholder={t.noCategory}
        error={errors['categoryId']}
      />
      <SelectField
        label={t.fields.status}
        value={values.status}
        onChange={(value) => set('status')(value as ModelStatus)}
        options={modelStatusOptions}
        error={errors['status']}
      />
      <TextAreaField label={t.fields.notes} value={values.notes} onChange={set('notes')} error={errors['notes']} />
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
