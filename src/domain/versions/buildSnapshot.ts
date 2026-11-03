import type { Uuid } from '../../shared/ids';
import type { WorkingTableCell } from '../workingTable/WorkingTableCell';
import type { VersionValue } from './Version';

// BR-13: the values a new version copies – pure, no database. D-27: a table with a missing cell is blocked.

export interface SnapshotParameter {
  readonly id: Uuid;
  readonly letter: string;
  readonly name: string;
  readonly sortOrder: number;
}

export interface SnapshotSize {
  readonly sizeId: Uuid;
  readonly modelSizeId: Uuid;
  readonly label: string;
  /** Place in the model's size order. */
  readonly sortOrder: number;
}

export interface SnapshotInput {
  /** Parameters that are not removed. */
  readonly parameters: readonly SnapshotParameter[];
  /** Active sizes of the model; cells of inactive sizes stay out (D-19). */
  readonly sizes: readonly SnapshotSize[];
  readonly cells: readonly WorkingTableCell[];
}

export type SnapshotValue = Omit<VersionValue, 'id' | 'versionId' | 'createdAt'>;

export type SnapshotResult =
  | { readonly ok: true; readonly values: readonly SnapshotValue[] }
  /** "empty": no parameters, no active sizes or never calculated; "incomplete": `missing` cells lack a value. */
  | { readonly ok: false; readonly reason: 'empty' | 'incomplete'; readonly missing: number };

/** One value for every parameter × active size, copied with its letter, name, order, size label and mark. */
export const buildSnapshot = ({ parameters, sizes, cells }: SnapshotInput): SnapshotResult => {
  const byKey = new Map(cells.map((c) => [`${c.modelParameterId}|${c.modelSizeId}`, c]));
  const values: SnapshotValue[] = [];
  let missing = 0;
  for (const parameter of parameters) {
    for (const size of sizes) {
      const cell = byKey.get(`${parameter.id}|${size.modelSizeId}`);
      if (!cell) {
        missing += 1;
        continue;
      }
      values.push({
        sourceModelParameterId: parameter.id,
        letter: parameter.letter,
        parameterName: parameter.name,
        parameterSortOrder: parameter.sortOrder,
        sizeId: size.sizeId,
        sizeLabel: size.label,
        sizeSortOrder: size.sortOrder,
        value: cell.finalValue,
        correctionType: cell.correctionType,
        correctionNote: cell.correctionNote,
      });
    }
  }
  if (values.length === 0) return { ok: false, reason: 'empty', missing };
  if (missing > 0) return { ok: false, reason: 'incomplete', missing };
  return { ok: true, values };
};
