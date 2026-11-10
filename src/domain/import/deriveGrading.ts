import { resolveRangeIncrements, transitionsOf, type GradingMethod, type SizeRef } from '../grading/rules';
import { outlierJumps, roundImported, type BaseTable, type ImportSize } from './baseTable';

// Deriving a grading method from the jumps of an imported row (BR-23): the same jump everywhere → fixed;
// up to 3 runs of equal jumps → ranges (shared bounds, D-15); otherwise → manual, one rule per transition.
// Any of them reproduces the imported values exactly from the base value (BR-09).

export const MAX_DERIVED_RANGES = 3;

/** The user's choices on the preview screen. */
export interface ImportChoices {
  readonly baseSizeKey: string;
  /** Included size keys; the table order is kept. */
  readonly sizeKeys: readonly string[];
  /** Included rows, in the order they become parameters. */
  readonly parameters: readonly { readonly key: string; readonly letter: string; readonly name: string }[];
}

export interface DerivedRule {
  readonly fromKey: string;
  readonly toKey: string;
  readonly increment: number;
}

export type DerivedWarning =
  | { readonly code: 'negative_jump'; readonly from: string; readonly to: string }
  | { readonly code: 'outlier_jump'; readonly from: string; readonly to: string };

export interface DerivedParameter {
  readonly key: string;
  readonly letter: string;
  readonly name: string;
  readonly baseValue: number | null;
  /** Null when a value is missing – the parameter is saved with its base value only. */
  readonly method: GradingMethod | null;
  readonly fixedIncrement: number | null;
  readonly ranges: readonly DerivedRule[];
  readonly manual: readonly DerivedRule[];
  /** Labels of included sizes without a value. */
  readonly missing: readonly string[];
  readonly warnings: readonly DerivedWarning[];
}

export interface DerivedImport {
  /** Included sizes in ascending order. */
  readonly sizes: readonly ImportSize[];
  readonly parameters: readonly DerivedParameter[];
}

const sameJump = (a: number, b: number) => Math.abs(a - b) < 1e-9;

export const deriveGrading = (table: BaseTable, choices: ImportChoices): DerivedImport => {
  const included = new Set(choices.sizeKeys);
  const positions = table.sizes.map((s, i) => ({ size: s, i })).filter((p) => included.has(p.size.key));
  const sizes = positions.map((p) => p.size);
  const baseIndex = sizes.findIndex((s) => s.key === choices.baseSizeKey);

  const parameters = choices.parameters.flatMap((choice): DerivedParameter[] => {
    const row = table.rows.find((r) => r.key === choice.key);
    if (!row) return [];
    const values = positions.map((p) => row.values[p.i] ?? null);
    const missing = sizes.filter((_, i) => values[i] === null).map((s) => s.label);
    const baseValue = baseIndex >= 0 ? (values[baseIndex] ?? null) : null;
    const common = { key: row.key, letter: choice.letter, name: choice.name, baseValue, missing };
    if (missing.length > 0 || baseIndex < 0) {
      return [{ ...common, method: null, fixedIncrement: null, ranges: [], manual: [], warnings: [] }];
    }

    const known = values as number[];
    const jumps = known.slice(1).map((v, i) => roundImported(v - (known[i] ?? 0)));
    const outliers = outlierJumps(jumps);
    const warnings: DerivedWarning[] = [];
    jumps.forEach((j, i) => {
      const span = { from: sizes[i]?.label ?? '', to: sizes[i + 1]?.label ?? '' };
      if (j < 0) warnings.push({ code: 'negative_jump', ...span });
      else if (outliers[i]) warnings.push({ code: 'outlier_jump', ...span });
    });

    if (jumps.length === 0 || jumps.every((j) => sameJump(j, jumps[0] ?? 0))) {
      return [{ ...common, method: 'fixed', fixedIncrement: jumps[0] ?? 0, ranges: [], manual: [], warnings }];
    }
    const runs: { start: number; end: number; increment: number }[] = [];
    jumps.forEach((j, i) => {
      const current = runs.at(-1);
      if (current && sameJump(current.increment, j)) current.end = i + 1;
      else runs.push({ start: i, end: i + 1, increment: j });
    });
    const rule = (from: number, to: number, increment: number): DerivedRule => ({
      fromKey: sizes[from]?.key ?? '',
      toKey: sizes[to]?.key ?? '',
      increment,
    });
    if (runs.length <= MAX_DERIVED_RANGES) {
      return [{ ...common, method: 'range', fixedIncrement: null, ranges: runs.map((r) => rule(r.start, r.end, r.increment)), manual: [], warnings }];
    }
    return [{ ...common, method: 'manual', fixedIncrement: null, ranges: [], manual: jumps.map((j, i) => rule(i, i + 1, j)), warnings }];
  });

  return { sizes, parameters };
};

/**
 * Ranges are compared by the general size order (D-15). When that order does not reproduce the jumps
 * (e.g. the file's order differs from the size table), the parameter falls back to manual rules.
 * `refs` = the included sizes as size refs, in the model order of the import.
 */
export const withGeneralOrder = (parameter: DerivedParameter, refs: readonly (SizeRef & { readonly key: string })[]): DerivedParameter => {
  if (parameter.method !== 'range') return parameter;
  const byKey = new Map(refs.map((r) => [r.key, r]));
  const sizes = new Map<string, SizeRef>(refs.map((r) => [r.id, r]));
  const transitions = transitionsOf(refs);
  const rows = parameter.ranges.map((r) => ({ fromSizeId: byKey.get(r.fromKey)?.id ?? '', toSizeId: byKey.get(r.toKey)?.id ?? '', increment: r.increment }));
  const resolved = resolveRangeIncrements(transitions, rows, sizes);
  const expected = parameter.ranges.flatMap((r) => {
    const from = refs.findIndex((x) => x.key === r.fromKey);
    const to = refs.findIndex((x) => x.key === r.toKey);
    return Array.from({ length: Math.max(0, to - from) }, () => r.increment);
  });
  const reproduces =
    resolved.warnings.length === 0 && resolved.increments.length === expected.length && resolved.increments.every((v, i) => sameJump(v, expected[i] ?? NaN));
  if (reproduces) return parameter;
  return {
    ...parameter,
    method: 'manual',
    ranges: [],
    manual: transitions.map((_, i) => ({ fromKey: refs[i]?.key ?? '', toKey: refs[i + 1]?.key ?? '', increment: expected[i] ?? 0 })),
  };
};
