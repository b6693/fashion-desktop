import { describe, expect, it } from 'vitest';
import { applyCalculation, editValue, revertToComputed, validateCellValue } from '../workingTable/overrideRules';
import { calculateGrading, type EngineParameter, type ParameterResult } from './engine';
import { roundForDisplay } from './precision';
import type { RuleRow, SizeRef } from './rules';

// The grading engine – pure, no database (BR-08, BR-09, BR-10, BR-12; .claude/rules/testing.md).

const ALL = ['2', '3', '4', '5', '6', '7', '8', '10', '12', '14', '18'];
const sizes = new Map<string, SizeRef>(ALL.map((label, i) => [label, { id: label, label, generalOrder: i + 1 }]));
const refs = (labels: readonly string[]) => labels.map((l) => sizes.get(l) as SizeRef);
const STANDARD = refs(['3', '4', '5', '6', '7', '8', '10', '12']);
const rule = (from: string, to: string, increment: number): RuleRow => ({ fromSizeId: from, toSizeId: to, increment });

const param = (state: Partial<EngineParameter> = {}): EngineParameter => ({
  id: 'A',
  baseValue: 68,
  gradingMethod: 'fixed',
  fixedIncrement: 3,
  ranges: [],
  manual: [],
  ...state,
});

const run = (parameters: EngineParameter[], activeSizes = STANDARD, baseSizeId: string | null = '6') =>
  calculateGrading({ activeSizes, baseSizeId, parameters, sizes });

/** Values of one successful parameter, in model order. */
const valuesOf = (result: ParameterResult | undefined, labels: readonly string[]) => {
  if (!result?.ok) throw new Error(`expected values, got ${JSON.stringify(result)}`);
  return labels.map((l) => result.values[l]);
};
const LABELS = ['3', '4', '5', '6', '7', '8', '10', '12'];

describe('fixed grading (BR-08a, AT-06)', () => {
  it('+3 from base 6 = 68 → 59 … 80, the same jump across a gap (8 → 10)', () => {
    expect(valuesOf(run([param()]).results[0], LABELS)).toEqual([59, 62, 65, 68, 71, 74, 77, 80]);
  });

  it('a missing fixed increment stops this parameter only [BP §34.6]', () => {
    const { results } = run([param({ fixedIncrement: null }), param({ id: 'B', fixedIncrement: 1 })]);
    expect(results[0]).toEqual({ parameterId: 'A', ok: false, issues: [{ code: 'missing_fixed_increment' }] });
    expect(valuesOf(results[1], LABELS)).toEqual([65, 66, 67, 68, 69, 70, 71, 72]);
  });

  it('negative and zero increments are allowed', () => {
    expect(valuesOf(run([param({ fixedIncrement: 0 })]).results[0], LABELS)).toEqual([68, 68, 68, 68, 68, 68, 68, 68]);
    expect(valuesOf(run([param({ fixedIncrement: -1 })]).results[0], ['3', '12'])).toEqual([71, 64]);
  });
});

describe('range grading (BR-08b, D-15, AT-07)', () => {
  it('3–8 +3, 8–12 +2 → 59, 62, 65, 68, 71, 74, 76, 78', () => {
    const p = param({ gradingMethod: 'range', ranges: [rule('3', '8', 3), rule('8', '12', 2)] });
    expect(valuesOf(run([p]).results[0], LABELS)).toEqual([59, 62, 65, 68, 71, 74, 76, 78]);
  });

  it('bounds outside the model (2–8, 8–18) give the same result [SYS §16.2]', () => {
    const p = param({ gradingMethod: 'range', ranges: [rule('2', '8', 3), rule('8', '18', 2)] });
    expect(valuesOf(run([p]).results[0], LABELS)).toEqual([59, 62, 65, 68, 71, 74, 76, 78]);
  });

  it('a single range 3–8 continues to 10 and 12 with a warning', () => {
    const result = run([param({ gradingMethod: 'range', ranges: [rule('3', '8', 3)] })]).results[0];
    expect(valuesOf(result, LABELS)).toEqual([59, 62, 65, 68, 71, 74, 77, 80]);
    expect(result?.ok && result.warnings.map((w) => w.code)).toEqual(['range_gap']);
  });

  it('overlapping ranges: the narrower wins in the shared transitions', () => {
    // 3–8 (5 general steps) and 6–12 (4 steps): 6–12 wins in 6→7, 7→8.
    const p = param({ gradingMethod: 'range', ranges: [rule('3', '8', 3), rule('6', '12', 2)] });
    expect(valuesOf(run([p]).results[0], LABELS)).toEqual([59, 62, 65, 68, 70, 72, 74, 76]);
  });
});

describe('manual grading (BR-08c, AT-08)', () => {
  const small = refs(['3', '4', '5', '6']);

  it('3→4 +6, 4→5 +7, 5→6 +6 with base 6 = 68 → 49, 55, 62, 68', () => {
    const p = param({ gradingMethod: 'manual', manual: [rule('3', '4', 6), rule('4', '5', 7), rule('5', '6', 6)] });
    expect(valuesOf(run([p], small).results[0], ['3', '4', '5', '6'])).toEqual([49, 55, 62, 68]);
  });

  it('a missing transition stops the parameter and names it; others are calculated', () => {
    const p = param({ gradingMethod: 'manual', manual: [rule('3', '4', 6), rule('4', '5', 7)] });
    const { results } = run([p, param({ id: 'B' })], small);
    expect(results[0]).toEqual({ parameterId: 'A', ok: false, issues: [{ code: 'missing_manual_transition', transition: { from: '5', to: '6' } }] });
    expect(results[1]?.ok).toBe(true);
  });

  it('a rule for a transition the model does not have has no effect', () => {
    const p = param({ gradingMethod: 'manual', manual: [rule('3', '4', 6), rule('4', '5', 7), rule('5', '6', 6), rule('7', '8', 99)] });
    expect(valuesOf(run([p], small).results[0], ['3'])).toEqual([49]);
  });
});

describe('forward and backward (BR-09, AT-09, AT-10)', () => {
  it('base first: everything forward (3 = 50, +2 → 52, 54, 56)', () => {
    expect(valuesOf(run([param({ baseValue: 50, fixedIncrement: 2 })], refs(['3', '4', '5', '6']), '3').results[0], ['3', '4', '5', '6'])).toEqual([
      50, 52, 54, 56,
    ]);
  });

  it('manual forward from 6 = 68: 7 = 73, 8 = 77 [BP §34.2]', () => {
    const p = param({ gradingMethod: 'manual', manual: [rule('6', '7', 5), rule('7', '8', 4)] });
    expect(valuesOf(run([p], refs(['6', '7', '8'])).results[0], ['6', '7', '8'])).toEqual([68, 73, 77]);
  });

  it('base last (12 = 80): everything backward', () => {
    expect(valuesOf(run([param({ baseValue: 80 })], STANDARD, '12').results[0], LABELS)).toEqual([59, 62, 65, 68, 71, 74, 77, 80]);
  });

  it('a single size: the base value only', () => {
    expect(valuesOf(run([param()], refs(['6'])).results[0], ['6'])).toEqual([68]);
  });

  it('keeps full precision; display rounds (D-16)', () => {
    const result = run([param({ fixedIncrement: 0.33 })], refs(['6', '7', '8', '10']));
    const [, , , ten] = valuesOf(result.results[0], ['6', '7', '8', '10']);
    expect(ten).toBeCloseTo(68.99, 10);
    expect(roundForDisplay(ten ?? 0)).toBe(68.99);
  });
});

describe('what stops the calculation (BR-08d)', () => {
  it('no active sizes, no base size or an inactive base size block everything', () => {
    expect(run([param()], [], null)).toEqual({ blocking: [{ code: 'no_active_sizes' }, { code: 'no_base_size' }], results: [] });
    expect(run([param()], refs(['3', '4']), '6').blocking).toEqual([{ code: 'base_size_inactive' }]);
  });

  it('a missing base value or method stops only that parameter', () => {
    const { results } = run([param({ baseValue: null }), param({ id: 'B', gradingMethod: null })]);
    expect(results).toEqual([
      { parameterId: 'A', ok: false, issues: [{ code: 'missing_base_value' }] },
      { parameterId: 'B', ok: false, issues: [{ code: 'missing_method' }] },
    ]);
  });
});

describe('override rules (BR-10, BR-12)', () => {
  const plain = { computedValue: 74, finalValue: 74, isManuallyEdited: false };
  const manual = { computedValue: 74, finalValue: 75, isManuallyEdited: true };

  it('a new cell gets computed = final', () => {
    expect(applyCalculation(null, 74, 'calculate')).toEqual({ cell: plain, outcome: 'created' });
  });

  it('"calculate" updates both values of a cell that was not edited', () => {
    expect(applyCalculation(plain, 76, 'calculate')).toEqual({ cell: { computedValue: 76, finalValue: 76, isManuallyEdited: false }, outcome: 'updated' });
  });

  it('"calculate" keeps a manual value and updates only the computed one (AT-12)', () => {
    expect(applyCalculation(manual, 76, 'calculate')).toEqual({ cell: { computedValue: 76, finalValue: 75, isManuallyEdited: true }, outcome: 'manual_kept' });
  });

  it('"reset and calculate" overwrites the manual value and clears the mark (AT-13)', () => {
    expect(applyCalculation(manual, 76, 'reset')).toEqual({ cell: { computedValue: 76, finalValue: 76, isManuallyEdited: false }, outcome: 'manual_overwritten' });
  });

  it('editing changes the final value only; revert goes back to the computed value (AT-11)', () => {
    expect(editValue(plain, 75)).toEqual(manual);
    expect(revertToComputed(manual)).toEqual(plain);
    expect(revertToComputed({ computedValue: null, finalValue: 5, isManuallyEdited: true })).toBeNull();
  });

  it('a manual value must be a number and not negative', () => {
    expect(validateCellValue(75.5)).toBeNull();
    expect(validateCellValue(-1)).toBe('negative');
    expect(validateCellValue(Number.NaN)).toBe('invalid_number');
  });
});
