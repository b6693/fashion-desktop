import { useState, type FormEvent } from 'react';
import type { TimeEntry } from '../../../domain/timeEntries/TimeEntry';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { he } from '../../i18n/he';
import { errorMessage } from '../../lib/errorMessages';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { fromLocalInput, toLocalInput } from '../../lib/format';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { workTypeOptions } from '../labels';

const t = he.timeEntries;

/** Add or edit a time entry (D-21). Times are entered in local time and stored in UTC. */
export const TimeEntryDialog = ({
  modelId,
  entry,
  onClose,
  onSaved,
}: {
  modelId: string;
  entry: TimeEntry | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const running = entry !== null && entry.endedAt === null;
  const [startedAt, setStartedAt] = useState(toLocalInput(entry?.startedAt ?? null));
  const [endedAt, setEndedAt] = useState(toLocalInput(entry?.endedAt ?? null));
  const [workType, setWorkType] = useState<string>(entry?.workType ?? '');
  const [note, setNote] = useState(entry?.note ?? '');
  const errors = fieldErrorMessages(error);
  const endError = error?.details?.['endedAt'] === 'end_before_start' ? t.endBeforeStart : errors['endedAt'];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const input = { startedAt: fromLocalInput(startedAt) ?? '', endedAt: running ? null : fromLocalInput(endedAt), workType, note };
    const result = await submit(() => (entry ? useCases.timeEntries.update(entry.id, input) : useCases.timeEntries.create(modelId, input)));
    if (result?.ok) onSaved(entry ? t.updated : t.added);
  };

  return (
    <Dialog title={entry ? t.editTitle : t.addTitle} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <div className="form-row">
          <TextField label={t.fields.startedAt} required type="datetime-local" value={startedAt} onChange={setStartedAt} error={errors['startedAt']} />
          {!running && <TextField label={t.fields.endedAt} required type="datetime-local" value={endedAt} onChange={setEndedAt} error={endError} />}
        </div>
        {running && <p className="field-hint">{t.runningHint}</p>}
        <SelectField label={t.fields.workType} value={workType} onChange={setWorkType} options={workTypeOptions} placeholder={t.noWorkType} error={errors['workType']} />
        <TextAreaField label={t.fields.note} value={note} onChange={setNote} error={errors['note']} />
        {error && Object.keys(errors).length === 0 && (
          <p className="form-error" role="alert">
            {errorMessage(error)}
          </p>
        )}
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
