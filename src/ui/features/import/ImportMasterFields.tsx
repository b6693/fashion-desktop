import { useCallback } from 'react';
import type { MasterStatus } from '../../../domain/masterModels/MasterModel';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import type { FieldErrorMessages } from '../../lib/fieldErrors';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { masterStatusOptions } from '../labels';

const t = he.saveAsMaster;
const f = he.masterModels.fields;

export interface ImportMasterValues {
  readonly name: string;
  readonly modelTypeId: string;
  readonly categoryId: string;
  readonly status: MasterStatus;
  readonly notes: string;
  readonly setChoice: 'existing' | 'new';
  readonly sizeSetId: string;
  readonly newSizeSetName: string;
}

/** Details of a master created from an imported table – the fields of "save as master" (BR-04, BR-23). */
export const ImportMasterFields = ({
  values,
  onChange,
  errors,
}: {
  values: ImportMasterValues;
  onChange: (values: ImportMasterValues) => void;
  errors: FieldErrorMessages;
}) => {
  const useCases = useUseCases();
  const load = useCallback(
    () => loadAll({ sets: useCases.sizeSets.list(), types: useCases.modelTypes.list(), categories: useCases.modelCategories.list() }),
    [useCases],
  );
  const { state, reload } = useAsyncResult(load);
  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { sets, types, categories } = state.value;
  const set = (patch: Partial<ImportMasterValues>) => onChange({ ...values, ...patch });

  return (
    <>
      <TextField label={f.name} required value={values.name} onChange={(name) => set({ name })} error={errors['name']} />
      <SelectField
        label={f.type}
        required
        value={values.modelTypeId}
        onChange={(modelTypeId) => set({ modelTypeId })}
        options={types.map((type) => ({ value: type.id, label: type.name }))}
        placeholder={he.models.chooseType}
        error={errors['modelTypeId']}
      />
      <SelectField
        label={f.category}
        value={values.categoryId}
        onChange={(categoryId) => set({ categoryId })}
        options={categories.map((c) => ({ value: c.id, label: c.name }))}
        placeholder={he.models.noCategory}
        error={errors['categoryId']}
      />
      <SelectField
        label={f.status}
        required
        value={values.status}
        onChange={(status) => set({ status: status as MasterStatus })}
        options={masterStatusOptions}
        hint={t.activeHint}
        error={errors['status']}
      />
      <fieldset className="fieldset">
        <legend>{t.sizeSetLegend}</legend>
        <label className="checkbox">
          <input type="radio" name="importSetChoice" checked={values.setChoice === 'new'} onChange={() => set({ setChoice: 'new' })} />
          {he.baseTableImport.newSetFromFile}
        </label>
        <label className="checkbox">
          <input type="radio" name="importSetChoice" checked={values.setChoice === 'existing'} onChange={() => set({ setChoice: 'existing' })} />
          {t.existingSet}
        </label>
        {values.setChoice === 'existing' ? (
          <SelectField
            label={t.existingSet}
            required
            value={values.sizeSetId}
            onChange={(sizeSetId) => set({ sizeSetId })}
            options={sets.map((s) => ({ value: s.id, label: s.name }))}
            placeholder={t.chooseSet}
            error={errors['sizeSetId']}
          />
        ) : (
          <TextField label={t.newSetName} required value={values.newSizeSetName} onChange={(newSizeSetName) => set({ newSizeSetName })} error={errors['newSizeSetName']} />
        )}
      </fieldset>
      <TextAreaField label={f.notes} value={values.notes} onChange={(notes) => set({ notes })} error={errors['notes']} />
    </>
  );
};
