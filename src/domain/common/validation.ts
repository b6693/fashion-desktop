// Pure validation helpers shared by all entities. Field errors travel to the UI as codes
// (AppError VALIDATION_FAILED, details = { field: code }); the UI turns codes into Hebrew text.

export type FieldErrorCode =
  | 'required'
  | 'too_long'
  | 'invalid_email'
  | 'invalid_phone'
  | 'invalid_year'
  | 'invalid_date'
  | 'end_before_start'
  | 'invalid_value'
  | 'duplicate'
  | 'not_found'
  | 'inactive'
  | 'season_not_in_client'
  | 'base_not_in_sizes'
  | 'invalid_number'
  | 'negative'
  | 'range_order';

export type FieldErrors = Record<string, FieldErrorCode>;

export const hasErrors = (errors: FieldErrors): boolean => Object.keys(errors).length > 0;

/** Trims; empty text becomes null. */
export const cleanText = (value: string | null | undefined): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
};

export const requireText = (errors: FieldErrors, field: string, value: string | null | undefined, max: number): string => {
  const text = cleanText(value);
  if (text === null) {
    errors[field] = 'required';
    return '';
  }
  if (text.length > max) errors[field] = 'too_long';
  return text;
};

export const optionalText = (
  errors: FieldErrors,
  field: string,
  value: string | null | undefined,
  max: number,
): string | null => {
  const text = cleanText(value);
  if (text !== null && text.length > max) errors[field] = 'too_long';
  return text;
};

export const oneOf = <T extends string>(
  errors: FieldErrors,
  field: string,
  value: string | null | undefined,
  allowed: readonly T[],
  fallback: T,
): T => {
  if (value === null || value === undefined || value === '') return fallback;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  errors[field] = 'invalid_value';
  return fallback;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD that is a real calendar date. */
export const isIsoDate = (value: string): boolean => {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** YYYY-MM with a month 01–12. */
export const isIsoMonth = (value: string): boolean => ISO_MONTH.test(value);

export const optionalMonth = (errors: FieldErrors, field: string, value: string | null | undefined): string | null => {
  const text = cleanText(value);
  if (text !== null && !isIsoMonth(text)) errors[field] = 'invalid_date';
  return text;
};

export const optionalDate = (errors: FieldErrors, field: string, value: string | null | undefined): string | null => {
  const text = cleanText(value);
  if (text !== null && !isIsoDate(text)) errors[field] = 'invalid_date';
  return text;
};
