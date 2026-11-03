import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { oneOf, optionalText, type FieldErrors } from '../common/validation';
import type { CorrectionType } from '../corrections/Correction';

// A version is a frozen snapshot of the working table [SYS §18, BP §21–22]; docs/03-data-model.md §18–19.
// Only its status and notes change after creation; it is never deleted (D-23).

export const VERSION_STATUSES = ['draft', 'sent_for_sample', 'awaiting_corrections', 'approved', 'sent_to_production'] as const;
export type VersionStatus = (typeof VERSION_STATUSES)[number];

export const VERSION_NOTES_MAX = 2000;

export interface MeasurementVersion {
  readonly id: Uuid;
  readonly modelId: Uuid;
  /** D-14: automatic – the highest existing number + 1. */
  readonly versionNumber: number;
  readonly status: VersionStatus;
  readonly notes: string | null;
  readonly baseSizeId: Uuid;
  readonly baseSizeLabel: string;
  readonly modelNameSnapshot: string;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

/** One frozen cell: a copy of the values, not a reference [BP §22]. */
export interface VersionValue {
  readonly id: Uuid;
  readonly versionId: Uuid;
  readonly sourceModelParameterId: Uuid;
  readonly letter: string;
  readonly parameterName: string;
  readonly parameterSortOrder: number;
  readonly sizeId: Uuid;
  readonly sizeLabel: string;
  readonly sizeSortOrder: number;
  readonly value: number;
  readonly correctionType: CorrectionType | null;
  readonly correctionNote: string | null;
  readonly createdAt: IsoDateTime;
}

export interface VersionInput {
  readonly status: string;
  readonly notes?: string | null;
}

export interface VersionFields {
  readonly status: VersionStatus;
  readonly notes: string | null;
}

/** Status required (default "draft" in the dialog); notes optional. */
export const validateVersionInput = (input: VersionInput, errors: FieldErrors): VersionFields => {
  if (!input.status) errors['status'] = 'required';
  return {
    status: oneOf(errors, 'status', input.status, VERSION_STATUSES, 'draft'),
    notes: optionalText(errors, 'notes', input.notes, VERSION_NOTES_MAX),
  };
};

/** D-14: the next number of a model's versions. */
export const nextVersionNumber = (highest: number | null): number => (highest ?? 0) + 1;
