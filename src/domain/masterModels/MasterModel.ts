import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { GradingMethod } from '../grading/rules';
import { cleanText, oneOf, optionalText, requireText, type FieldErrors } from '../common/validation';

// Master models for reuse [SYS §20, BP §9, §11]; docs/03-data-model.md §12–13, §16.
// D-17: the structure of a master is never edited – a change is a new record in the same family.

export const MASTER_STATUSES = ['draft', 'active', 'archived'] as const;
export type MasterStatus = (typeof MASTER_STATUSES)[number];

export interface MasterModel {
  readonly id: Uuid;
  /** Shared by every version of the same master; equals the id of version 1. */
  readonly familyId: Uuid;
  readonly previousVersionId: Uuid | null;
  readonly name: string;
  readonly modelTypeId: Uuid;
  readonly categoryId: Uuid | null;
  /** D-14: automatic – the highest number in the family + 1. */
  readonly versionNumber: number;
  readonly status: MasterStatus;
  readonly sizeSetId: Uuid;
  readonly baseSizeId: Uuid;
  readonly createdFromModelId: Uuid | null;
  readonly notes: string | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface MasterParameter {
  readonly id: Uuid;
  readonly masterModelId: Uuid;
  readonly letter: string;
  readonly name: string;
  readonly dictionaryId: Uuid | null;
  readonly sortOrder: number;
  readonly baseValue: number | null;
  readonly gradingMethod: GradingMethod | null;
  readonly fixedIncrement: number | null;
  readonly notes: string | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface MasterGradingRule {
  readonly id: Uuid;
  readonly masterParameterId: Uuid;
  readonly fromSizeId: string;
  readonly toSizeId: string;
  readonly increment: number;
  readonly sortOrder: number;
  readonly notes: string | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface MasterParameterRules {
  readonly ranges: readonly MasterGradingRule[];
  readonly manual: readonly MasterGradingRule[];
}

export const MASTER_LIMITS = { name: 200, notes: 5000 } as const;

/** The only editable fields of a master (D-17). */
export interface MasterDetailsInput {
  readonly name: string;
  readonly status?: MasterStatus;
  readonly notes?: string | null;
}

export interface MasterDetailsFields {
  readonly name: string;
  readonly status: MasterStatus;
  readonly notes: string | null;
}

export const validateMasterDetails = (input: MasterDetailsInput): { fields: MasterDetailsFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const fields: MasterDetailsFields = {
    name: requireText(errors, 'name', input.name, MASTER_LIMITS.name),
    status: oneOf(errors, 'status', input.status, MASTER_STATUSES, 'active'),
    notes: optionalText(errors, 'notes', input.notes, MASTER_LIMITS.notes),
  };
  return { fields, errors };
};

/**
 * "Save as master" from a model card (BR-04, BR-05). `familyId` null = a new master (version 1);
 * otherwise a new version of that family. The size set is an existing one, or a new set made of the
 * model's active sizes when `sizeSetId` is null (D-20).
 */
export interface SaveAsMasterInput extends MasterDetailsInput {
  readonly modelId: string;
  readonly familyId?: string | null;
  readonly modelTypeId: string;
  readonly categoryId?: string | null;
  readonly sizeSetId?: string | null;
  readonly newSizeSetName?: string | null;
}

export interface SaveAsMasterFields extends MasterDetailsFields {
  readonly familyId: string | null;
  readonly modelTypeId: string;
  readonly categoryId: string | null;
  readonly sizeSetId: string | null;
  readonly newSizeSetName: string | null;
}

export const SIZE_SET_NAME_MAX = 100;

export const validateSaveAsMaster = (input: SaveAsMasterInput): { fields: SaveAsMasterFields; errors: FieldErrors } => {
  const { fields: details, errors } = validateMasterDetails(input);
  const modelTypeId = cleanText(input.modelTypeId);
  if (modelTypeId === null) errors['modelTypeId'] = 'required';
  const sizeSetId = cleanText(input.sizeSetId);
  const newSizeSetName = sizeSetId === null ? requireText(errors, 'newSizeSetName', input.newSizeSetName, SIZE_SET_NAME_MAX) : null;
  return {
    fields: {
      ...details,
      familyId: cleanText(input.familyId),
      modelTypeId: modelTypeId ?? '',
      categoryId: cleanText(input.categoryId),
      sizeSetId,
      newSizeSetName,
    },
    errors,
  };
};

/** [BP §11]: an active master needs a grading method on every parameter. Returns the letters that lack one. */
export const parametersWithoutMethod = (parameters: readonly { readonly letter: string; readonly gradingMethod: GradingMethod | null }[]): string[] =>
  parameters.filter((p) => p.gradingMethod === null).map((p) => p.letter);

/** D-30: only an active master is offered for creating a model. */
export const isUsableMaster = (master: Pick<MasterModel, 'status'>): boolean => master.status === 'active';

/** D-14 within a family. */
export const nextMasterVersion = (highest: number | null): number => (highest ?? 0) + 1;
