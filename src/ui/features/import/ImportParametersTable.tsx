import type { BaseTablePreview } from '../../../application/UseCases';
import { formatMeasurement } from '../../../domain/grading/precision';
import type { ImportRowIssue } from '../../../domain/import/baseTable';
import { deriveGrading, type DerivedParameter } from '../../../domain/import/deriveGrading';
import { he } from '../../i18n/he';
import type { FieldErrorMessages } from '../../lib/fieldErrors';
import { fill } from '../labels';
import { methodLabel } from '../parameters/gradingMessages';
import { toImportChoices, type PreviewChoices } from './importState';

const t = he.baseTableImport;

/** What the user should know about one row: issues of the file and of the derived method. */
const notesOf = (issues: readonly ImportRowIssue[], derived: DerivedParameter | undefined, hasBase: boolean): string[] => {
  const notes: string[] = issues.map((issue) => t.rowIssues[issue]);
  if (!derived) return notes;
  if (derived.missing.length > 0) notes.push(fill(t.missing, { sizes: derived.missing.join(', ') }));
  else if (hasBase && derived.baseValue === null) notes.push(t.noBase);
  for (const w of derived.warnings) notes.push(fill(w.code === 'negative_jump' ? t.negativeJump : t.outlierJump, { from: w.from, to: w.to }));
  return notes;
};

/**
 * Parameters of the file (docs/02-ui-spec.md §13): include, letter, name, the method derived from the
 * jumps (BR-23 – the same pure function the save uses) and the values of the included sizes.
 */
export const ImportParametersTable = ({
  preview,
  choices,
  onChange,
  errors,
}: {
  preview: BaseTablePreview;
  choices: PreviewChoices;
  onChange: (choices: PreviewChoices) => void;
  errors: FieldErrorMessages;
}) => {
  const { table } = preview;
  // Every row is derived (included or not) so the method is visible before including a row.
  const all = toImportChoices(table, { ...choices, rows: Object.fromEntries(Object.entries(choices.rows).map(([k, r]) => [k, { ...r, included: true }])) });
  const includedSizes = table.sizes.map((s, i) => ({ s, i })).filter(({ s }) => choices.sizes[s.key]);
  // The method does not depend on the base size; until one is chosen the first included size stands in.
  const derived = deriveGrading(table, { ...all, baseSizeKey: choices.baseSizeKey || (includedSizes[0]?.s.key ?? '') });
  const setRow = (key: string, patch: Partial<PreviewChoices['rows'][string]>) => {
    const current = choices.rows[key];
    if (current) onChange({ ...choices, rows: { ...choices.rows, [key]: { ...current, ...patch } } });
  };

  return (
    <table className="table import-parameters">
      <thead>
        <tr>
          <th scope="col">{t.columns.include}</th>
          <th scope="col">{t.columns.letter}</th>
          <th scope="col">{t.columns.name}</th>
          <th scope="col">{t.columns.method}</th>
          <th scope="col">{t.columns.values}</th>
          <th scope="col">{t.columns.notes}</th>
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row) => {
          const choice = choices.rows[row.key];
          const d = derived.parameters.find((p) => p.key === row.key);
          const nameError = errors[`name:${row.key}`];
          const letterError = errors[`letter:${row.key}`];
          return (
            <tr key={row.key} className={choice?.included ? undefined : 'row--excluded'}>
              <td>
                <input
                  type="checkbox"
                  checked={choice?.included === true}
                  aria-label={`${t.include} ${row.letter}`}
                  onChange={(e) => setRow(row.key, { included: e.target.checked })}
                />
              </td>
              <td>
                <input
                  className="input--letter"
                  dir="ltr"
                  value={choice?.letter ?? ''}
                  aria-label={`${t.columns.letter} ${row.letter}`}
                  aria-invalid={letterError ? true : undefined}
                  onChange={(e) => setRow(row.key, { letter: e.target.value })}
                />
                {letterError && <p className="field-error">{letterError}</p>}
              </td>
              <td>
                <input
                  value={choice?.name ?? ''}
                  aria-label={`${t.columns.name} ${row.letter}`}
                  aria-invalid={nameError ? true : undefined}
                  onChange={(e) => setRow(row.key, { name: e.target.value })}
                />
                {nameError && <p className="field-error">{nameError}</p>}
              </td>
              <td>{d ? methodLabel(d.method) : he.app.none}</td>
              <td>
                <bdi dir="ltr" className="import-values">
                  {includedSizes.map(({ i }) => {
                    const v = row.values[i];
                    return v === null || v === undefined ? '·' : formatMeasurement(v);
                  }).join('  ')}
                </bdi>
              </td>
              <td>
                {notesOf(row.issues, d, choices.baseSizeKey !== '').map((note) => (
                  <span key={note} className="badge">
                    {note}
                  </span>
                ))}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};
