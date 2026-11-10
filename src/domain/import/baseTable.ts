import type { SizeType } from '../sizes/Size';
import { PARAMETER_LIMITS } from '../parameters/ModelParameter';
import type { CellValue, Grid } from './xlsxRead';

// Recognising a base table in a worksheet (BR-23, findings of D-02): row 1 holds the sizes, one row per
// parameter, the letter column after the size columns. Sizes are returned in ascending order. Nothing is
// decided here – issues are reported with a default "included" choice the user can change.

/** Values are rounded on import to remove floating point noise (9.6999… → 9.7). */
export const IMPORT_PRECISION = 1000;
export const roundImported = (value: number): number => Math.round(value * IMPORT_PRECISION) / IMPORT_PRECISION;

export type ImportSizeIssue = 'duplicate_size' | 'suspicious_column';
export type ImportRowIssue = 'duplicate_letter' | 'invalid_letter' | 'empty_cells' | 'empty_row';

export interface ImportSize {
  /** Stable key of the column ("c3" = column D); keys travel back with the user's choices. */
  readonly key: string;
  readonly label: string;
  readonly sizeType: SizeType;
  readonly includedByDefault: boolean;
  readonly issues: readonly ImportSizeIssue[];
}

export interface ImportRow {
  /** Stable key of the sheet row ("r5" = row 6). */
  readonly key: string;
  readonly letter: string;
  /** One value per size, in the order of `sizes`; null = empty or not a number. */
  readonly values: readonly (number | null)[];
  readonly includedByDefault: boolean;
  readonly issues: readonly ImportRowIssue[];
}

export type ImportTableWarning =
  /** Another copy of the letter column has different letters [D-02 findings]. */
  { readonly code: 'letter_columns_differ'; readonly columns: readonly string[] };

export interface BaseTable {
  readonly sizes: readonly ImportSize[];
  readonly rows: readonly ImportRow[];
  readonly warnings: readonly ImportTableWarning[];
}

export type BaseTableResult = { readonly ok: true; readonly table: BaseTable } | { readonly ok: false; readonly reason: 'no_letter_column' | 'no_sizes' | 'no_rows' };

const LETTER = /^[A-Za-z]{1,2}\d{0,2}$/;

const text = (cell: CellValue): string => (cell === null ? '' : typeof cell === 'number' ? String(cell) : cell.trim());

export const columnLetters = (index: number): string => {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};

/** A number, or a text that is a number ("68", " 68.5 "); anything else is null. */
const numberOf = (cell: CellValue): number | null => {
  if (typeof cell === 'number') return Number.isFinite(cell) ? roundImported(cell) : null;
  if (typeof cell !== 'string' || cell.trim() === '') return null;
  const parsed = Number(cell.trim());
  return Number.isFinite(parsed) ? roundImported(parsed) : null;
};

/** Size label from a header cell: numbers without noise ("3"), text trimmed and upper case ("3M"). */
const sizeLabel = (cell: CellValue): string => {
  if (typeof cell === 'number') return String(roundImported(cell));
  return text(cell).toUpperCase();
};

export const sizeTypeOf = (label: string): SizeType => {
  if (/^\d+(\.\d+)?$/.test(label)) return 'numeric';
  if (/^\d+(\.\d+)?M$/i.test(label)) return 'age';
  return 'other';
};

const leadingNumber = (label: string): number | null => {
  const match = /^\d+(\.\d+)?/.exec(label);
  return match ? Number(match[0]) : null;
};

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};

/** BR-23: a jump far from the others of the same parameter – |jump| > max(5, 4 × median |jump|). */
export const outlierJumps = (jumps: readonly number[]): boolean[] => {
  const limit = Math.max(5, 4 * median(jumps.map(Math.abs)));
  return jumps.map((j) => Math.abs(j) > limit);
};

export const analyzeBaseTable = (grid: Grid): BaseTableResult => {
  const header = grid[0] ?? [];
  const body = grid.slice(1);
  const width = Math.max(0, ...grid.map((row) => row.length));
  const nonEmptyRows = body.filter((row) => row.some((cell) => text(cell) !== '')).length;

  // Letter columns: most non-empty rows hold a parameter letter there.
  const letterColumns: number[] = [];
  for (let c = 0; c < width; c += 1) {
    const letters = body.filter((row) => LETTER.test(text(row[c] ?? null))).length;
    if (letters > 0 && letters * 2 >= nonEmptyRows) letterColumns.push(c);
  }
  const letterColumn = letterColumns[0];
  if (letterColumn === undefined) return { ok: false, reason: 'no_letter_column' };

  // Size columns: before the letter column, with a header. Descending order in the file → ascending.
  let columns = Array.from({ length: letterColumn }, (_, c) => c).filter((c) => sizeLabel(header[c] ?? null) !== '');
  if (columns.length === 0) return { ok: false, reason: 'no_sizes' };
  const first = leadingNumber(sizeLabel(header[columns[0] ?? 0] ?? null));
  const last = leadingNumber(sizeLabel(header[columns.at(-1) ?? 0] ?? null));
  if (first === null || last === null || first > last) columns = [...columns].reverse();

  const seenLabels = new Set<string>();
  const sizeDrafts = columns.map((c) => {
    const label = sizeLabel(header[c] ?? null);
    const duplicate = seenLabels.has(label.toLowerCase());
    seenLabels.add(label.toLowerCase());
    return { key: `c${c}`, column: c, label, duplicate };
  });

  const seenLetters = new Set<string>();
  const rows: ImportRow[] = [];
  body.forEach((row, index) => {
    const letter = text(row[letterColumn] ?? null).toUpperCase();
    if (letter === '') return;
    const values = sizeDrafts.map((s) => numberOf(row[s.column] ?? null));
    const issues: ImportRowIssue[] = [];
    if (values.every((v) => v === null)) issues.push('empty_row');
    else if (values.some((v) => v === null)) issues.push('empty_cells');
    if (letter.length > PARAMETER_LIMITS.letter) issues.push('invalid_letter');
    if (seenLetters.has(letter)) issues.push('duplicate_letter');
    seenLetters.add(letter);
    const excluded = issues.includes('empty_row') || issues.includes('invalid_letter') || issues.includes('duplicate_letter');
    rows.push({ key: `r${index + 1}`, letter, values, includedByDefault: !excluded, issues });
  });
  if (rows.length === 0) return { ok: false, reason: 'no_rows' };

  // A size column whose incoming jump is an outlier for most parameters is suspicious (broken paste).
  const usable = sizeDrafts.map((s) => !s.duplicate);
  const suspicious = new Array<number>(sizeDrafts.length).fill(0);
  const counted = rows.filter((r) => r.includedByDefault);
  for (const row of counted) {
    const points = row.values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null && usable[p.i] === true);
    const jumps = points.slice(1).map((p, k) => p.v - (points[k]?.v ?? 0));
    const outliers = outlierJumps(jumps);
    for (let k = 0; k < jumps.length; k += 1) {
      const into = points[k + 1]?.i;
      if (!outliers[k] || into === undefined) continue;
      suspicious[into] = (suspicious[into] ?? 0) + 1;
      // A single wrong value makes a jump in and an opposite jump out – only the value's column is suspicious.
      if (outliers[k + 1] && Math.sign(jumps[k + 1] ?? 0) === -Math.sign(jumps[k] ?? 0)) k += 1;
    }
  }
  const sizes: ImportSize[] = sizeDrafts.map((s, i) => {
    const issues: ImportSizeIssue[] = [];
    if (s.duplicate) issues.push('duplicate_size');
    if (counted.length > 0 && (suspicious[i] ?? 0) * 2 >= counted.length && (suspicious[i] ?? 0) >= Math.min(2, counted.length)) {
      issues.push('suspicious_column');
    }
    return { key: s.key, label: s.label, sizeType: sizeTypeOf(s.label), includedByDefault: issues.length === 0, issues };
  });

  const warnings: ImportTableWarning[] = [];
  const differing = letterColumns.slice(1).filter((c) => body.some((row) => text(row[letterColumn] ?? null) !== '' && text(row[c] ?? null).toUpperCase() !== text(row[letterColumn] ?? null).toUpperCase()));
  if (differing.length > 0) warnings.push({ code: 'letter_columns_differ', columns: differing.map(columnLetters) });

  return { ok: true, table: { sizes, rows, warnings } };
};
