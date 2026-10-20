import { useState } from 'react';
import type { ModelSizeView, SizeSetDetail, SizeWithUsage } from '../../../ports/repositories/SizeRepository';
import { he } from '../../i18n/he';

const t = he.modelSizes;

/**
 * "Add size" and "Add sizes from a set" (docs/02-ui-spec.md §8.3). A size that was deactivated in the
 * model is offered again – adding it reactivates the same row (BR-06).
 */
export const AddModelSizes = ({
  modelSizes,
  sizes,
  sets,
  busy,
  onAddSize,
  onAddSet,
}: {
  modelSizes: readonly ModelSizeView[];
  /** Active sizes only. */
  sizes: readonly SizeWithUsage[];
  /** Active sets only. */
  sets: readonly SizeSetDetail[];
  busy: boolean;
  onAddSize: (sizeId: string) => Promise<void>;
  onAddSet: (sizeSetId: string) => Promise<void>;
}) => {
  const [sizeId, setSizeId] = useState('');
  const [setId, setSetId] = useState('');
  const activeInModel = new Set(modelSizes.filter((s) => s.isActive).map((s) => s.sizeId));
  const addable = sizes.filter((s) => !activeInModel.has(s.id));

  return (
    <div className="add-sizes">
      {addable.length === 0 && sets.length === 0 ? (
        <p className="muted">{t.noSizesDefined}</p>
      ) : (
        <>
          <div className="inline-add">
            <select aria-label={t.chooseSize} value={sizeId} onChange={(e) => setSizeId(e.target.value)}>
              <option value="">{t.chooseSize}</option>
              {addable.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="button button--small"
              disabled={!sizeId || busy}
              onClick={async () => {
                await onAddSize(sizeId);
                setSizeId('');
              }}
            >
              {t.addSize}
            </button>
          </div>
          {sets.length > 0 && (
            <div className="inline-add">
              <select aria-label={t.chooseSet} value={setId} onChange={(e) => setSetId(e.target.value)}>
                <option value="">{t.chooseSet}</option>
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="button button--small button--secondary"
                disabled={!setId || busy}
                onClick={async () => {
                  await onAddSet(setId);
                  setSetId('');
                }}
              >
                {t.addFromSet}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
