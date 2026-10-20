// Shared helpers for mapping snake_case rows to camelCase entities.
import type { Uuid } from '../../../../shared/ids';
import type { IsoDateTime } from '../../../../shared/time';

export const asUuid = (value: unknown): Uuid => value as Uuid;
export const asTime = (value: unknown): IsoDateTime => value as IsoDateTime;
export const asTimeOrNull = (value: unknown): IsoDateTime | null => (value === null ? null : (value as IsoDateTime));
export const asText = (value: unknown): string => value as string;
export const asTextOrNull = (value: unknown): string | null => (value === null ? null : (value as string));
export const asNumber = (value: unknown): number => Number(value);
export const asNumberOrNull = (value: unknown): number | null => (value === null ? null : Number(value));

/** LIKE pattern for a case-insensitive "contains" search; % and _ in the text are escaped. */
export const containsPattern = (text: string): string => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
