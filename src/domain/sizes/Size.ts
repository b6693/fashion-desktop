import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { oneOf, requireText, type FieldErrors } from '../common/validation';

// All sizes in the system [BP §13]; docs/03-data-model.md §6.

export const SIZE_TYPES = ['numeric', 'letter', 'age', 'other'] as const;
export type SizeType = (typeof SIZE_TYPES)[number];

export interface Size {
  readonly id: Uuid;
  readonly label: string;
  /** General order across all sizes, renumbered 1..n by the service. */
  readonly sortOrder: number;
  readonly sizeType: SizeType;
  readonly isActive: boolean;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface SizeInput {
  readonly label: string;
  readonly sizeType?: SizeType;
}

export const SIZE_LABEL_MAX = 20;

export const validateSizeInput = (
  input: SizeInput,
): { fields: { label: string; sizeType: SizeType }; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const fields = {
    label: requireText(errors, 'label', input.label, SIZE_LABEL_MAX),
    sizeType: oneOf(errors, 'sizeType', input.sizeType, SIZE_TYPES, 'other'),
  };
  return { fields, errors };
};

/** Same comparison the database uses: (size_type, label COLLATE NOCASE) on trimmed text. */
export const sameSize = (a: { label: string; sizeType: SizeType }, b: { label: string; sizeType: SizeType }): boolean =>
  a.sizeType === b.sizeType && a.label.trim().toLowerCase() === b.label.trim().toLowerCase();

/** Result of "delete" for a size, size set or model size: used records are deactivated instead (BR-18). */
export type RemovalOutcome = 'deleted' | 'deactivated';
