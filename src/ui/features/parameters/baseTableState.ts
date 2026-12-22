import type { BaseTableInput } from '../../../application/UseCases';
import { sameName } from '../../../domain/lookups/LookupItem';
import type { ModelParameter } from '../../../domain/parameters/ModelParameter';
import { he } from '../../i18n/he';
import { decimalText, parseDecimal } from '../../lib/numbers';

// The base size table as edited on screen (docs/02-ui-spec.md §8.5, 2026-12-22): every parameter with its
// letter and value, rows marked "✕" (removed on save) and rows added with "+".

export interface ExistingRow {
  readonly parameter: ModelParameter;
  readonly letter: string;
  readonly valueText: string;
  readonly removed: boolean;
}

export interface NewRow {
  /** React key – a new row has no id until it is saved. */
  readonly key: string;
  readonly letter: string;
  readonly name: string;
  readonly valueText: string;
}

export const initialRows = (parameters: readonly ModelParameter[]): ExistingRow[] =>
  parameters.map((parameter) => ({ parameter, letter: parameter.letter, valueText: decimalText(parameter.baseValue), removed: false }));

let lastKey = 0;
export const newRow = (): NewRow => ({ key: `new-${(lastKey += 1)}`, letter: '', name: '', valueText: '' });

export const missingValues = (rows: readonly ExistingRow[], added: readonly NewRow[]): number =>
  rows.filter((r) => !r.removed && r.valueText.trim() === '').length + added.filter((r) => r.valueText.trim() === '').length;

/**
 * Client-side checks and the use case input (the use case stays the authority – .claude/rules/frontend.md).
 * Error keys are the use case's field keys. A new name that is a library name is linked to it (BR-19).
 */
export const toBaseTableInput = (
  rows: readonly ExistingRow[],
  added: readonly NewRow[],
  library: readonly { readonly id: string; readonly name: string }[],
): { input: BaseTableInput; errors: Record<string, string> } => {
  const errors: Record<string, string> = {};
  const required = (key: string, text: string) => {
    if (text.trim() === '') errors[key] = he.fieldErrors.required;
  };
  const number = (key: string, text: string) => {
    const parsed = parseDecimal(text);
    if (parsed !== 'invalid') return parsed;
    errors[key] = he.fieldErrors.invalid_number;
    return null;
  };
  const kept = rows.filter((r) => !r.removed);
  const input: BaseTableInput = {
    rows: kept.map((r) => {
      required(`letters.${r.parameter.id}`, r.letter);
      return { parameterId: r.parameter.id, letter: r.letter, baseValue: number(`baseValues.${r.parameter.id}`, r.valueText) };
    }),
    added: added.map((r, i) => {
      required(`added.${i}.letter`, r.letter);
      required(`added.${i}.name`, r.name);
      return {
        letter: r.letter,
        name: r.name,
        dictionaryId: library.find((e) => sameName(e.name, r.name))?.id ?? null,
        baseValue: number(`added.${i}.baseValue`, r.valueText),
      };
    }),
    removed: rows.filter((r) => r.removed).map((r) => r.parameter.id),
  };
  return { input, errors };
};
