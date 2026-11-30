import type { CorrectionType } from '../corrections/Correction';
import { formatMeasurement, roundForDisplay } from '../grading/precision';
import type { VersionValue } from '../versions/Version';

// D-11: what a version export contains – the table only, as in the sheet the factory gets today:
// a header row of sizes, smallest on the left; a letter column on the left; no title rows, no names,
// no drawing. "sample" = the base size column only; "production" = every size of the version.

export const EXPORT_KINDS = ['sample', 'production'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export const EXPORT_FORMATS = ['pdf', 'xlsx'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportCell {
  /** Rounded to 0.01 (D-16) – what the factory sees. */
  readonly value: number;
  readonly text: string;
  readonly correctionType: CorrectionType | null;
}

export interface ExportRow {
  readonly letter: string;
  /** The whole row is coloured by its mark (yellow wins over grey when a row has both). */
  readonly mark: CorrectionType | null;
  /** One per size, in the order of `sizes`. */
  readonly cells: readonly (ExportCell | null)[];
}

export interface ExportTable {
  /** Size labels, smallest first (the model's size order). */
  readonly sizes: readonly string[];
  readonly rows: readonly ExportRow[];
}

/** A table given as ordered sizes and parameters and its values – a version or the working table (D-43). */
export interface ExportGrid {
  /** Columns, smallest size first. */
  readonly sizes: readonly { readonly id: string; readonly label: string }[];
  /** Rows, in parameter order. */
  readonly parameters: readonly { readonly id: string; readonly letter: string }[];
  readonly values: readonly {
    readonly parameterId: string;
    readonly sizeId: string;
    readonly value: number;
    readonly correctionType: CorrectionType | null;
  }[];
}

/** The export layout of a grid; "sample" keeps the base size column only. A missing value is an empty cell. */
export const buildGridExportTable = (grid: ExportGrid, baseSizeId: string | null, kind: ExportKind): ExportTable => {
  const sizes = kind === 'sample' ? grid.sizes.filter((s) => s.id === baseSizeId) : grid.sizes;
  const byKey = new Map(grid.values.map((v) => [`${v.parameterId}|${v.sizeId}`, v]));
  return {
    sizes: sizes.map((s) => s.label),
    rows: grid.parameters.map((p) => {
      const cells = sizes.map((s) => {
        const v = byKey.get(`${p.id}|${s.id}`);
        return v ? { value: roundForDisplay(v.value), text: formatMeasurement(v.value), correctionType: v.correctionType } : null;
      });
      return { letter: p.letter, mark: rowMark(cells), cells };
    }),
  };
};

/** A version export: the sizes and parameters that have values, in their order at creation. */
export const buildExportTable = (values: readonly VersionValue[], baseSizeId: string, kind: ExportKind): ExportTable => {
  const chosen = kind === 'sample' ? values.filter((v) => v.sizeId === baseSizeId) : values;
  const sizes = [...new Map(chosen.map((v) => [v.sizeId, v])).values()].sort((a, b) => a.sizeSortOrder - b.sizeSortOrder);
  const parameters = [...new Map(chosen.map((v) => [v.sourceModelParameterId, v])).values()].sort(
    (a, b) => a.parameterSortOrder - b.parameterSortOrder,
  );
  return buildGridExportTable(
    {
      sizes: sizes.map((s) => ({ id: s.sizeId, label: s.sizeLabel })),
      parameters: parameters.map((p) => ({ id: p.sourceModelParameterId, letter: p.letter })),
      values: chosen.map((v) => ({ parameterId: v.sourceModelParameterId, sizeId: v.sizeId, value: v.value, correctionType: v.correctionType })),
    },
    baseSizeId,
    'production',
  );
};

/** Nothing to put on paper: no size column or no row. */
export const isEmptyExport = (table: ExportTable): boolean => table.rows.length === 0 || table.sizes.length === 0;

/** A row with a marked cell is coloured whole; yellow (our change) wins over grey. */
export const rowMark = (cells: readonly (ExportCell | null)[]): CorrectionType | null => {
  const types = new Set(cells.map((c) => c?.correctionType ?? null));
  if (types.has('professional_change')) return 'professional_change';
  if (types.has('factory_deviation')) return 'factory_deviation';
  return null;
};

/** The marks present in the table, grey first – the PDF prints a note for each above the table. */
export const exportMarks = (table: ExportTable): readonly CorrectionType[] =>
  (['factory_deviation', 'professional_change'] as const).filter((mark) => table.rows.some((r) => r.mark === mark));

/** The notes above the PDF table, in the language of the factory sheet (ASCII – Helvetica). */
export const EXPORT_NOTES: Readonly<Record<CorrectionType, string>> = {
  factory_deviation: 'What is highlighted in gray is measurements that you did not make according to the size chart',
  professional_change: 'And what is highlighted in yellow are measurements that we have changed',
};

/** A file name Windows accepts: reserved characters become "-", trailing dots and spaces go; never empty. */
export const safeFileName = (name: string): string => {
  const cleaned = [...name]
    .map((ch) => (ch.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(ch) ? '-' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  return cleaned === '' ? 'export' : cleaned.slice(0, 150);
};

/** Background colours of the export (the sheet the factory gets): header, grey and yellow rows. RGB hex. */
export const EXPORT_COLORS = {
  header: 'FFD966',
  factory_deviation: 'C8C8C8',
  professional_change: 'FFF2AB',
} as const;
