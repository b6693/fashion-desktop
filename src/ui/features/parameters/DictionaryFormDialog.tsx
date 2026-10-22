import { useState, type FormEvent } from 'react';
import type { DictionaryEntry } from '../../../domain/parameters/ParameterDictionary';
import { Dialog } from '../../components/Dialog';
import { TextAreaField, TextField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';

const t = he.dictionary;

/** New / edit library entry [BP §10]. The unit is always cm in the MVP (D-16). */
export const DictionaryFormDialog = ({
  entry,
  onClose,
  onSaved,
}: {
  entry: DictionaryEntry | null;
  onClose: () => void;
  onSaved: (entry: DictionaryEntry) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [name, setName] = useState(entry?.name ?? '');
  const [category, setCategory] = useState(entry?.category ?? '');
  const [description, setDescription] = useState(entry?.description ?? '');
  const errors = fieldErrorMessages(error, { name: he.duplicateMessages.dictionary });

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const input = { name, category, description };
    const result = await submit(() => (entry ? useCases.parameterDictionary.update(entry.id, input) : useCases.parameterDictionary.create(input)));
    if (result?.ok) onSaved(result.value);
  };

  return (
    <Dialog title={entry ? t.editEntry : t.newEntry} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <TextField label={t.fields.name} value={name} onChange={setName} required error={errors['name']} />
        <TextField label={t.fields.category} value={category} onChange={setCategory} placeholder={t.categoryPlaceholder} error={errors['category']} />
        <TextAreaField label={t.fields.description} value={description} onChange={setDescription} error={errors['description']} />
        <p className="muted">
          {t.fields.unit}: {t.unitCm}
        </p>
        {entry && <p className="muted">{t.renameNotice}</p>}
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
    </Dialog>
  );
};
