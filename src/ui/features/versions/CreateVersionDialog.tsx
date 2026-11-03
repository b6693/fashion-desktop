import { useCallback, useState, type FormEvent } from 'react';
import { nextVersionNumber } from '../../../domain/versions/Version';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField } from '../../components/FormFields';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill, versionStatusOptions } from '../labels';

const t = he.versions;

/**
 * "Create version" dialog (docs/02-ui-spec.md §8.8): the number is automatic and shown only (D-14);
 * status (default draft) and notes. The working table marks move into the version (D-05).
 */
export const CreateVersionDialog = ({ modelId, onClose, onCreated }: { modelId: string; onClose: () => void; onCreated: (message: string) => void }) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const load = useCallback(() => useCases.versions.list(modelId), [useCases, modelId]);
  const { state } = useAsyncResult(load);
  const [status, setStatus] = useState('draft');
  const [notes, setNotes] = useState('');
  const errors = fieldErrorMessages(error);
  const shownNumber = state.status === 'success' ? nextVersionNumber(state.value[0]?.versionNumber ?? null) : null;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await submit(() => useCases.versions.create(modelId, { status, notes }));
    if (result?.ok) onCreated(fill(t.created, { number: result.value.versionNumber }));
  };

  return (
    <Dialog title={fill(t.createTitle, { number: shownNumber ?? '' }).trim()} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <p className="field-hint">{t.numberHint}</p>
        <SelectField label={t.status} required value={status} onChange={setStatus} options={versionStatusOptions} error={errors['status']} />
        <TextAreaField label={t.notes} value={notes} onChange={setNotes} error={errors['notes']} />
        <p className="notice">{t.marksNotice}</p>
        {error && !errors['status'] && !errors['notes'] && (
          <p className="form-error" role="alert">
            {errorMessage(error)}
          </p>
        )}
        <div className="dialog-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : t.create}
          </button>
          <button type="button" className="button button--secondary" onClick={onClose}>
            {he.app.cancel}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
