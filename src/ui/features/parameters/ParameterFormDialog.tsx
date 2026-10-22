import { useCallback, useState, type FormEvent } from 'react';
import type { ModelParameter, ParameterInput } from '../../../domain/parameters/ModelParameter';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill } from '../labels';

const t = he.parameters;

/**
 * New / edit parameter (docs/02-ui-spec.md §8.4): letter, name from the library or free text, notes.
 * A letter that already exists asks for confirmation [BP §38.10]; a free name can be added to the library.
 */
export const ParameterFormDialog = ({
  modelId,
  parameter,
  onClose,
  onSaved,
}: {
  modelId: string;
  parameter: ModelParameter | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit, clearError } = useSubmit();
  const loadLibrary = useCallback(() => useCases.parameterDictionary.list(), [useCases]);
  const library = useAsyncResult(loadLibrary).state;
  const entries = library.status === 'success' ? library.value : [];

  const [letter, setLetter] = useState(parameter?.letter ?? '');
  const [name, setName] = useState(parameter?.name ?? '');
  const [dictionaryId, setDictionaryId] = useState(parameter?.dictionaryId ?? '');
  const [notes, setNotes] = useState(parameter?.notes ?? '');
  const [addToLibrary, setAddToLibrary] = useState(false);

  const duplicate = error?.details?.['reason'] === 'duplicate_letter' ? error.details : null;
  const errors = fieldErrorMessages(error);
  const nameInLibrary = entries.some((e) => e.name.trim().toLowerCase() === name.trim().toLowerCase());

  const chooseFromLibrary = (id: string) => {
    setDictionaryId(id);
    const entry = entries.find((e) => e.id === id);
    if (entry) setName(entry.name);
  };

  const save = async (confirmDuplicateLetter: boolean) => {
    const input: ParameterInput = { letter, name, dictionaryId: dictionaryId || null, notes };
    const options = { confirmDuplicateLetter };
    const result = await submit(() => (parameter ? useCases.parameters.update(parameter.id, input, options) : useCases.parameters.create(modelId, input, options)));
    if (!result?.ok) return;
    let message: string = parameter ? t.updated : t.added;
    if (addToLibrary && !dictionaryId && !nameInLibrary) {
      const entry = await useCases.parameterDictionary.create({ name });
      if (entry.ok) {
        // Link the new entry; the letter was already accepted.
        await useCases.parameters.update(result.value.id, { ...input, dictionaryId: entry.value.id }, { confirmDuplicateLetter: true });
        message = `${message}. ${t.addedToLibrary}`;
      }
    }
    onSaved(message);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void save(false);
  };

  return (
    <Dialog title={parameter ? t.editParameter : t.newParameter} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <TextField label={t.fields.letter} value={letter} onChange={setLetter} ltr required error={errors['letter']} />
        {entries.length > 0 && (
          <SelectField
            label={t.fields.fromLibrary}
            value={dictionaryId}
            onChange={chooseFromLibrary}
            options={entries.map((e) => ({ value: e.id, label: e.category ? `${e.name} (${e.category})` : e.name }))}
            placeholder={t.freeName}
            error={errors['dictionaryId']}
          />
        )}
        <TextField
          label={t.fields.name}
          value={name}
          onChange={(value) => {
            setName(value);
            // Editing the copied name makes it a free name (the link follows the name – BR-19).
            const entry = entries.find((e) => e.id === dictionaryId);
            if (entry && entry.name !== value) setDictionaryId('');
          }}
          required
          error={errors['name']}
        />
        {!dictionaryId && name.trim() !== '' && !nameInLibrary && (
          <label className="checkbox">
            <input type="checkbox" checked={addToLibrary} onChange={(e) => setAddToLibrary(e.target.checked)} />
            {t.addToLibrary}
          </label>
        )}
        <TextAreaField label={t.fields.notes} value={notes} onChange={setNotes} error={errors['notes']} />
        {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
        <div className="dialog-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : he.app.save}
          </button>
          <button type="button" className="button button--secondary" onClick={onClose}>
            {he.app.cancel}
          </button>
        </div>
      </form>
      {duplicate && (
        <Dialog title={t.duplicateLetterTitle} onClose={clearError}>
          <p>{fill(t.duplicateLetterConfirm, { letter: String(duplicate['letter']), name: String(duplicate['parameterName']) })}</p>
          <div className="dialog-actions">
            <button type="button" className="button" disabled={submitting} onClick={() => void save(true)}>
              {t.continue}
            </button>
            <button type="button" className="button button--secondary" onClick={clearError}>
              {he.app.cancel}
            </button>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
};
