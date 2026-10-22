// D-16: values are stored and calculated at full precision; rounding is for display and export only.

export const DISPLAY_STEP = 0.1;

/**
 * Rounds to 0.1 for display, half away from zero (68.25 → 68.3). A tiny epsilon absorbs binary
 * floating-point noise (68.15 is stored as 68.1499…).
 */
export const roundForDisplay = (value: number): number => {
  const sign = value < 0 ? -1 : 1;
  const rounded = (sign * Math.floor(Math.abs(value) * 10 + 0.5 + 1e-9)) / 10;
  return rounded === 0 ? 0 : rounded;
};

/** Measurement value as shown: always one decimal ("68.0"). */
export const formatMeasurement = (value: number): string => roundForDisplay(value).toFixed(1);

/** Increment as shown in rule summaries: with a sign, without a trailing ".0" ("+3", "-0.5", "0"). */
export const formatIncrement = (value: number): string => {
  const rounded = roundForDisplay(value);
  const text = String(rounded);
  return rounded > 0 ? `+${text}` : text;
};
