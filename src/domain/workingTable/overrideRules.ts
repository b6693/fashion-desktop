import type { WorkingTableCell } from './WorkingTableCell';

// Override rules of the working table (BR-10, BR-12) – pure, no database.

/** "calculate" keeps manually edited values; "reset" overwrites them (BR-10, D-26). */
export type CalculationMode = 'calculate' | 'reset';

export type CellOutcome = 'created' | 'updated' | 'manual_kept' | 'manual_overwritten';

export type CellValues = Pick<WorkingTableCell, 'computedValue' | 'finalValue' | 'isManuallyEdited'>;

/**
 * BR-10 [BP §33]:
 * - new cell: computed = final = the calculated value;
 * - "calculate": computed is updated; a manually edited cell keeps its final value and its mark;
 * - "reset": computed and final are the calculated value, the manual mark is cleared.
 */
export const applyCalculation = (existing: CellValues | null, calculated: number, mode: CalculationMode): { cell: CellValues; outcome: CellOutcome } => {
  if (existing === null) return { cell: { computedValue: calculated, finalValue: calculated, isManuallyEdited: false }, outcome: 'created' };
  if (existing.isManuallyEdited && mode === 'calculate') {
    return { cell: { ...existing, computedValue: calculated }, outcome: 'manual_kept' };
  }
  return {
    cell: { computedValue: calculated, finalValue: calculated, isManuallyEdited: false },
    outcome: existing.isManuallyEdited ? 'manual_overwritten' : 'updated',
  };
};

/** BR-12: editing changes the final value only and marks the cell; the computed value stays. */
export const editValue = (cell: CellValues, finalValue: number): CellValues => ({ ...cell, finalValue, isManuallyEdited: true });

/** BR-12: back to the computed value; null when the cell was never calculated. */
export const revertToComputed = (cell: CellValues): CellValues | null =>
  cell.computedValue === null ? null : { ...cell, finalValue: cell.computedValue, isManuallyEdited: false };

/** A manually entered value: a finite number, not negative (like base values – docs/02-ui-spec.md §8.5). */
export const validateCellValue = (value: number): 'invalid_number' | 'negative' | null => {
  if (!Number.isFinite(value)) return 'invalid_number';
  return value < 0 ? 'negative' : null;
};
