import { useState, type FormEvent } from 'react';
import type { Size, SizeType } from '../../../domain/sizes/Size';
import type { SizeWithUsage } from '../../../ports/repositories/SizeRepository';
import { Dialog } from '../../components/Dialog';
import { SelectField, TextField } from '../../components/FormFields';
import { ActionError } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import { fieldErrorMessages } from '../../lib/fieldErrors';
import { useSubmit } from '../../lib/useSubmit';
import { useUseCases } from '../../ServicesProvider';
import { fill, sizeTypeOptions } from '../labels';

const t = he.sizes;

/**
 * New / edit size (docs/02-ui-spec.md §11). On create the user picks the place in the general order:
 * first, after an existing size, or last (default).
 */
export const SizeFormDialog = ({
  size,
  allSizes,
  onClose,
  onSaved,
}: {
  size: Size | null;
  allSizes: readonly SizeWithUsage[];
  onClose: () => void;
  onSaved: (size: Size) => void;
}) => {
  const useCases = useUseCases();
  const { submitting, error, submit } = useSubmit();
  const [label, setLabel] = useState(size?.label ?? '');
  const [sizeType, setSizeType] = useState<SizeType>(size?.sizeType ?? 'numeric');
  // Position = number of sizes before the new one; default last.
  const [position, setPosition] = useState(String(allSizes.length));

  const errors = fieldErrorMessages(error, { label: he.duplicateMessages.size });
  const positionOptions = [
    { value: '0', label: t.positionFirst },
    ...allSizes.map((s, index) => ({ value: String(index + 1), label: fill(t.positionAfter, { label: s.label }) })),
  ];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await submit(() =>
      size ? useCases.sizes.update(size.id, { label, sizeType }) : useCases.sizes.create({ label, sizeType, insertAt: Number(position) }),
    );
    if (result?.ok) onSaved(result.value);
  };

  return (
    <Dialog title={size ? t.editSize : t.newSize} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate>
        <TextField label={t.fields.label} value={label} onChange={setLabel} ltr required placeholder={t.labelPlaceholder} error={errors['label']} />
        <SelectField
          label={t.fields.sizeType}
          value={sizeType}
          onChange={(value) => setSizeType(value as SizeType)}
          options={sizeTypeOptions}
          error={errors['sizeType']}
        />
        {!size && allSizes.length > 0 && (
          <SelectField label={t.fields.position} value={position} onChange={setPosition} options={positionOptions} hint={t.orderHint} />
        )}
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
