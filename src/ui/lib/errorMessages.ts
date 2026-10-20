import type { AppError } from '../../shared/AppError';
import { he } from '../i18n/he';

const messages: Readonly<Record<string, string>> = he.errors;

/** Hebrew message for an AppError code; unknown codes fall back to the generic message. */
export const errorMessage = (error: AppError): string => messages[error.code] ?? he.errors.INTERNAL;
