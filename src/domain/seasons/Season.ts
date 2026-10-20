import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';
import { oneOf, optionalDate, optionalText, requireText, type FieldErrors } from '../common/validation';

// Seasons [SYS §7, BP §6]; docs/03-data-model.md §3.

export const SEASON_STATUSES = ['active', 'ended', 'archived'] as const;
export type SeasonStatus = (typeof SEASON_STATUSES)[number];

export interface Season {
  readonly id: Uuid;
  readonly clientId: Uuid;
  readonly name: string;
  readonly code: string | null;
  readonly year: number | null;
  readonly status: SeasonStatus;
  /** YYYY-MM-DD */
  readonly startDate: string | null;
  /** YYYY-MM-DD */
  readonly endDate: string | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface SeasonInput {
  readonly name: string;
  readonly code?: string | null;
  /** NaN (unparseable text from a form) is reported as invalid_year. */
  readonly year?: number | null;
  readonly status?: SeasonStatus;
  readonly startDate?: string | null;
  readonly endDate?: string | null;
}

export type SeasonFields = Pick<Season, 'name' | 'code' | 'year' | 'status' | 'startDate' | 'endDate'>;

export const SEASON_LIMITS = { name: 200, code: 50 } as const;

/** Validation per docs/02-ui-spec.md §4: name required, 4-digit year, end ≥ start. */
export const validateSeasonInput = (input: SeasonInput): { fields: SeasonFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const year = input.year ?? null;
  if (year !== null && !(Number.isInteger(year) && year >= 1000 && year <= 9999)) errors['year'] = 'invalid_year';

  const fields: SeasonFields = {
    name: requireText(errors, 'name', input.name, SEASON_LIMITS.name),
    code: optionalText(errors, 'code', input.code, SEASON_LIMITS.code),
    year: errors['year'] === undefined ? year : null,
    status: oneOf(errors, 'status', input.status, SEASON_STATUSES, 'active'),
    startDate: optionalDate(errors, 'startDate', input.startDate),
    endDate: optionalDate(errors, 'endDate', input.endDate),
  };
  if (
    fields.startDate !== null &&
    fields.endDate !== null &&
    errors['startDate'] === undefined &&
    errors['endDate'] === undefined &&
    fields.endDate < fields.startDate
  ) {
    errors['endDate'] = 'end_before_start';
  }
  return { fields, errors };
};
