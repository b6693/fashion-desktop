import type { IsoDateTime } from '../../shared/time';

export interface Clock {
  now(): IsoDateTime;
}
