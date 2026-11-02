// D-16: values are stored and calculated at full precision; rounding is for display and export only.

export const DISPLAY_STEP = 0.01;

/**
 * Rounds to 0.01 for display, half away from zero (68.255 → 68.26), so quarter values such as 3.75
 * are shown as entered. A tiny epsilon absorbs binary floating-point noise (9.7 is stored as 9.6999…).
 */
export const roundForDisplay = (value: number): number => {
  const sign = value < 0 ? -1 : 1;
  const rounded = (sign * Math.floor(Math.abs(value) * 100 + 0.5 + 1e-7)) / 100;
  return rounded === 0 ? 0 : rounded;
};

/** Measurement value as shown: up to two decimals, without trailing zeros ("68", "27.5", "3.75"). */
export const formatMeasurement = (value: number): string => String(roundForDisplay(value));

/** Increment as shown in rule summaries: with a sign ("+3", "-0.5", "+0.25", "0"). */
export const formatIncrement = (value: number): string => {
  const rounded = roundForDisplay(value);
  const text = String(rounded);
  return rounded > 0 ? `+${text}` : text;
};
