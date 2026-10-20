import { useCallback } from 'react';
import type { ModelStatus } from '../../../domain/models/Model';
import { ok } from '../../../shared/Result';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { he } from '../../i18n/he';
import type { FieldErrorMessages } from '../../lib/fieldErrors';
import { useAsyncResult } from '../../lib/useAsyncResult';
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
 * Model details fields (docs/02-ui-spec.md §7 step 1 and §8.1), shared by the wizard and the edit form.
 * When the client is not editable only seasons of that client are offered (D-28).
 */
export const ModelDetailsFields = ({
  values,
  onChange,
  errors,
  clientEditable,
}: {
  values: ModelFormValues;
  onChange: (values: ModelFormValues) => void;
  errors: FieldErrorMessages;
  clientEditable: boolean;
}) => {
  const useCases = useUseCases();
  const set = <K extends keyof ModelFormValues>(key: K) => (value: ModelFormValues[K]) => onChange({ ...values, [key]: value });

  const loadClients = useCallback(() => useCases.clients.list(), [useCases]);
  const clients = useAsyncResult(loadClients).state;
  const loadSeasons = useCallback(
    () => (values.clientId ? useCases.seasons.listByClient(values.clientId) : Promise.resolve(ok([]))),
    [useCases, values.clientId],
  );
  const seasons = useAsyncResult(loadSeasons).state;
  const seasonOptions = seasons.status === 'success' ? seasons.value.map((s) => ({ value: s.id, label: s.name })) : [];

  return (
    <>
      {clientEditable && (
        <SelectField
          label={t.fields.clientId}
          value={values.clientId}
          onChange={(clientId) => onChange({ ...values, clientId, seasonId: '' })}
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
    </>
  );
};
