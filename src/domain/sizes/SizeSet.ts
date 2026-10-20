import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { cleanText, optionalText, requireText, type FieldErrors } from '../common/validation';

// Size sets used as templates [BP §14–15]; docs/03-data-model.md §7–8.

export interface SizeSet {
  readonly id: Uuid;
  readonly name: string;
  readonly defaultBaseSizeId: Uuid | null;
  readonly notes: string | null;
  readonly isActive: boolean;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface SizeSetItem {
  readonly id: Uuid;
  readonly sizeSetId: Uuid;
  readonly sizeId: Uuid;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

/** A set is saved together with its sizes, in the given order. */
export interface SizeSetInput {
  readonly name: string;
  readonly notes?: string | null;
  readonly sizeIds: readonly string[];
  readonly defaultBaseSizeId?: string | null;
}

export interface SizeSetFields {
  readonly name: string;
  readonly notes: string | null;
  readonly sizeIds: readonly string[];
  readonly defaultBaseSizeId: string | null;
}

export const SIZE_SET_LIMITS = { name: 100, notes: 2000 } as const;

/** Field-level validation; whether the sizes exist and are active is checked by the use case. */
export const validateSizeSetInput = (input: SizeSetInput): { fields: SizeSetFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const sizeIds = input.sizeIds.map((id) => id.trim()).filter((id) => id !== '');
  const defaultBaseSizeId = cleanText(input.defaultBaseSizeId);
  if (sizeIds.length === 0) errors['sizeIds'] = 'required';
  else if (new Set(sizeIds).size !== sizeIds.length) errors['sizeIds'] = 'duplicate';
  // The default base size must be one of the set's sizes – removing it is blocked until replaced.
  if (defaultBaseSizeId !== null && !sizeIds.includes(defaultBaseSizeId)) errors['defaultBaseSizeId'] = 'base_not_in_sizes';
  const fields: SizeSetFields = {
    name: requireText(errors, 'name', input.name, SIZE_SET_LIMITS.name),
    notes: optionalText(errors, 'notes', input.notes, SIZE_SET_LIMITS.notes),
    sizeIds,
    defaultBaseSizeId,
  };
  return { fields, errors };
};
