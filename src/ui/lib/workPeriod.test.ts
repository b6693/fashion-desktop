import { describe, expect, it } from 'vitest';
import { workPeriodRange, type WorkPeriodChoice } from './workPeriod';

// D-44: periods of the hours columns – local calendar boundaries, as UTC instants, [from, to).

const local = (year: number, month: number, day: number) => new Date(year, month - 1, day).toISOString();
const choice = (period: WorkPeriodChoice['period'], from = '', to = ''): WorkPeriodChoice => ({ period, from, to });
const now = new Date(2026, 10, 30, 15, 45); // 30/11/2026, local time

describe('work periods (D-44)', () => {
  it('this month, last month and this year are whole local months / year', () => {
    expect(workPeriodRange(choice('month'), now)).toEqual({ from: local(2026, 11, 1), to: local(2026, 12, 1) });
    expect(workPeriodRange(choice('lastMonth'), now)).toEqual({ from: local(2026, 10, 1), to: local(2026, 11, 1) });
    expect(workPeriodRange(choice('year'), now)).toEqual({ from: local(2026, 1, 1), to: local(2027, 1, 1) });
  });

  it('in January, last month is December of the year before; "all" has no limits', () => {
    expect(workPeriodRange(choice('lastMonth'), new Date(2027, 0, 5))).toEqual({ from: local(2026, 12, 1), to: local(2027, 1, 1) });
    expect(workPeriodRange(choice('all'), now)).toEqual({ from: null, to: null });
  });

  it('a range includes its last day; an empty side is open; a reversed range is refused', () => {
    expect(workPeriodRange(choice('range', '2026-11-01', '2026-11-15'), now)).toEqual({ from: local(2026, 11, 1), to: local(2026, 11, 16) });
    expect(workPeriodRange(choice('range', '2026-11-10', '2026-11-10'), now)).toEqual({ from: local(2026, 11, 10), to: local(2026, 11, 11) });
    expect(workPeriodRange(choice('range', '2026-11-01', ''), now)).toEqual({ from: local(2026, 11, 1), to: null });
    expect(workPeriodRange(choice('range', '', ''), now)).toEqual({ from: null, to: null });
    expect(workPeriodRange(choice('range', '2026-11-15', '2026-11-01'), now)).toBeNull();
  });
});
