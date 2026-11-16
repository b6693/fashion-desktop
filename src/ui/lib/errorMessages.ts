import type { AppError } from '../../shared/AppError';
import { he } from '../i18n/he';

const messages: Readonly<Record<string, string>> = he.errors;

// CONFLICT_FOREIGN_KEY (BR-18) and rule violations (VALIDATION_FAILED, e.g. D-20) carry a `reason`
// from the use case with a more specific message.
const reasons: Readonly<Record<string, string>> = {
  ...he.rules,
  client_has_seasons: he.clients.deleteBlocked,
  client_has_models: he.clients.deleteBlocked,
  season_has_models: he.seasons.deleteBlocked,
  lookup_in_use: he.lookups.deleteBlocked,
  model_has_versions: he.models.deleteBlocked,
  model_has_duplicates: he.models.deleteBlocked,
  model_is_master_source: he.models.deleteBlocked,
  model_has_payments: he.models.deleteBlocked,
  model_has_time_entries: he.models.deleteBlocked,
  client_has_payments: he.clients.deleteBlocked,
  season_has_payments: he.seasons.deleteBlocked,
  season_has_product_files: he.seasons.deleteBlocked,
  product_file_has_models: he.productFiles.deleteBlocked,
};

/** Hebrew message for an AppError code; unknown codes fall back to the generic message. */
export const errorMessage = (error: AppError): string => {
  const reason = error.details?.['reason'];
  if (typeof reason === 'string' && reasons[reason] !== undefined) {
    // {count}, {text}… come from the error details.
    return reasons[reason].replace(/\{(\w+)\}/g, (match, key: string) => String(error.details?.[key] ?? match));
  }
  return messages[error.code] ?? he.errors.INTERNAL;
};
