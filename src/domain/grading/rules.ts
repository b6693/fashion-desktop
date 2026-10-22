import type { FieldErrors } from '../common/validation';

// Grading rules – pure validation and analysis, no calculation of the working table (stage 4).
// BR-08, BR-08d; D-15 (range comparison, gaps and overlaps), D-19 (manual rules of removed transitions).

export const GRADING_METHODS = ['fixed', 'range', 'manual'] as const;
export type GradingMethod = (typeof GRADING_METHODS)[number];

/** A size as the rules see it: `generalOrder` = sizes.sort_order (D-15 compares range bounds by it). */
export interface SizeRef {
  readonly id: string;
  readonly label: string;
  readonly generalOrder: number;
}

/** Two neighbouring active sizes of the model, in model order [BP §34.1]. */
export interface Transition {
  readonly from: SizeRef;
  readonly to: SizeRef;
}

/** Shape shared by range and manual rules. */
export interface RuleRow {
  readonly fromSizeId: string;
  readonly toSizeId: string;
  readonly increment: number;
}

/** Size labels of a range or a transition, for messages ("3–8", "8→10"). */
export interface SizeSpan {
  readonly from: string;
  readonly to: string;
}

export type GradingIssue =
  | { readonly code: 'missing_base_value' }
  | { readonly code: 'missing_method' }
  | { readonly code: 'missing_fixed_increment' }
  | { readonly code: 'missing_ranges' }
  | { readonly code: 'missing_manual_transition'; readonly transition: SizeSpan };

export type GradingWarning =
  /** D-15: transitions without a range, calculated by the nearest range. */
  | { readonly code: 'range_gap'; readonly transitions: readonly SizeSpan[]; readonly range: SizeSpan }
  /** D-15: two ranges overlap; the narrower one wins in the shared transitions. */
  | {
      readonly code: 'range_overlap';
      readonly ranges: readonly [SizeSpan, SizeSpan];
      readonly transitions: readonly SizeSpan[];
      readonly winner: SizeSpan;
    }
  /** BR-08c / D-19: a manual rule for a transition the model no longer has – kept, ignored. */
  | { readonly code: 'manual_unused_rule'; readonly transition: SizeSpan }
  /** BR-08d check 10: saved only after explicit confirmation. */
  | { readonly code: 'duplicate_letter'; readonly letter: string };

export const transitionsOf = (activeSizesInModelOrder: readonly SizeRef[]): Transition[] =>
  activeSizesInModelOrder.slice(1).map((to, index) => ({ from: activeSizesInModelOrder[index] as SizeRef, to }));

const span = (from: SizeRef, to: SizeRef): SizeSpan => ({ from: from.label, to: to.label });

interface PlacedRange {
  readonly index: number;
  readonly from: SizeRef;
  readonly to: SizeRef;
  readonly increment: number;
}

const place = (ranges: readonly RuleRow[], sizes: ReadonlyMap<string, SizeRef>): PlacedRange[] =>
  ranges.flatMap((range, index) => {
    const from = sizes.get(range.fromSizeId);
    const to = sizes.get(range.toSizeId);
    return from && to ? [{ index, from, to, increment: range.increment }] : [];
  });

const width = (r: PlacedRange) => r.to.generalOrder - r.from.generalOrder;

/** D-15: the narrower range wins; on a tie, the one that starts at the smaller size. */
const narrower = (a: PlacedRange, b: PlacedRange): PlacedRange =>
  width(a) !== width(b) ? (width(a) < width(b) ? a : b) : a.from.generalOrder <= b.from.generalOrder ? a : b;

/** Smallest by `key`; ties go to the narrower range. */
const minBy = (items: readonly PlacedRange[], key: (r: PlacedRange) => number): PlacedRange =>
  items.reduce((best, r) => (key(r) < key(best) ? r : key(r) > key(best) ? best : narrower(best, r)));

const covers = (r: PlacedRange, t: Transition) =>
  r.from.generalOrder <= t.from.generalOrder && t.to.generalOrder <= r.to.generalOrder;

/**
 * D-15: the increment of every transition under range grading, with warnings.
 * - a transition belongs to a range when from ≤ a and b ≤ to (general order); a shared bound is not an overlap;
 * - overlapping ranges: the narrower wins;
 * - no range: the range before the transition, or – when none is before it – the first range.
 * `increments` is empty when there are no ranges.
 */
export const resolveRangeIncrements = (
  transitions: readonly Transition[],
  ranges: readonly RuleRow[],
  sizes: ReadonlyMap<string, SizeRef>,
): { increments: number[]; warnings: GradingWarning[] } => {
  const placed = place(ranges, sizes);
  if (placed.length === 0) return { increments: [], warnings: [] };
  const warnings: GradingWarning[] = [];

  for (const [i, a] of placed.entries()) {
    for (const b of placed.slice(i + 1)) {
      const start = Math.max(a.from.generalOrder, b.from.generalOrder);
      const end = Math.min(a.to.generalOrder, b.to.generalOrder);
      if (start >= end) continue; // disjoint or sharing one bound only
      const shared = transitions.filter((t) => start <= t.from.generalOrder && t.to.generalOrder <= end);
      const winner = narrower(a, b);
      warnings.push({
        code: 'range_overlap',
        ranges: [span(a.from, a.to), span(b.from, b.to)],
        transitions: shared.map((t) => span(t.from, t.to)),
        winner: span(winner.from, winner.to),
      });
    }
  }

  const first = minBy(placed, (r) => r.from.generalOrder);
  const gaps = new Map<number, { range: PlacedRange; transitions: SizeSpan[] }>();
  const increments = transitions.map((t) => {
    const covering = placed.filter((r) => covers(r, t));
    if (covering.length > 0) return covering.reduce(narrower).increment;
    const before = placed.filter((r) => r.to.generalOrder <= t.from.generalOrder);
    const nearest = before.length > 0 ? minBy(before, (r) => -r.to.generalOrder) : first;
    const gap = gaps.get(nearest.index) ?? { range: nearest, transitions: [] };
    gap.transitions.push(span(t.from, t.to));
    gaps.set(nearest.index, gap);
    return nearest.increment;
  });
  for (const gap of gaps.values()) {
    warnings.push({ code: 'range_gap', transitions: gap.transitions, range: span(gap.range.from, gap.range.to) });
  }
  return { increments, warnings };
};

/** BR-08c: every transition needs its exact rule; rules of transitions that no longer exist are ignored (D-19). */
export const analyzeManualRules = (
  transitions: readonly Transition[],
  rules: readonly RuleRow[],
  sizes: ReadonlyMap<string, SizeRef>,
): { missing: Transition[]; unused: SizeSpan[] } => {
  const matches = (r: RuleRow, t: Transition) => r.fromSizeId === t.from.id && r.toSizeId === t.to.id;
  const missing = transitions.filter((t) => !rules.some((r) => matches(r, t)));
  const unused = rules
    .filter((r) => !transitions.some((t) => matches(r, t)))
    .map((r) => ({ from: sizes.get(r.fromSizeId)?.label ?? '?', to: sizes.get(r.toSizeId)?.label ?? '?' }));
  return { missing, unused };
};

export interface ParameterGradingState {
  readonly baseValue: number | null;
  readonly gradingMethod: GradingMethod | null;
  readonly fixedIncrement: number | null;
  readonly ranges: readonly RuleRow[];
  readonly manual: readonly RuleRow[];
}

/** BR-08d checks 5–9 for one parameter, plus D-15 / BR-08c warnings. */
export const analyzeParameter = (
  parameter: ParameterGradingState,
  transitions: readonly Transition[],
  sizes: ReadonlyMap<string, SizeRef>,
): { issues: GradingIssue[]; warnings: GradingWarning[] } => {
  const issues: GradingIssue[] = [];
  const warnings: GradingWarning[] = [];
  if (parameter.baseValue === null) issues.push({ code: 'missing_base_value' });
  switch (parameter.gradingMethod) {
    case null:
      issues.push({ code: 'missing_method' });
      break;
    case 'fixed':
      if (parameter.fixedIncrement === null) issues.push({ code: 'missing_fixed_increment' });
      break;
    case 'range':
      if (parameter.ranges.length === 0) issues.push({ code: 'missing_ranges' });
      else warnings.push(...resolveRangeIncrements(transitions, parameter.ranges, sizes).warnings);
      break;
    case 'manual': {
      const { missing, unused } = analyzeManualRules(transitions, parameter.manual, sizes);
      for (const t of missing) issues.push({ code: 'missing_manual_transition', transition: span(t.from, t.to) });
      for (const transition of unused) warnings.push({ code: 'manual_unused_rule', transition });
      break;
    }
  }
  return { issues, warnings };
};

// ---------------------------------------------------------------------------------------------
// Saving the rules of one parameter (docs/02-ui-spec.md §8.6). Only the chosen method's rules are kept.

export interface RangeRowInput {
  readonly fromSizeId: string;
  readonly toSizeId: string;
  readonly increment: number | null;
  readonly notes?: string | null;
}

export interface ManualRowInput {
  readonly fromSizeId: string;
  readonly toSizeId: string;
  readonly increment: number | null;
}

export interface GradingRulesInput {
  readonly method: GradingMethod | null;
  readonly fixedIncrement?: number | null;
  readonly ranges?: readonly RangeRowInput[];
  readonly manual?: readonly ManualRowInput[];
}

export interface GradingRulesFields {
  readonly method: GradingMethod | null;
  readonly fixedIncrement: number | null;
  readonly ranges: readonly (RuleRow & { readonly notes: string | null })[];
  readonly manual: readonly RuleRow[];
}

export const RANGE_NOTES_MAX = 500;

const checkIncrement = (errors: FieldErrors, key: string, value: number | null | undefined): number => {
  if (value === null || value === undefined) errors[key] = 'required';
  else if (!Number.isFinite(value)) errors[key] = 'invalid_number';
  return value ?? 0;
};

/**
 * Field-level validation of one parameter's rules. Negative and zero increments are allowed (BR-08).
 * Range: from before to in general order (D-15); manual: every current transition has an increment.
 * Overlaps and gaps are warnings, not errors (D-15).
 */
export const validateGradingRulesInput = (
  input: GradingRulesInput,
  sizes: ReadonlyMap<string, SizeRef>,
  transitions: readonly Transition[],
): { fields: GradingRulesFields; errors: FieldErrors } => {
  const errors: FieldErrors = {};
  const method = input.method;
  if (method !== null && !(GRADING_METHODS as readonly string[]).includes(method)) errors['method'] = 'invalid_value';

  let fixedIncrement: number | null = null;
  if (method === 'fixed') fixedIncrement = checkIncrement(errors, 'fixedIncrement', input.fixedIncrement);

  const ranges: (RuleRow & { notes: string | null })[] = [];
  if (method === 'range') {
    const rows = input.ranges ?? [];
    if (rows.length === 0) errors['ranges'] = 'required';
    const seen = new Set<string>();
    for (const [i, row] of rows.entries()) {
      const key = `ranges.${i}`;
      const from = row.fromSizeId ? sizes.get(row.fromSizeId) : undefined;
      const to = row.toSizeId ? sizes.get(row.toSizeId) : undefined;
      if (!row.fromSizeId) errors[`${key}.fromSizeId`] = 'required';
      else if (!from) errors[`${key}.fromSizeId`] = 'not_found';
      if (!row.toSizeId) errors[`${key}.toSizeId`] = 'required';
      else if (!to) errors[`${key}.toSizeId`] = 'not_found';
      else if (from && from.generalOrder >= to.generalOrder) errors[`${key}.toSizeId`] = 'range_order';
      else if (seen.has(`${row.fromSizeId}>${row.toSizeId}`)) errors[`${key}.toSizeId`] = 'duplicate';
      seen.add(`${row.fromSizeId}>${row.toSizeId}`);
      const increment = checkIncrement(errors, `${key}.increment`, row.increment);
      const notes = row.notes?.trim() || null;
      if (notes !== null && notes.length > RANGE_NOTES_MAX) errors[`${key}.notes`] = 'too_long';
      ranges.push({ fromSizeId: row.fromSizeId, toSizeId: row.toSizeId, increment, notes });
    }
  }

  const manual: RuleRow[] = [];
  if (method === 'manual') {
    const rows = input.manual ?? [];
    const seen = new Set<string>();
    for (const [i, row] of rows.entries()) {
      const pair = `${row.fromSizeId}>${row.toSizeId}`;
      if (!sizes.has(row.fromSizeId) || !sizes.has(row.toSizeId) || row.fromSizeId === row.toSizeId || seen.has(pair)) {
        errors[`manual.${i}.increment`] = 'invalid_value';
      }
      seen.add(pair);
      manual.push({ fromSizeId: row.fromSizeId, toSizeId: row.toSizeId, increment: checkIncrement(errors, `manual.${i}.increment`, row.increment) });
    }
    // Every transition of the model needs a rule (docs/02-ui-spec.md §8.6 "all transitions filled").
    if (transitions.some((t) => !rows.some((r) => r.fromSizeId === t.from.id && r.toSizeId === t.to.id))) errors['manual'] = 'required';
  }

  return { fields: { method, fixedIncrement, ranges, manual }, errors };
};
