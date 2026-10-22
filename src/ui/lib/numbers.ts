// Number entry in forms. Values are sent at full precision; rounding is for display only (D-16).

/** Empty → null; "68,5" and "68.5" → 68.5; anything else → 'invalid'. */
export const parseDecimal = (text: string): number | null | 'invalid' => {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : 'invalid';
};

/** A stored value back into an input, without rounding. */
export const decimalText = (value: number | null): string => (value === null ? '' : String(value));
