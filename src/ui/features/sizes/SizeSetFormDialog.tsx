import { useState, type FormEvent } from 'react';
import type { SizeSet } from '../../../domain/sizes/SizeSet';
import type { SizeSetDetail } from '../../../ports/repositories/SizeRepository';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { SizeListEditor, type SizeOption } from './SizeListEditor';

const t = he.sizeSets;

/** New / edit size set [BP §14–15]: name, sizes in order, default base size (must be in the set), notes. */
export const SizeSetFormDialog = ({
  set,
  sizes,
  onClose,
  onSaved,
}: {
  set: SizeSetDetail | null;
  sizes: readonly SizeOption[];
  onClose: () => void;
  onSaved: (set: SizeSet) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [name, setName] = useState(set?.name ?? '');
  const [notes, setNotes] = useState(set?.notes ?? '');
  const [sizeIds, setSizeIds] = useState<readonly string[]>(set?.items.map((i) => i.sizeId) ?? []);
  const [defaultBaseSizeId, setDefaultBaseSizeId] = useState(set?.defaultBaseSizeId ?? '');

  const errors = fieldErrorMessages(error, { name: he.duplicateMessages.sizeSet });
  const labelOf = new Map(sizes.map((s) => [s.id, s.label]));
  // A default base size that was removed from the list stays selected, so the save shows why it is blocked.
  const baseIds = defaultBaseSizeId && !sizeIds.includes(defaultBaseSizeId) ? [...sizeIds, defaultBaseSizeId] : sizeIds;
  const baseOptions = baseIds.map((id) => ({ value: id, label: labelOf.get(id) ?? id }));

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const input = { name, notes, sizeIds, defaultBaseSizeId };
    const result = await submit(() => (set ? useCases.sizeSets.update(set.id, input) : useCases.sizeSets.create(input)));
    if (result?.ok) onSaved(result.value);
  };

  return (
    <Dialog title={set ? t.editSet : t.newSet} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <TextField label={t.fields.name} value={name} onChange={setName} required placeholder={t.namePlaceholder} error={errors['name']} />
        <fieldset className="fieldset">
          <legend>
            {t.fields.sizeIds}
            <span aria-hidden="true"> *</span>
          </legend>
          <SizeListEditor sizes={sizes} value={sizeIds} onChange={setSizeIds} error={errors['sizeIds']} />
        </fieldset>
        <SelectField
          label={t.fields.defaultBaseSizeId}
          value={defaultBaseSizeId}
          onChange={setDefaultBaseSizeId}
          options={baseOptions}
          placeholder={t.noDefaultBase}
          error={errors['defaultBaseSizeId']}
        />
        <TextAreaField label={t.fields.notes} value={notes} onChange={setNotes} error={errors['notes']} />
        {set && <p className="muted">{t.changeNotice}</p>}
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
