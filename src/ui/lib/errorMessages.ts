import type { AppError } from '../../shared/AppError';
import { he } from '../i18n/he';

const messages: Readonly<Record<string, string>> = he.errors;

// CONFLICT_FOREIGN_KEY carries a `reason` from the use case (BR-18) with a more specific message.
const reasons: Readonly<Record<string, string>> = {
  client_has_seasons: he.clients.deleteBlocked,
  client_has_models: he.clients.deleteBlocked,
  season_has_models: he.seasons.deleteBlocked,
  lookup_in_use: he.lookups.deleteBlocked,
};

/** Hebrew message for an AppError code; unknown codes fall back to the generic message. */
export const errorMessage = (error: AppError): string => {
  const reason = error.details?.['reason'];
  if (typeof reason === 'string' && reasons[reason] !== undefined) return reasons[reason];
  return messages[error.code] ?? he.errors.INTERNAL;
};
