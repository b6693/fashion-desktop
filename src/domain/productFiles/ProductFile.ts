import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { cleanText, oneOf, optionalText, requireText, type FieldErrors } from '../common/validation';

// Product files [SYS §21, BP §8]; docs/03-data-model.md §21–22א; BR-20, D-06, D-09.

export const PRODUCT_FILE_STATUSES = ['draft', 'active', 'completed', 'archived'] as const;
export type ProductFileStatus = (typeof PRODUCT_FILE_STATUSES)[number];

export interface ProductFile {
  readonly id: Uuid;
  readonly clientId: Uuid;
  readonly seasonId: Uuid;
  readonly name: string;
  readonly status: ProductFileStatus;
  readonly notes: string | null;
  /** D-09: an existing workspace folder linked to the product file; never created by the program. */
  readonly folderFileReferenceId: Uuid | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

/** A model in a product file; D-06: a model is in one product file at most. */
export interface ProductFileModel {
  readonly id: Uuid;
  readonly productFileId: Uuid;
  readonly modelId: Uuid;
  readonly sortOrder: number;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

/** A linked file (mostly PDF) of a product file. */
export interface ProductFileFile {
  readonly id: Uuid;
  readonly productFileId: Uuid;
  readonly fileReferenceId: Uuid;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface ProductFileInput {
  readonly clientId: string;
  readonly seasonId: string;
  readonly name: string;
  readonly status?: string | null;
  readonly notes?: string | null;
}

export interface ProductFileFields {
  readonly clientId: string;
  readonly seasonId: string;
  readonly name: string;
  readonly status: ProductFileStatus;
  readonly notes: string | null;
}

export const PRODUCT_FILE_LIMITS = { name: 200, notes: 2000 } as const;

/** Field checks only; the season belonging to the client is checked by the use case. */
export const validateProductFileInput = (input: ProductFileInput): { fields: ProductFileFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const clientId = cleanText(input.clientId);
  const seasonId = cleanText(input.seasonId);
  if (clientId === null) errors['clientId'] = 'required';
  if (seasonId === null) errors['seasonId'] = 'required';
  const fields: ProductFileFields = {
    clientId: clientId ?? '',
    seasonId: seasonId ?? '',
    name: requireText(errors, 'name', input.name, PRODUCT_FILE_LIMITS.name),
    status: oneOf(errors, 'status', input.status, PRODUCT_FILE_STATUSES, 'draft'),
    notes: optionalText(errors, 'notes', input.notes, PRODUCT_FILE_LIMITS.notes),
  };
  return { fields, errors };
};
