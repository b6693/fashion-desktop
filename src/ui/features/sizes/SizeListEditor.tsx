import { useId, useState } from 'react';
import { insertionIndex, moveItem } from '../../../domain/sizes/ModelSize';
import type { SizeWithUsage } from '../../../ports/repositories/SizeRepository';
import { he } from '../../i18n/he';

const t = he.sizeList;

export interface SizeOption {
  readonly id: string;
  readonly label: string;
  readonly isActive: boolean;
  /** General order – a new size is inserted in place (BR-06). */
  readonly sortOrder: number;
}

/**
 * Ordered list of sizes with add / remove / up / down (size sets – docs/02 §11, wizard sizes step – §7).
 * Only active sizes can be added; a size already in the list stays even when it was deactivated.
 * With `onBaseChange`, each row offers "base size" (radio).
 */
export const SizeListEditor = ({
  sizes,
  value,
  onChange,
  baseSizeId,
  onBaseChange,
  error,
}: {
  /** All known sizes (for labels); active ones are offered for adding. */
  sizes: readonly SizeOption[];
  value: readonly string[];
  onChange: (sizeIds: readonly string[]) => void;
  baseSizeId?: string;
  onBaseChange?: (sizeId: string) => void;
  error?: string | undefined;
}) => {
  const [toAdd, setToAdd] = useState('');
  const baseName = useId();
  const byId = new Map(sizes.map((s) => [s.id, s]));
  const addable = sizes.filter((s) => s.isActive && !value.includes(s.id));

  const add = () => {
    const size = byId.get(toAdd);
    if (!size) return;
    const at = insertionIndex(value.map((id) => ({ generalOrder: byId.get(id)?.sortOrder ?? 0 })), size.sortOrder);
    onChange([...value.slice(0, at), size.id, ...value.slice(at)]);
    setToAdd('');
  };

  return (
    <div className="size-list">
      {value.length === 0 ? (
        <p className="muted">{t.empty}</p>
      ) : (
        <ol className="size-list__items" aria-label={t.label}>
          {value.map((sizeId, index) => {
            const size = byId.get(sizeId);
            const label = size?.label ?? sizeId;
            return (
              <li key={sizeId} className="size-list__item">
                <bdi dir="ltr" className="size-label">
                  {label}
                </bdi>
                {size && !size.isActive && <span className="badge">{t.inactive}</span>}
                {onBaseChange && (
                  <label className="checkbox">
                    <input
                      type="radio"
                      name={baseName}
                      checked={baseSizeId === sizeId}
                      onChange={() => onBaseChange(sizeId)}
                    />
                    {t.base}
                  </label>
                )}
                <span className="row-actions">
                  <button type="button" className="button button--ghost button--small" aria-label={`${t.moveUp}: ${label}`} disabled={index === 0} onClick={() => onChange(moveItem(value, index, 'up'))}>
                    ▲
                  </button>
                  <button type="button" className="button button--ghost button--small" aria-label={`${t.moveDown}: ${label}`} disabled={index === value.length - 1} onClick={() => onChange(moveItem(value, index, 'down'))}>
                    ▼
                  </button>
                  <button type="button" className="button button--ghost button--small" aria-label={`${t.remove}: ${label}`} onClick={() => onChange(value.filter((id) => id !== sizeId))}>
                    ✕
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <div className="inline-add">
        <select aria-label={t.chooseSize} value={toAdd} onChange={(e) => setToAdd(e.target.value)}>
          <option value="">{t.chooseSize}</option>
          {addable.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="button" className="button button--small" onClick={add} disabled={!toAdd}>
          {t.add}
        </button>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

export const toSizeOptions = (sizes: readonly SizeWithUsage[]): SizeOption[] =>
  sizes.map((s) => ({ id: s.id, label: s.label, isActive: s.isActive, sortOrder: s.sortOrder }));
