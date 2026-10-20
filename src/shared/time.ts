/** ISO-8601 UTC timestamp with a trailing Z, e.g. 2026-10-19T09:30:00.000Z. */
export type IsoDateTime = string & { readonly __brand: 'IsoDateTime' };

/** Date only, YYYY-MM-DD. */
export type IsoDate = string & { readonly __brand: 'IsoDate' };

const ISO_DATE_TIME_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export const isIsoDateTime = (value: string): value is IsoDateTime =>
  ISO_DATE_TIME_UTC.test(value) && !Number.isNaN(Date.parse(value));

export const toIsoDateTime = (date: Date): IsoDateTime => date.toISOString() as IsoDateTime;
