import type { Uuid } from '../../shared/ids';
import { isIsoDateTime, type IsoDateTime } from '../../shared/time';
import { cleanText, oneOf, optionalText, type FieldErrors } from '../common/validation';

// Time tracking [SYS §23, BP §23A]; docs/03-data-model.md §24; BR-22, D-21, D-25.

/** D-25: a fixed list (2026-11-15). */
export const WORK_TYPES = ['drafting', 'size_chart', 'grading', 'sample', 'corrections', 'product_file', 'other'] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export interface TimeEntry {
  readonly id: Uuid;
  readonly modelId: Uuid;
  readonly startedAt: IsoDateTime;
  /** Null while the timer runs. */
  readonly endedAt: IsoDateTime | null;
  /** Set when it ends; null while the timer runs. */
  readonly durationMinutes: number | null;
  readonly workType: WorkType | null;
  readonly note: string | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

/** Manual entry or edit (D-21). An end of null keeps a running timer running. */
export interface TimeEntryInput {
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly workType?: string | null;
  readonly note?: string | null;
}

export interface TimeEntryFields {
  readonly startedAt: IsoDateTime;
  readonly endedAt: IsoDateTime | null;
  readonly workType: WorkType | null;
  readonly note: string | null;
}

export const TIME_NOTE_MAX = 1000;

/** BR-22: whole minutes, rounded. */
export const minutesBetween = (start: IsoDateTime, end: IsoDateTime): number => Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60_000));

/** A work type or none ("" and null are none). */
const workTypeOf = (errors: FieldErrors, value: string | null | undefined): WorkType | null =>
  cleanText(value) === null ? null : oneOf(errors, 'workType', value, WORK_TYPES, 'other');

export const validateTimeEntryInput = (input: TimeEntryInput): { fields: TimeEntryFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const start = cleanText(input.startedAt);
  const end = cleanText(input.endedAt);
  if (start === null) errors['startedAt'] = 'required';
  else if (!isIsoDateTime(start)) errors['startedAt'] = 'invalid_date';
  if (end !== null && !isIsoDateTime(end)) errors['endedAt'] = 'invalid_date';
  if (start !== null && end !== null && errors['startedAt'] === undefined && errors['endedAt'] === undefined && end < start) errors['endedAt'] = 'end_before_start';
  const fields: TimeEntryFields = {
    startedAt: (start ?? '') as IsoDateTime,
    endedAt: end as IsoDateTime | null,
    workType: workTypeOf(errors, input.workType),
    note: optionalText(errors, 'note', input.note, TIME_NOTE_MAX),
  };
  return { fields, errors };
};

/** Sum of finished entries (BR-22). */
export const totalMinutes = (entries: readonly Pick<TimeEntry, 'durationMinutes'>[]): number => entries.reduce((sum, e) => sum + (e.durationMinutes ?? 0), 0);
