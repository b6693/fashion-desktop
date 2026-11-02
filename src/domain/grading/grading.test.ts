import { describe, expect, it } from 'vitest';
import { checkIntegrity, type IntegrityParameter } from './integrity';
import { formatIncrement, formatMeasurement, roundForDisplay } from './precision';
import {
  analyzeManualRules,
  analyzeParameter,
  resolveRangeIncrements,
  transitionsOf,
  validateGradingRulesInput,
  type RuleRow,
  type SizeRef,
} from './rules';

// Pure grading rules (BR-08, BR-08d, D-15, D-16, D-19) – no database.

// General order includes sizes that are not in the model (2, 14, 18) – D-15 compares by it.
const ALL = ['2', '3', '4', '5', '6', '7', '8', '10', '12', '14', '18'];
const sizes = new Map<string, SizeRef>(ALL.map((label, i) => [`s${label}`, { id: `s${label}`, label, generalOrder: i + 1 }]));
const size = (label: string): SizeRef => {
  const found = sizes.get(`s${label}`);
  if (!found) throw new Error(label);
  return found;
};
const model = (labels: readonly string[]) => transitionsOf(labels.map(size));
const STANDARD = model(['3', '4', '5', '6', '7', '8', '10', '12']);
const rule = (from: string, to: string, increment: number): RuleRow => ({ fromSizeId: `s${from}`, toSizeId: `s${to}`, increment });

describe('transitionsOf', () => {
  it('pairs neighbouring active sizes in model order, including gaps (8 → 10)', () => {
    expect(STANDARD.map((t) => `${t.from.label}→${t.to.label}`)).toEqual(['3→4', '4→5', '5→6', '6→7', '7→8', '8→10', '10→12']);
    expect(model(['6'])).toEqual([]);
  });
});

describe('range grading (BR-08b, D-15)', () => {
  it('3–8 +3, 8–12 +2: a shared bound is not an overlap [BP §34.5]', () => {
    const { increments, warnings } = resolveRangeIncrements(STANDARD, [rule('3', '8', 3), rule('8', '12', 2)], sizes);
    expect(increments).toEqual([3, 3, 3, 3, 3, 2, 2]);
    expect(warnings).toEqual([]);
  });

  it('compares bounds by the general order, so bounds outside the model work (2–8, 8–18 [SYS §16.2])', () => {
    const { increments, warnings } = resolveRangeIncrements(STANDARD, [rule('2', '8', 3), rule('8', '18', 2)], sizes);
    expect(increments).toEqual([3, 3, 3, 3, 3, 2, 2]);
    expect(warnings).toEqual([]);
  });

  it('a transition after the last range uses the range before it, with a warning', () => {
    const { increments, warnings } = resolveRangeIncrements(STANDARD, [rule('3', '8', 3)], sizes);
    expect(increments).toEqual([3, 3, 3, 3, 3, 3, 3]);
    expect(warnings).toEqual([{ code: 'range_gap', transitions: [{ from: '8', to: '10' }, { from: '10', to: '12' }], range: { from: '3', to: '8' } }]);
  });

  it('a transition before the first range uses the first range', () => {
    const { increments, warnings } = resolveRangeIncrements(model(['2', '3', '4']), [rule('3', '8', 3), rule('8', '12', 2)], sizes);
    expect(increments).toEqual([3, 3]);
    expect(warnings).toEqual([{ code: 'range_gap', transitions: [{ from: '2', to: '3' }], range: { from: '3', to: '8' } }]);
  });

  it('a gap between two ranges uses the range before it', () => {
    const { increments } = resolveRangeIncrements(STANDARD, [rule('3', '6', 3), rule('7', '12', 2)], sizes);
    expect(increments).toEqual([3, 3, 3, 3, 2, 2, 2]); // 6→7 not covered → 3–6
  });

  it('overlapping ranges are reported and the narrower wins in the shared transitions', () => {
    const { increments, warnings } = resolveRangeIncrements(STANDARD, [rule('3', '8', 3), rule('6', '12', 2)], sizes);
    // 3–8 spans 5 general steps, 6–12 spans 4 (6,7,8,10,12) → 6–12 is narrower.
    expect(increments).toEqual([3, 3, 3, 2, 2, 2, 2]);
    expect(warnings).toEqual([
      {
        code: 'range_overlap',
        ranges: [{ from: '3', to: '8' }, { from: '6', to: '12' }],
        transitions: [{ from: '6', to: '7' }, { from: '7', to: '8' }],
        winner: { from: '6', to: '12' },
      },
    ]);
  });

  it('a general range with a narrower exception: the exception wins', () => {
    const { increments, warnings } = resolveRangeIncrements(STANDARD, [rule('2', '18', 2), rule('6', '8', 3)], sizes);
    expect(increments).toEqual([2, 2, 2, 3, 3, 2, 2]);
    expect(warnings).toHaveLength(1);
  });

  it('equally narrow overlapping ranges: the one that starts at the smaller size wins', () => {
    const { increments } = resolveRangeIncrements(model(['4', '5', '6']), [rule('5', '7', 9), rule('4', '6', 1)], sizes);
    expect(increments).toEqual([1, 1]);
  });
});

describe('manual grading (BR-08c, D-19)', () => {
  it('reports missing transitions and ignores rules of transitions the model does not have', () => {
    const rules = [rule('3', '4', 6), rule('4', '5', 7), rule('7', '8', 1)];
    const { missing, unused } = analyzeManualRules(model(['3', '4', '5', '6']), rules, sizes);
    expect(missing.map((t) => `${t.from.label}→${t.to.label}`)).toEqual(['5→6']);
    expect(unused).toEqual([{ from: '7', to: '8' }]);
  });
});

describe('analyzeParameter (BR-08d checks 5–9)', () => {
  const base = { baseValue: 68, gradingMethod: null, fixedIncrement: null, ranges: [], manual: [] } as const;

  it('lists what is missing per method', () => {
    expect(analyzeParameter({ ...base, baseValue: null }, STANDARD, sizes).issues).toEqual([{ code: 'missing_base_value' }, { code: 'missing_method' }]);
    expect(analyzeParameter({ ...base, gradingMethod: 'fixed' }, STANDARD, sizes).issues).toEqual([{ code: 'missing_fixed_increment' }]);
    expect(analyzeParameter({ ...base, gradingMethod: 'range' }, STANDARD, sizes).issues).toEqual([{ code: 'missing_ranges' }]);
    expect(analyzeParameter({ ...base, gradingMethod: 'manual', manual: [rule('3', '4', 1)] }, model(['3', '4', '5']), sizes).issues).toEqual([
      { code: 'missing_manual_transition', transition: { from: '4', to: '5' } },
    ]);
  });

  it('a complete fixed parameter has no issues; zero and negative increments are allowed', () => {
    expect(analyzeParameter({ ...base, gradingMethod: 'fixed', fixedIncrement: 0 }, STANDARD, sizes)).toEqual({ issues: [], warnings: [] });
    expect(analyzeParameter({ ...base, gradingMethod: 'fixed', fixedIncrement: -1 }, STANDARD, sizes).issues).toEqual([]);
  });
});

describe('checkIntegrity (BR-08d)', () => {
  const parameter = (id: string, letter: string, state: Partial<IntegrityParameter> = {}): IntegrityParameter => ({
    id,
    letter,
    name: `פרמטר ${letter}`,
    baseValue: 68,
    gradingMethod: 'fixed',
    fixedIncrement: 3,
    ranges: [],
    manual: [],
    ...state,
  });
  const active = ['3', '4', '5', '6'].map(size);

  it('is ready when everything is complete', () => {
    const report = checkIntegrity({ activeSizes: active, baseSizeId: 's6', parameters: [parameter('a', 'A')], sizes });
    expect(report).toEqual({ blocking: [], parameters: [{ parameterId: 'a', letter: 'A', name: 'פרמטר A', issues: [], warnings: [] }], ready: true });
  });

  it('checks 1–4 block the whole calculation', () => {
    expect(checkIntegrity({ activeSizes: [], baseSizeId: null, parameters: [], sizes }).blocking).toEqual([
      { code: 'no_active_sizes' },
      { code: 'no_base_size' },
      { code: 'no_parameters' },
    ]);
    expect(checkIntegrity({ activeSizes: active, baseSizeId: 's8', parameters: [parameter('a', 'A')], sizes }).blocking).toEqual([
      { code: 'base_size_inactive' },
    ]);
  });

  it('lists missing items per parameter and flags duplicate letters as a warning (check 10)', () => {
    const report = checkIntegrity({
      activeSizes: active,
      baseSizeId: 's6',
      parameters: [parameter('a', 'A', { baseValue: null }), parameter('b', 'a'), parameter('c', 'C')],
      sizes,
    });
    expect(report.ready).toBe(false);
    expect(report.parameters.map((p) => [p.letter, p.issues.map((i) => i.code), p.warnings.map((w) => w.code)])).toEqual([
      ['A', ['missing_base_value'], ['duplicate_letter']],
      ['a', [], ['duplicate_letter']],
      ['C', [], []],
    ]);
  });
});

describe('validateGradingRulesInput', () => {
  it('requires the fixed increment; any finite number is fine', () => {
    expect(validateGradingRulesInput({ method: 'fixed' }, sizes, STANDARD).errors).toEqual({ fixedIncrement: 'required' });
    expect(validateGradingRulesInput({ method: 'fixed', fixedIncrement: Number.NaN }, sizes, STANDARD).errors).toEqual({ fixedIncrement: 'invalid_number' });
    expect(validateGradingRulesInput({ method: 'fixed', fixedIncrement: -2 }, sizes, STANDARD)).toEqual({
      fields: { method: 'fixed', fixedIncrement: -2, ranges: [], manual: [] },
      errors: {},
    });
  });

  it('ranges: at least one; "from" before "to" in general order; no duplicate pair; overlaps allowed (D-15)', () => {
    expect(validateGradingRulesInput({ method: 'range', ranges: [] }, sizes, STANDARD).errors).toEqual({ ranges: 'required' });
    const rows = [
      { fromSizeId: 's8', toSizeId: 's3', increment: 3 },
      { fromSizeId: 's3', toSizeId: 's8', increment: null },
      { fromSizeId: 's3', toSizeId: 's8', increment: 1 },
      { fromSizeId: '', toSizeId: 's12', increment: 1 },
      { fromSizeId: 's6', toSizeId: 's12', increment: 2 },
    ];
    expect(validateGradingRulesInput({ method: 'range', ranges: rows }, sizes, STANDARD).errors).toEqual({
      'ranges.0.toSizeId': 'range_order',
      'ranges.1.increment': 'required',
      'ranges.2.toSizeId': 'duplicate',
      'ranges.3.fromSizeId': 'required',
    });
  });

  it('manual: every current transition needs an increment; rules of old transitions may stay (D-19)', () => {
    const transitions = model(['3', '4', '5']);
    const rows = [
      { fromSizeId: 's3', toSizeId: 's4', increment: 6 },
      { fromSizeId: 's7', toSizeId: 's8', increment: 1 },
    ];
    expect(validateGradingRulesInput({ method: 'manual', manual: rows }, sizes, transitions).errors).toEqual({ manual: 'required' });
    const complete = [...rows, { fromSizeId: 's4', toSizeId: 's5', increment: 7 }];
    expect(validateGradingRulesInput({ method: 'manual', manual: complete }, sizes, transitions).errors).toEqual({});
  });

  it('keeps only the chosen method (switching method drops the other rules)', () => {
    const input = { method: 'fixed' as const, fixedIncrement: 3, ranges: [{ fromSizeId: 's3', toSizeId: 's8', increment: 3 }] };
    expect(validateGradingRulesInput(input, sizes, STANDARD).fields.ranges).toEqual([]);
  });
});

describe('display precision (D-16)', () => {
  it('rounds to 0.01 for display only, half away from zero', () => {
    expect(roundForDisplay(68 + 0.33 * 3)).toBe(68.99);
    expect(roundForDisplay(68.255)).toBe(68.26);
    expect(roundForDisplay(1.005)).toBe(1.01); // stored as 1.00499…
    expect(roundForDisplay(-0.125)).toBe(-0.13);
    expect(roundForDisplay(9.6999999999999993)).toBe(9.7);
    expect(roundForDisplay(68 + 1 / 3)).toBe(68.33);
  });

  it('shows quarter values as entered, without trailing zeros', () => {
    expect(formatMeasurement(68)).toBe('68');
    expect(formatMeasurement(27.5)).toBe('27.5');
    expect(formatMeasurement(3.75)).toBe('3.75');
    expect(formatMeasurement(4.25)).toBe('4.25');
    expect(formatMeasurement(68 + 0.33 * 3)).toBe('68.99');
    expect(formatMeasurement(-0.001)).toBe('0');
    expect(formatIncrement(3)).toBe('+3');
    expect(formatIncrement(-0.5)).toBe('-0.5');
    expect(formatIncrement(0.25)).toBe('+0.25');
    expect(formatIncrement(0)).toBe('0');
  });
});
