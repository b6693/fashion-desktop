import { describe, expect, it } from 'vitest';
import { PIE_TOP, pieParts, slicePath } from './pie';

// D-44: the client pie of the home page – at most five named slices and "others"; slice paths clockwise from 12.

const rows = (values: number[]) => values.map((value, i) => ({ id: `c${i}`, name: `לקוחה ${i}`, value }));

describe('pie parts (D-44)', () => {
  it('largest first, shares of the whole, consecutive turns; clients without time are left out', () => {
    const parts = pieParts(rows([30, 0, 90]), 'אחרות');
    expect(parts.map((p) => [p.id, p.value, p.share, p.start, p.end])).toEqual([
      ['c2', 90, 0.75, 0, 0.75],
      ['c0', 30, 0.25, 0.75, 1],
    ]);
  });

  it(`more than ${PIE_TOP} clients: the rest fold into one grey "others" part with its count`, () => {
    const parts = pieParts(rows([70, 60, 50, 40, 30, 20, 10]), 'אחרות');
    expect(parts).toHaveLength(PIE_TOP + 1);
    expect(parts.at(-1)).toMatchObject({ id: null, name: 'אחרות', value: 30, count: 2 });
    expect(parts.at(-1)?.end).toBeCloseTo(1);
  });

  it('ties are ordered by name; no time at all – no parts', () => {
    expect(pieParts([{ id: 'b', name: 'ב', value: 5 }, { id: 'a', name: 'א', value: 5 }], 'אחרות').map((p) => p.id)).toEqual(['a', 'b']);
    expect(pieParts(rows([0, 0]), 'אחרות')).toEqual([]);
  });
});

describe('slice paths', () => {
  it('a quarter from 12 o\'clock goes clockwise to 3 o\'clock; more than half uses the large arc', () => {
    expect(slicePath(80, 80, 78, 0, 0.25)).toBe('M 80 80 L 80 2 A 78 78 0 0 1 158 80 Z');
    expect(slicePath(80, 80, 78, 0, 0.75)).toBe('M 80 80 L 80 2 A 78 78 0 1 1 2 80 Z');
  });

  it('the whole circle is not a path (a circle is drawn instead)', () => {
    expect(slicePath(80, 80, 78, 0, 1)).toBeNull();
  });
});
