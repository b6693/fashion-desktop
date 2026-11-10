import { useCallback, useState, type FormEvent } from 'react';
import type { MasterStatus } from '../../../domain/masterModels/MasterModel';
import type { MasterModelSummary } from '../../../ports/repositories/MasterModelRepository';
import type { ModelSummary } from '../../../ports/repositories/ModelRepository';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill, masterStatusOptions } from '../labels';

const t = he.saveAsMaster;
const f = he.masterModels.fields;

/** The latest version of every family – the targets of "new version of an existing master". */
const latestOfFamilies = (masters: readonly MasterModelSummary[]): MasterModelSummary[] => {
  const latest = new Map<string, MasterModelSummary>();
  for (const m of masters) if ((latest.get(m.familyId)?.versionNumber ?? 0) < m.versionNumber) latest.set(m.familyId, m);
  return [...latest.values()];
};

/**
 * "Save as master" from the model card (docs/02-ui-spec.md §9, BR-04, BR-05): a new master or a new
 * version of an existing one (D-17). The version number is automatic (D-14). Size set: an existing set
 * that includes the base size, or a new set made of the model's active sizes (D-20).
 */
export const SaveAsMasterDialog = ({ model, onClose, onSaved }: { model: ModelSummary; onClose: () => void; onSaved: (message: string) => void }) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const load = useCallback(
    () =>
      loadAll({
        masters: useCases.masterModels.list(),
        sets: useCases.sizeSets.list(),
        types: useCases.modelTypes.list(),
        categories: useCases.modelCategories.list(),
      }),
    [useCases],
  );
  const { state, reload } = useAsyncResult(load);
  const [mode, setMode] = useState<'new' | 'version'>('new');
  const [familyId, setFamilyId] = useState('');
  const [name, setName] = useState(model.name);
  const [modelTypeId, setModelTypeId] = useState<string>(model.modelTypeId);
  const [categoryId, setCategoryId] = useState<string>(model.categoryId ?? '');
  const [status, setStatus] = useState<MasterStatus>('active');
  const [notes, setNotes] = useState('');
  const [setChoice, setSetChoice] = useState<'existing' | 'new'>(model.initialSizeSetId ? 'existing' : 'new');
  const [sizeSetId, setSizeSetId] = useState<string>(model.initialSizeSetId ?? '');
  const [newSizeSetName, setNewSizeSetName] = useState(model.name);

  const errors = fieldErrorMessages(error, { newSizeSetName: he.duplicateMessages.sizeSet });
  const setError = error?.details?.['sizeSetId'] === 'base_not_in_sizes' ? t.setWithoutBase : errors['sizeSetId'];
  const ruleError = error && Object.keys(errors).length === 0 ? errorMessage(error) : null;

  if (state.status !== 'success') {
    return (
      <Dialog title={t.title} onClose={onClose}>
        {state.status === 'loading' ? <LoadingView /> : <ErrorView error={state.error} onRetry={reload} />}
      </Dialog>
    );
  }
  const { masters, sets, types, categories } = state.value;
  const families = latestOfFamilies(masters);

  const chooseFamily = (id: string) => {
    setFamilyId(id);
    const latest = families.find((m) => m.familyId === id);
    if (!latest) return;
    setName(latest.name);
    setModelTypeId(latest.modelTypeId);
    setCategoryId(latest.categoryId ?? '');
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await submit(() =>
      useCases.masterModels.saveFromModel({
        modelId: model.id,
        familyId: mode === 'version' ? familyId : null,
        name,
        modelTypeId,
        categoryId: categoryId || null,
        status,
        notes,
        sizeSetId: setChoice === 'existing' ? sizeSetId : null,
        newSizeSetName: setChoice === 'new' ? newSizeSetName : null,
      }),
    );
    if (!result?.ok) return;
    onSaved(result.value.versionNumber === 1 ? t.saved : fill(t.savedVersion, { number: result.value.versionNumber }));
  };

  return (
    <Dialog title={t.title} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <fieldset className="fieldset">
          <legend>{t.modeLegend}</legend>
          {(['new', 'version'] as const).map((m) => (
            <label key={m} className="checkbox">
              <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} disabled={m === 'version' && families.length === 0} />
              {t.modes[m]}
            </label>
          ))}
          {families.length === 0 && <p className="field-hint">{t.noFamilies}</p>}
        </fieldset>
        {mode === 'version' && (
          <SelectField
            label={t.family}
            required
            value={familyId}
            onChange={chooseFamily}
            options={families.map((m) => ({ value: m.familyId, label: fill(t.familyOption, { name: m.name, number: m.versionNumber }) }))}
            placeholder={t.chooseFamily}
            error={errors['familyId']}
          />
        )}
        <TextField label={f.name} required value={name} onChange={setName} error={errors['name']} />
        <SelectField
          label={f.type}
          required
          value={modelTypeId}
          onChange={setModelTypeId}
          options={types.map((type) => ({ value: type.id, label: type.name }))}
          placeholder={he.models.chooseType}
          error={errors['modelTypeId']}
        />
        <SelectField
          label={f.category}
          value={categoryId}
          onChange={setCategoryId}
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
          placeholder={he.models.noCategory}
          error={errors['categoryId']}
        />
        <SelectField
          label={f.status}
          required
          value={status}
          onChange={(value) => setStatus(value as MasterStatus)}
          options={masterStatusOptions}
          hint={t.activeHint}
          error={errors['status']}
        />
        <fieldset className="fieldset">
          <legend>{t.sizeSetLegend}</legend>
          <label className="checkbox">
            <input type="radio" name="sizeSetMode" checked={setChoice === 'existing'} onChange={() => setSetChoice('existing')} />
            {t.existingSet}
          </label>
          <label className="checkbox">
            <input type="radio" name="sizeSetMode" checked={setChoice === 'new'} onChange={() => setSetChoice('new')} />
            {t.newSet}
          </label>
          {setChoice === 'existing' ? (
            <SelectField
              label={t.existingSet}
              required
              value={sizeSetId}
              onChange={setSizeSetId}
              options={sets.map((s) => ({ value: s.id, label: s.name }))}
              placeholder={t.chooseSet}
              error={setError}
            />
          ) : (
            <TextField label={t.newSetName} required value={newSizeSetName} onChange={setNewSizeSetName} error={errors['newSizeSetName']} />
          )}
        </fieldset>
        <TextAreaField label={f.notes} value={notes} onChange={setNotes} error={errors['notes']} />
        <p className="field-hint">{t.versionHint}</p>
        {ruleError && (
          <p className="form-error" role="alert">
            {ruleError}
          </p>
        )}
        <div className="dialog-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : t.save}
          </button>
          <button type="button" className="button button--secondary" onClick={onClose}>
            {he.app.cancel}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
