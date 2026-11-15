import type { IsoDate, IsoDateTime } from '../../shared/time';

export interface Clock {
  now(): IsoDateTime;
  /** Today's date where the user is (local calendar day) – e.g. for overdue charges (D-22). */
  today(): IsoDate;
}
