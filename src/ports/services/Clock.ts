import type { IsoDate, IsoDateTime } from '../../shared/time';

export interface Clock {
  now(): IsoDateTime;
  /** Today's date where the user is (local calendar day) – e.g. for overdue charges (D-22). */
  today(): IsoDate;
  /** Local date and time for names the user sees, "2026-11-16_081530" (backup folders – D-08). */
  localStamp(): string;
}
