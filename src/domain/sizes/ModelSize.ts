import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { cleanText, type FieldErrors } from '../common/validation';

// The independent size list of each model [SYS §8, BP §15A]; docs/03-data-model.md §9.

export const MODEL_SIZE_SOURCES = ['size_set', 'manual', 'historical_import'] as const;
export type ModelSizeSource = (typeof MODEL_SIZE_SOURCES)[number];

export interface ModelSize {
  readonly id: Uuid;
  readonly modelId: Uuid;
  readonly sizeId: Uuid;
  /** Order inside the model, kept contiguous 1..n; sets the grading order [BP §34.1]. */
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly source: ModelSizeSource | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

/** Sizes chosen when creating a model (D-20): a set is optional, the base size is required. */
export interface ModelSizesInput {
  readonly sizeSetId?: string | null;
  /** In model order. */
  readonly sizeIds: readonly string[];
  readonly baseSizeId: string;
}

export interface ModelSizesFields {
  readonly sizeSetId: string | null;
  readonly sizeIds: readonly string[];
  readonly baseSizeId: string;
}

/**
 * D-20 / BR-01: at least one size, no size twice, and a base size that is one of the chosen sizes.
 * Existence and activity of the sizes and the set are checked by the use case.
 */
export const validateModelSizes = (input: ModelSizesInput): { fields: ModelSizesFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const sizeIds = input.sizeIds.map((id) => id.trim()).filter((id) => id !== '');
  const baseSizeId = cleanText(input.baseSizeId);
  if (sizeIds.length === 0) errors['sizeIds'] = 'required';
  else if (new Set(sizeIds).size !== sizeIds.length) errors['sizeIds'] = 'duplicate';
  if (baseSizeId === null) errors['baseSizeId'] = 'required';
  else if (sizeIds.length > 0 && !sizeIds.includes(baseSizeId)) errors['baseSizeId'] = 'base_not_in_sizes';
  return { fields: { sizeSetId: cleanText(input.sizeSetId), sizeIds, baseSizeId: baseSizeId ?? '' }, errors };
};

/**
 * BR-06: index at which a new size goes in the model list – after every size whose general order
 * is lower or equal, so it lands "in place" between the existing sizes (e.g. 14 after 12).
 * `existing` is the model list in model order, each with its general `sizes.sort_order`.
 */
export const insertionIndex = (existing: readonly { readonly generalOrder: number }[], generalOrder: number): number => {
  let index = 0;
  for (const [position, size] of existing.entries()) if (size.generalOrder <= generalOrder) index = position + 1;
  return index;
};

/** Moves the item at `index` one place up or down; returns the same array when it cannot move. */
export const moveItem = <T>(items: readonly T[], index: number, direction: 'up' | 'down'): readonly T[] => {
  const target = direction === 'up' ? index - 1 : index + 1;
  const current = items[index];
  const neighbour = items[target];
  if (current === undefined || neighbour === undefined) return items;
  const moved = [...items];
  moved[index] = neighbour;
  moved[target] = current;
  return moved;
};
