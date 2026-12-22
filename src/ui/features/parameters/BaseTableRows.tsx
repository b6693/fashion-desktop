import type { FieldErrorMessages } from '../../lib/fieldErrors';
import { he } from '../../i18n/he';
import { fill } from '../labels';
import type { ExistingRow, NewRow } from './baseTableState';

const t = he.baseValues;

const FieldError = ({ message }: { message: string | undefined }) => (message ? <p className="field-error">{message}</p> : null);

/**
 * A parameter of the model: its letter and value can be edited; "✕" marks it to be removed on save and "↺"
 * takes the mark back (docs/02-ui-spec.md §8.5, 2026-12-22).
 */
export const ExistingRowView = ({ row, errors, onChange }: { row: ExistingRow; errors: FieldErrorMessages; onChange: (change: Partial<ExistingRow>) => void }) => {
  const p = row.parameter;
  const letterError = errors[`letters.${p.id}`];
  const valueError = errors[`baseValues.${p.id}`];
  const names = { letter: p.letter, name: p.name };
  return (
    <tr className={row.removed ? 'row--removed' : undefined}>
      <td>
        <input
          className="letter-input"
          dir="ltr"
          aria-label={fill(t.letterLabel, { name: p.name })}
          aria-invalid={letterError ? true : undefined}
          value={row.letter}
          disabled={row.removed}
          onChange={(e) => onChange({ letter: e.target.value })}
        />
        <FieldError message={letterError} />
      </td>
      <td className="parameter-name">{p.name}</td>
      <td>
        <input
          className="number-input"
          dir="ltr"
          inputMode="decimal"
          aria-label={`${p.letter} – ${p.name}`}
          aria-invalid={valueError ? true : undefined}
          value={row.valueText}
          disabled={row.removed}
          onChange={(e) => onChange({ valueText: e.target.value })}
        />
        {row.removed ? (
          <span className="badge">{t.removedMark}</span>
        ) : (
          row.valueText.trim() === '' && <span className="badge badge--warning">{t.missingMark}</span>
        )}
        <FieldError message={valueError} />
      </td>
      <td>
        {row.removed ? (
          <button type="button" className="button button--ghost button--small" aria-label={fill(t.undoRemove, names)} title={fill(t.undoRemove, names)} onClick={() => onChange({ removed: false })}>
            ↺
          </button>
        ) : (
          <button type="button" className="button button--ghost button--small row-remove" aria-label={fill(t.removeRow, names)} title={fill(t.removeRow, names)} onClick={() => onChange({ removed: true })}>
            ✕
          </button>
        )}
      </td>
    </tr>
  );
};

/** A parameter added with "+": letter, name (library names suggested) and value; "✕" drops the row. */
export const NewRowView = ({
  row,
  index,
  listId,
  errors,
  onChange,
  onRemove,
}: {
  row: NewRow;
  index: number;
  listId: string;
  errors: FieldErrorMessages;
  onChange: (change: Partial<NewRow>) => void;
  onRemove: () => void;
}) => {
  const n = { n: index + 1 };
  const error = (field: string) => errors[`added.${index}.${field}`];
  return (
    <tr className="row--new">
      <td>
        <input
          className="letter-input"
          dir="ltr"
          aria-label={fill(t.newLetterLabel, n)}
          aria-invalid={error('letter') ? true : undefined}
          // A row added with "+" starts at its letter.
          autoFocus
          value={row.letter}
          onChange={(e) => onChange({ letter: e.target.value })}
        />
        <FieldError message={error('letter')} />
      </td>
      <td>
        <input
          className="name-input"
          list={listId}
          aria-label={fill(t.newNameLabel, n)}
          aria-invalid={error('name') ? true : undefined}
          value={row.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <FieldError message={error('name') ?? error('dictionaryId')} />
      </td>
      <td>
        <input
          className="number-input"
          dir="ltr"
          inputMode="decimal"
          aria-label={fill(t.newValueLabel, n)}
          aria-invalid={error('baseValue') ? true : undefined}
          value={row.valueText}
          onChange={(e) => onChange({ valueText: e.target.value })}
        />
        {row.valueText.trim() === '' && <span className="badge badge--warning">{t.missingMark}</span>}
        <FieldError message={error('baseValue')} />
      </td>
      <td>
        <button type="button" className="button button--ghost button--small row-remove" aria-label={fill(t.removeNewRow, n)} title={fill(t.removeNewRow, n)} onClick={onRemove}>
          ✕
        </button>
      </td>
    </tr>
  );
};
