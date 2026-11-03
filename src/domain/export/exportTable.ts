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
  /** One per size, in the order of `sizes`. */
  readonly cells: readonly (ExportCell | null)[];
}

export interface ExportTable {
  /** Size labels, smallest first (the model's size order). */
  readonly sizes: readonly string[];
  readonly rows: readonly ExportRow[];
}

export const buildExportTable = (values: readonly VersionValue[], baseSizeId: string, kind: ExportKind): ExportTable => {
  const chosen = kind === 'sample' ? values.filter((v) => v.sizeId === baseSizeId) : values;
  const sizes = [...new Map(chosen.map((v) => [v.sizeId, v])).values()].sort((a, b) => a.sizeSortOrder - b.sizeSortOrder);
  const parameters = [...new Map(chosen.map((v) => [v.sourceModelParameterId, v])).values()].sort(
    (a, b) => a.parameterSortOrder - b.parameterSortOrder,
  );
  const byKey = new Map(chosen.map((v) => [`${v.sourceModelParameterId}|${v.sizeId}`, v]));
  return {
    sizes: sizes.map((s) => s.sizeLabel),
    rows: parameters.map((p) => ({
      letter: p.letter,
      cells: sizes.map((s) => {
        const v = byKey.get(`${p.sourceModelParameterId}|${s.sizeId}`);
        return v ? { value: roundForDisplay(v.value), text: formatMeasurement(v.value), correctionType: v.correctionType } : null;
      }),
    })),
  };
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

/** Background colours of the export (the sheet the factory gets): header, grey and yellow marks. RGB hex. */
export const EXPORT_COLORS = {
  header: 'FAD7B5',
  factory_deviation: 'D0D0D0',
  professional_change: 'FFF59D',
} as const;
