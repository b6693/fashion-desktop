// D-44: the client pie of the home page – which parts it shows and the SVG path of each slice.

/** At most this many named slices; the rest fold into one "others" slice (six slices at most). */
export const PIE_TOP = 5;

export interface PieRow {
  readonly id: string;
  readonly name: string;
  readonly value: number;
}

export interface PiePart {
  /** A client id, or null for the folded "others". */
  readonly id: string | null;
  readonly name: string;
  readonly value: number;
  /** How many rows the part stands for (1 for a named one). */
  readonly count: number;
  /** 0–1 of the whole. */
  readonly share: number;
  /** Clockwise from 12 o'clock, in turns (0–1). */
  readonly start: number;
  readonly end: number;
}

/** Rows with a value, largest first (ties by name); the first PIE_TOP named, the rest one "others" part. */
export const pieParts = (rows: readonly PieRow[], othersName: string): PiePart[] => {
  const sorted = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'he'));
  const total = sorted.reduce((sum, r) => sum + r.value, 0);
  if (total === 0) return [];
  const named = sorted.slice(0, PIE_TOP).map((r) => ({ id: r.id as string | null, name: r.name, value: r.value, count: 1 }));
  const rest = sorted.slice(PIE_TOP);
  const parts = rest.length > 0 ? [...named, { id: null, name: othersName, value: rest.reduce((s, r) => s + r.value, 0), count: rest.length }] : named;
  let at = 0;
  return parts.map((p) => {
    const share = p.value / total;
    const part = { ...p, share, start: at, end: at + share };
    at += share;
    return part;
  });
};

const round = (n: number): string => String(Math.round(n * 100) / 100);

/** A slice from `start` to `end` turns, clockwise from 12 o'clock; null for a whole circle (draw a circle instead). */
export const slicePath = (cx: number, cy: number, r: number, start: number, end: number): string | null => {
  if (end - start >= 1 - 1e-9) return null;
  const point = (turn: number) => [cx + r * Math.sin(turn * 2 * Math.PI), cy - r * Math.cos(turn * 2 * Math.PI)] as const;
  const [x0, y0] = point(start);
  const [x1, y1] = point(end);
  const large = end - start > 0.5 ? 1 : 0;
  return `M ${round(cx)} ${round(cy)} L ${round(x0)} ${round(y0)} A ${r} ${r} 0 ${large} 1 ${round(x1)} ${round(y1)} Z`;
};
