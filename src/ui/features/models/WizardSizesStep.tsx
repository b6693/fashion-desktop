import { useCallback } from 'react';
import type { SizeSetDetail } from '../../../ports/repositories/SizeRepository';
import { SelectField } from '../../components/FormFields';
import { ErrorView, LoadingView } from '../../components/StatusViews';
import { he } from '../../i18n/he';
import type { FieldErrorMessages } from '../../lib/fieldErrors';
import { loadAll } from '../../lib/loadAll';
import { useAsyncResult } from '../../lib/useAsyncResult';
import { useUseCases } from '../../ServicesProvider';
import { SizeListEditor, toSizeOptions } from '../sizes/SizeListEditor';

const t = he.wizard;

export interface WizardSizes {
  readonly sizeSetId: string;
  readonly sizeIds: readonly string[];
  readonly baseSizeId: string;
}

export const emptyWizardSizes: WizardSizes = { sizeSetId: '', sizeIds: [], baseSizeId: '' };

/** The sizes a set gives a new model: active items of active sizes, in set order (BR-01). */
const fromSet = (set: SizeSetDetail): WizardSizes => {
  const sizeIds = set.items.filter((i) => i.isActive && i.sizeIsActive).map((i) => i.sizeId);
  const base = set.defaultBaseSizeId;
  return { sizeSetId: set.id, sizeIds, baseSizeId: base && sizeIds.includes(base) ? base : '' };
};

/**
 * Wizard step 3 – sizes (docs/02-ui-spec.md §7, D-20): an optional set fills the list; the list can be
 * edited (add, remove, reorder) and one size is chosen as the base size.
 */
export const WizardSizesStep = ({
  value,
  onChange,
  errors,
}: {
  value: WizardSizes;
  onChange: (value: WizardSizes) => void;
  errors: FieldErrorMessages;
}) => {
  const useCases = useUseCases();
  const load = useCallback(() => loadAll({ sizes: useCases.sizes.list(), sets: useCases.sizeSets.list() }), [useCases]);
  const { state, reload } = useAsyncResult(load);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <ErrorView error={state.error} onRetry={reload} />;
  const { sizes, sets } = state.value;
  if (sizes.length === 0) return <p className="notice">{t.noSizes}</p>;

  const chooseSet = (setId: string) => {
    const set = sets.find((s) => s.id === setId);
    onChange(set ? fromSet(set) : { ...value, sizeSetId: '' });
  };

  return (
    <div className="wizard-sizes">
      {sets.length === 0 ? (
        <p className="muted">{t.noSets}</p>
      ) : (
        <SelectField
          label={t.sizeSet}
          value={value.sizeSetId}
          onChange={chooseSet}
          options={sets.map((s) => ({ value: s.id, label: s.name }))}
          placeholder={t.noSet}
          error={errors['sizeSetId']}
        />
      )}
      <fieldset className="fieldset">
        <legend>
          {he.sizeSets.fields.sizeIds}
          <span aria-hidden="true"> *</span>
        </legend>
        <p className="field-hint">{t.sizesHint}</p>
        <SizeListEditor
          sizes={toSizeOptions(sizes)}
          value={value.sizeIds}
          onChange={(sizeIds) => onChange({ ...value, sizeIds, baseSizeId: sizeIds.includes(value.baseSizeId) ? value.baseSizeId : '' })}
          baseSizeId={value.baseSizeId}
          onBaseChange={(baseSizeId) => onChange({ ...value, baseSizeId })}
          error={errors['sizeIds']}
        />
        {errors['baseSizeId'] && (
          <p className="field-error" role="alert">
            {errors['baseSizeId']}
          </p>
        )}
      </fieldset>
    </div>
  );
};
