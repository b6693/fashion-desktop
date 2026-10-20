import type { AppError } from '../../shared/AppError';
import { he } from '../i18n/he';

export type FieldErrorMessages = Readonly<Record<string, string>>;

const codes: Readonly<Record<string, string>> = he.fieldErrors;

/**
 * Turns VALIDATION_FAILED details ({ field: code }) into Hebrew messages per field.
 * `duplicates` gives the screen-specific text for a duplicate value (docs/02-ui-spec.md).
 */
export const fieldErrorMessages = (
  error: AppError | null,
  duplicates: Readonly<Record<string, string>> = {},
): FieldErrorMessages => {
  if (error?.code !== 'VALIDATION_FAILED' || error.details === undefined) return {};
  const messages: Record<string, string> = {};
  for (const [field, code] of Object.entries(error.details)) {
    // `reason` marks a rule violation, not a field (errorMessages.ts).
    if (typeof code !== 'string' || field === 'reason') continue;
    messages[field] = (code === 'duplicate' ? duplicates[field] : undefined) ?? codes[code] ?? he.fieldErrors.invalid_value;
  }
  return messages;
};
