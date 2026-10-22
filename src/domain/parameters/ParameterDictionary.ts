import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { optionalText, requireText, type FieldErrors } from '../common/validation';

// Parameter library – common names for consistency; optional [SYS §14, BP §10]; docs/03-data-model.md §10.

/** D-16: centimetres only in the MVP. */
export const MEASUREMENT_UNIT = 'cm' as const;
export type MeasurementUnit = typeof MEASUREMENT_UNIT;

export interface DictionaryEntry {
  readonly id: Uuid;
  readonly name: string;
  readonly description: string | null;
  readonly unit: MeasurementUnit;
  /** Free text: length / width / depth… */
  readonly category: string | null;
  readonly isActive: boolean;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface DictionaryEntryInput {
  readonly name: string;
  readonly description?: string | null;
  readonly category?: string | null;
}

export const DICTIONARY_LIMITS = { name: 100, description: 1000, category: 50 } as const;

export const validateDictionaryEntryInput = (
  input: DictionaryEntryInput,
): { fields: { name: string; description: string | null; category: string | null }; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const fields = {
    name: requireText(errors, 'name', input.name, DICTIONARY_LIMITS.name),
    description: optionalText(errors, 'description', input.description, DICTIONARY_LIMITS.description),
    category: optionalText(errors, 'category', input.category, DICTIONARY_LIMITS.category),
  };
  return { fields, errors };
};
