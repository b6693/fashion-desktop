import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { requireText, type FieldErrors } from '../common/validation';

// User-managed value lists: model types and model categories (D-25, docs/03-data-model.md §4א).

export interface LookupItem {
  readonly id: Uuid;
  readonly name: string;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export const LOOKUP_NAME_MAX = 100;

export const validateLookupName = (name: string): { name: string; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  return { name: requireText(errors, 'name', name, LOOKUP_NAME_MAX), errors };
};

/** Same comparison the database uses (COLLATE NOCASE on trimmed text). */
export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
