import type { IsoDateTime } from '../../shared/time';

// D-44: the period of the hours columns, in local calendar days, turned into UTC instants for the query.

export const WORK_PERIODS = ['month', 'lastMonth', 'year', 'all', 'range'] as const;
export type WorkPeriod = (typeof WORK_PERIODS)[number];

export interface WorkPeriodChoice {
  readonly period: WorkPeriod;
  /** YYYY-MM-DD, for "range"; empty = open on that side. */
  readonly from: string;
  readonly to: string;
}

export interface WorkRange {
  readonly from: IsoDateTime | null;
  readonly to: IsoDateTime | null;
}

const iso = (date: Date): IsoDateTime => date.toISOString() as IsoDateTime;

/** YYYY-MM-DD → local midnight; null when empty or not a date. */
const localDay = (text: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * [from, to) as UTC instants: whole local months / year; a range includes its last day. Null when the range
 * ends before it starts – the caller shows why.
 */
export const workPeriodRange = (choice: WorkPeriodChoice, now: Date = new Date()): WorkRange | null => {
  const year = now.getFullYear();
  const month = now.getMonth();
  switch (choice.period) {
    case 'month':
      return { from: iso(new Date(year, month, 1)), to: iso(new Date(year, month + 1, 1)) };
    case 'lastMonth':
      return { from: iso(new Date(year, month - 1, 1)), to: iso(new Date(year, month, 1)) };
    case 'year':
      return { from: iso(new Date(year, 0, 1)), to: iso(new Date(year + 1, 0, 1)) };
    case 'all':
      return { from: null, to: null };
    case 'range': {
      const from = localDay(choice.from);
      const last = localDay(choice.to);
      if (from && last && last < from) return null;
      const to = last ? new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1) : null;
      return { from: from ? iso(from) : null, to: to ? iso(to) : null };
    }
  }
};
