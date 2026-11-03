import { oneOf, optionalText, type FieldErrors } from '../common/validation';

// Correction marks after a sample [SYS §19; BR-14, BR-15]. D-04: a mark lives on the working table cell
// (and is copied into a version) – there is no separate corrections table, no previous / new value.

/** factory_deviation = grey (the factory did not sew by the table); professional_change = yellow (a deliberate change). */
export const CORRECTION_TYPES = ['factory_deviation', 'professional_change'] as const;
export type CorrectionType = (typeof CORRECTION_TYPES)[number];

export const CORRECTION_NOTE_MAX = 1000;

export interface CorrectionMark {
  readonly correctionType: CorrectionType;
  readonly correctionNote: string | null;
}

export interface CorrectionInput {
  readonly correctionType: string;
  readonly correctionNote?: string | null;
}

/** Type required; the note is optional text. */
export const validateCorrection = (input: CorrectionInput, errors: FieldErrors): CorrectionMark => {
  if (!input.correctionType) errors['correctionType'] = 'required';
  return {
    correctionType: oneOf(errors, 'correctionType', input.correctionType, CORRECTION_TYPES, 'factory_deviation'),
    correctionNote: optionalText(errors, 'correctionNote', input.correctionNote, CORRECTION_NOTE_MAX),
  };
};
