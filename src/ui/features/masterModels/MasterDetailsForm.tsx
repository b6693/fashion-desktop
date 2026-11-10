import { useState, type FormEvent } from 'react';
import type { MasterModel, MasterStatus } from '../../../domain/masterModels/MasterModel';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { masterStatusOptions } from '../labels';

const f = he.masterModels.fields;

/** D-17: only name, status and notes of a master are edited. */
export const MasterDetailsForm = ({ master, onSaved, onCancel }: { master: MasterModel; onSaved: () => void; onCancel: () => void }) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [name, setName] = useState(master.name);
  const [status, setStatus] = useState<MasterStatus>(master.status);
  const [notes, setNotes] = useState(master.notes ?? '');
  const errors = fieldErrorMessages(error);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await submit(() => useCases.masterModels.update(master.id, { name, status, notes }));
    if (result?.ok) onSaved();
  };

  return (
    <form className="model-form" onSubmit={onSubmit} noValidate aria-label={he.masterModels.editTitle}>
      <TextField label={f.name} required value={name} onChange={setName} error={errors['name']} />
      <SelectField
        label={f.status}
        required
        value={status}
        onChange={(value) => setStatus(value as MasterStatus)}
        options={masterStatusOptions}
        error={errors['status']}
      />
      <TextAreaField label={f.notes} value={notes} onChange={setNotes} error={errors['notes']} />
      {error && Object.keys(errors).length === 0 && (
        <p className="form-error" role="alert">
          {errorMessage(error)}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="button" disabled={submitting}>
          {submitting ? he.app.saving : he.app.save}
        </button>
        <button type="button" className="button button--secondary" onClick={onCancel}>
          {he.app.cancel}
        </button>
      </div>
    </form>
  );
};
