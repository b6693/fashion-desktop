import { toIsoDateTime, type IsoDateTime } from '../../../shared/time';
import type { Clock } from '../../../ports/services/Clock';

export class SystemClock implements Clock {
  now(): IsoDateTime {
    return toIsoDateTime(new Date());
  }
}
