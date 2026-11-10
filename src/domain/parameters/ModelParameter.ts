import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import type { GradingMethod } from '../grading/rules';
import { cleanText, optionalText, requireText, type FieldErrors } from '../common/validation';

// Measuring points of a model [SYS §13, §15–16; BP §12]; docs/03-data-model.md §11.
// The letter is a label only – the record is the parameter's identity [SYS §13].

export const PARAMETER_SOURCES = ['manual', 'master', 'duplicate', 'historical_import'] as const;
export type ParameterSource = (typeof PARAMETER_SOURCES)[number];

export interface ModelParameter {
  readonly id: Uuid;
  readonly modelId: Uuid;
  readonly letter: string;
  readonly name: string;
  readonly dictionaryId: Uuid | null;
  readonly sortOrder: number;
  readonly source: ParameterSource;
  /** The master parameter it was copied from (BR-02); null when that master is gone or for other sources. */
  readonly sourceMasterParameterId: Uuid | null;
  /** The parameter it was duplicated from (BR-03). */
  readonly sourceModelParameterId: Uuid | null;
  /** Value at the base size; required for calculation (BR-08d). Full precision (D-16). */
  readonly baseValue: number | null;
  readonly gradingMethod: GradingMethod | null;
  /** Used only when gradingMethod = fixed. */
  readonly fixedIncrement: number | null;
  readonly notes: string | null;
  /** Soft delete for a parameter used in a version or correction (BR-19, stage 5). */
  readonly removedAt: IsoDateTime | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface ParameterInput {
  readonly letter: string;
  readonly name: string;
  /** Set when the name was taken from the library; the name is copied (BR-19). */
  readonly dictionaryId?: string | null;
  readonly notes?: string | null;
}

export interface ParameterFields {
  readonly letter: string;
  readonly name: string;
  readonly dictionaryId: string | null;
  readonly notes: string | null;
}

export const PARAMETER_LIMITS = { letter: 5, name: 200, notes: 2000 } as const;

export const validateParameterInput = (input: ParameterInput): { fields: ParameterFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const fields: ParameterFields = {
    letter: requireText(errors, 'letter', input.letter, PARAMETER_LIMITS.letter),
    name: requireText(errors, 'name', input.name, PARAMETER_LIMITS.name),
    dictionaryId: cleanText(input.dictionaryId),
    notes: optionalText(errors, 'notes', input.notes, PARAMETER_LIMITS.notes),
  };
  return { fields, errors };
};

/** Duplicate letters are compared ignoring case and spaces ("a" = "A"); allowed only after confirmation [BP §38.10]. */
export const sameLetter = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Base value: empty clears it; otherwise a finite number, not negative (docs/02-ui-spec.md §8.5). */
export const validateBaseValue = (value: number | null): 'invalid_number' | 'negative' | null => {
  if (value === null) return null;
  if (!Number.isFinite(value)) return 'invalid_number';
  return value < 0 ? 'negative' : null;
};
