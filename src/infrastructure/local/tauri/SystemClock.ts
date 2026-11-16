import { toIsoDateTime, type IsoDate, type IsoDateTime } from '../../../shared/time';
import type { Clock } from '../../../ports/services/Clock';

export class SystemClock implements Clock {
  now(): IsoDateTime {
    return toIsoDateTime(new Date());
  }

  /** The local calendar day of this computer (not UTC). */
  today(): IsoDate {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` as IsoDate;
  }

  localStamp(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }
}
