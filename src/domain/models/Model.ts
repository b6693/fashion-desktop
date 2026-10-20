import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { cleanText, oneOf, optionalText, requireText, type FieldErrors } from '../common/validation';

// Models [SYS §8–9, BP §7]; docs/03-data-model.md §4. Stage 1 columns only – sizes, sources and
// files are added in stages 2, 6 and 7.

/** [SYS §9] – order matters for display. */
export const MODEL_STATUSES = [
  'draft',
  'in_progress',
  'awaiting_sample',
  'awaiting_corrections',
  'approved',
  'sent_to_production',
  'completed',
] as const;
export type ModelStatus = (typeof MODEL_STATUSES)[number];

/** "Open" = every status except completed (docs/02-ui-spec.md §5). */
export const isOpenStatus = (status: ModelStatus): boolean => status !== 'completed';

export const MODEL_SOURCE_TYPES = ['scratch', 'master', 'duplicate', 'historical_import'] as const;
export type ModelSourceType = (typeof MODEL_SOURCE_TYPES)[number];

export interface Model {
  readonly id: Uuid;
  readonly clientId: Uuid;
  readonly seasonId: Uuid;
  readonly name: string;
  readonly modelNumber: string | null;
  readonly status: ModelStatus;
  readonly modelTypeId: Uuid;
  readonly categoryId: Uuid | null;
  readonly sourceType: ModelSourceType;
  readonly notes: string | null;
  /** D-23: archive is separate from status; null = not archived. */
  readonly archivedAt: IsoDateTime | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

/** Editable fields (create and update). The client is fixed at creation. */
export interface ModelInput {
  readonly seasonId: string;
  readonly name: string;
  readonly modelNumber?: string | null;
  readonly status?: ModelStatus;
  readonly modelTypeId: string;
  readonly categoryId?: string | null;
  readonly notes?: string | null;
}

export interface NewModelInput extends ModelInput {
  readonly clientId: string;
}

export interface ModelFields {
  readonly seasonId: string;
  readonly name: string;
  readonly modelNumber: string | null;
  readonly status: ModelStatus;
  readonly modelTypeId: string;
  readonly categoryId: string | null;
  readonly notes: string | null;
}

export const MODEL_LIMITS = { name: 200, modelNumber: 50, notes: 5000 } as const;

/** Field-level validation only; references (season, type, category) are checked by the use case. */
export const validateModelInput = (input: ModelInput): { fields: ModelFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const seasonId = cleanText(input.seasonId);
  const modelTypeId = cleanText(input.modelTypeId);
  if (seasonId === null) errors['seasonId'] = 'required';
  if (modelTypeId === null) errors['modelTypeId'] = 'required';
  const fields: ModelFields = {
    seasonId: seasonId ?? '',
    name: requireText(errors, 'name', input.name, MODEL_LIMITS.name),
    modelNumber: optionalText(errors, 'modelNumber', input.modelNumber, MODEL_LIMITS.modelNumber),
    status: oneOf(errors, 'status', input.status, MODEL_STATUSES, 'draft'),
    modelTypeId: modelTypeId ?? '',
    categoryId: cleanText(input.categoryId),
    notes: optionalText(errors, 'notes', input.notes, MODEL_LIMITS.notes),
  };
  return { fields, errors };
};
