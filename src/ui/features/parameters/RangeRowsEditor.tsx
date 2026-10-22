import type { SizeRef } from '../../../domain/grading/rules';
import { he } from '../../i18n/he';
import type { FieldErrorMessages } from '../../lib/fieldErrors';

const t = he.grading;

export interface RangeRowState {
  readonly key: string;
  readonly fromSizeId: string;
  readonly toSizeId: string;
  readonly incrementText: string;
  readonly notes: string;
}

/**
 * Range rows: from size, to size, increment, notes (docs/02-ui-spec.md §8.6). Bounds come from all
 * sizes in general order – also sizes that are not in the model (D-15).
 */
export const RangeRowsEditor = ({
  rows,
  sizes,
  errors,
  onChange,
  newKey,
}: {
  rows: readonly RangeRowState[];
  sizes: readonly SizeRef[];
  errors: FieldErrorMessages;
  onChange: (rows: readonly RangeRowState[]) => void;
  newKey: () => string;
}) => {
  const update = (index: number, change: Partial<RangeRowState>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  const sizeSelect = (index: number, field: 'fromSizeId' | 'toSizeId', label: string, value: string) => (
    <select aria-label={`${label} ${index + 1}`} value={value} onChange={(e) => update(index, { [field]: e.target.value })}>
      <option value="">{t.chooseSize}</option>
      {sizes.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="range-rows">
      <p className="field-hint">{t.rangeHint}</p>
      {rows.length > 0 && (
        <table className="table table--compact">
          <thead>
            <tr>
              <th>{t.rangeColumns.from}</th>
              <th>{t.rangeColumns.to}</th>
              <th>{t.rangeColumns.increment}</th>
              <th>{t.rangeColumns.notes}</th>
              <th>
                <span className="visually-hidden">{t.removeRange}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const rowErrors = [errors[`ranges.${i}.fromSizeId`], errors[`ranges.${i}.toSizeId`], errors[`ranges.${i}.increment`], errors[`ranges.${i}.notes`]].filter(Boolean);
              return (
                <tr key={row.key}>
                  <td>{sizeSelect(i, 'fromSizeId', t.rangeColumns.from, row.fromSizeId)}</td>
                  <td>{sizeSelect(i, 'toSizeId', t.rangeColumns.to, row.toSizeId)}</td>
                  <td>
                    <input
                      className="number-input"
                      dir="ltr"
                      inputMode="decimal"
                      aria-label={`${t.rangeColumns.increment} ${i + 1}`}
                      value={row.incrementText}
                      onChange={(e) => update(i, { incrementText: e.target.value })}
                    />
                  </td>
                  <td>
                    <input aria-label={`${t.rangeColumns.notes} ${i + 1}`} value={row.notes} onChange={(e) => update(i, { notes: e.target.value })} />
                    {rowErrors.map((message) => (
                      <p key={message} className="field-error">
                        {message}
                      </p>
                    ))}
                  </td>
                  <td>
                    <button type="button" className="button button--ghost button--small" aria-label={`${t.removeRange} ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {errors['ranges'] && <p className="field-error">{errors['ranges']}</p>}
      <button
        type="button"
        className="button button--small button--secondary"
        onClick={() => onChange([...rows, { key: newKey(), fromSizeId: '', toSizeId: '', incrementText: '', notes: '' }])}
      >
        {t.addRange}
      </button>
    </div>
  );
};
