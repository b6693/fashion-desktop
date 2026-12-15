import { useId } from 'react';
import { insertionIndex, moveItem } from '../../../domain/sizes/ModelSize';
import { SIZE_TYPES, type SizeType } from '../../../domain/sizes/Size';
import type { SizeWithUsage } from '../../../ports/repositories/SizeRepository';
import { he } from '../../i18n/he';
import { sizeTypeLabel } from '../labels';

const t = he.sizeList;

export interface SizeOption {
  readonly id: string;
  readonly label: string;
  readonly isActive: boolean;
  /** General order – a new size is inserted in place (BR-06). */
  readonly sortOrder: number;
  readonly sizeType: SizeType;
}

/** Adds sizes to an ordered list, each in its place by the general order (BR-06); ids already there are skipped. */
const withSizes = (value: readonly string[], added: readonly SizeOption[], byId: ReadonlyMap<string, SizeOption>): string[] =>
  added.reduce<string[]>((list, size) => {
    if (list.includes(size.id)) return list;
    const at = insertionIndex(list.map((id) => ({ generalOrder: byId.get(id)?.sortOrder ?? 0 })), size.sortOrder);
    return [...list.slice(0, at), size.id, ...list.slice(at)];
  }, [...value]);

/**
 * Ordered list of sizes with remove / up / down (size sets – docs/02 §11, wizard sizes step – §7), and below it every
 * active size as a checkbox, grouped by size type, with "select all" / "clear" per type – many sizes in a few clicks
 * (2026-11-30). A size already in the list stays even when it was deactivated (removed with ✕).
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
  const baseName = useId();
  const byId = new Map(sizes.map((s) => [s.id, s]));
  const groups = SIZE_TYPES.map((type) => ({
    type,
    sizes: sizes.filter((s) => s.isActive && s.sizeType === type).sort((a, b) => a.sortOrder - b.sortOrder),
  })).filter((g) => g.sizes.length > 0);

  const toggle = (size: SizeOption, checked: boolean) =>
    onChange(checked ? withSizes(value, [size], byId) : value.filter((id) => id !== size.id));
  const selectAll = (group: readonly SizeOption[]) => onChange(withSizes(value, group, byId));
  const clear = (group: readonly SizeOption[]) => onChange(value.filter((id) => !group.some((s) => s.id === id)));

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
      <fieldset className="size-picker">
        <legend>{t.chooseSizes}</legend>
        {groups.map(({ type, sizes: group }) => {
          const typeName = sizeTypeLabel(type);
          const all = group.every((s) => value.includes(s.id));
          const none = group.every((s) => !value.includes(s.id));
          return (
            <div key={type} className="size-picker__group" role="group" aria-label={typeName}>
              <div className="size-picker__head">
                <span className="size-picker__type">{typeName}</span>
                <button type="button" className="button button--ghost button--small" onClick={() => selectAll(group)} disabled={all} aria-label={`${t.selectAll}: ${typeName}`}>
                  {t.selectAll}
                </button>
                <button type="button" className="button button--ghost button--small" onClick={() => clear(group)} disabled={none} aria-label={`${t.clear}: ${typeName}`}>
                  {t.clear}
                </button>
              </div>
              <div className="size-picker__sizes">
                {group.map((size) => (
                  <label key={size.id} className="size-chip">
                    <input type="checkbox" checked={value.includes(size.id)} onChange={(e) => toggle(size, e.target.checked)} />
                    <bdi dir="ltr">{size.label}</bdi>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </fieldset>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};

export const toSizeOptions = (sizes: readonly SizeWithUsage[]): SizeOption[] =>
  sizes.map((s) => ({ id: s.id, label: s.label, isActive: s.isActive, sortOrder: s.sortOrder, sizeType: s.sizeType }));
