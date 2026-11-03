import { useState, type FormEvent } from 'react';
import type { WorkingTableCell } from '../../../domain/workingTable/WorkingTableCell';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { correctionTypeOptions, fill } from '../labels';

const t = he.corrections;

/**
 * Mark a cell as a correction (BR-14, BR-15; D-04, D-05): type and note only – the value is changed by
 * editing the cell. An existing mark can be changed or removed.
 */
export const CorrectionDialog = ({
  cell,
  cellLabel,
  onClose,
  onSaved,
}: {
  cell: WorkingTableCell;
  /** "A in size 8" */
  cellLabel: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [type, setType] = useState<string>(cell.correctionType ?? '');
  const [note, setNote] = useState(cell.correctionNote ?? '');
  const errors = fieldErrorMessages(error);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await submit(() => useCases.workingTable.markCorrection(cell.id, { correctionType: type, correctionNote: note }));
    if (result?.ok) onSaved(t.saved);
  };

  const remove = async () => {
    const result = await submit(() => useCases.workingTable.clearCorrection(cell.id));
    if (result?.ok) onSaved(t.removed);
  };

  return (
    <Dialog title={fill(t.dialogTitle, { cell: cellLabel })} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <SelectField label={t.type} required value={type} onChange={setType} options={correctionTypeOptions} placeholder="" error={errors['correctionType']} />
        <TextAreaField label={t.note} value={note} onChange={setNote} hint={t.noteHint} error={errors['correctionNote']} />
        {error?.code !== 'VALIDATION_FAILED' && <ActionError error={error} />}
        <div className="dialog-actions">
          <button type="submit" className="button" disabled={submitting}>
            {submitting ? he.app.saving : he.app.save}
          </button>
          {cell.correctionType !== null && (
            <button type="button" className="button button--secondary" onClick={() => void remove()} disabled={submitting}>
              {t.remove}
            </button>
          )}
          <button type="button" className="button button--secondary" onClick={onClose}>
            {he.app.cancel}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
