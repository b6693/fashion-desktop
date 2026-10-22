import { sizeBlockingIssues, type BlockingIssue } from './integrity';
import {
  analyzeParameter,
  resolveRangeIncrements,
  transitionsOf,
  type GradingIssue,
  type GradingWarning,
  type ParameterGradingState,
  type SizeRef,
  type Transition,
} from './rules';

// The grading engine – a pure function (BR-09, docs/04-business-rules.md).
// Input: active sizes in model order, base size, parameters with their rules. Output: a value for every
// cell, or the issues that stop one parameter. One parameter's failure never stops the others [BP §34.6].
// Full precision; rounding is for display only (D-16).

export interface EngineParameter extends ParameterGradingState {
  readonly id: string;
}

export type ParameterResult =
  | {
      readonly parameterId: string;
      readonly ok: true;
      /** Value per size id, for every active size. */
      readonly values: Readonly<Record<string, number>>;
      readonly warnings: readonly GradingWarning[];
    }
  | { readonly parameterId: string; readonly ok: false; readonly issues: readonly GradingIssue[] };

export interface EngineResult {
  /** BR-08d checks 1–3: when present, nothing was calculated. */
  readonly blocking: readonly BlockingIssue[];
  readonly results: readonly ParameterResult[];
}

/** The increment of every transition, in model order; only called for a parameter without issues. */
const incrementsOf = (parameter: EngineParameter, transitions: readonly Transition[], sizes: ReadonlyMap<string, SizeRef>): number[] => {
  switch (parameter.gradingMethod) {
    case 'fixed':
      return transitions.map(() => parameter.fixedIncrement ?? 0);
    case 'range':
      return resolveRangeIncrements(transitions, parameter.ranges, sizes).increments;
    case 'manual':
      return transitions.map((t) => parameter.manual.find((r) => r.fromSizeId === t.from.id && r.toSizeId === t.to.id)?.increment ?? 0);
    case null:
      return [];
  }
};

/**
 * BR-09: the base size gets the base value; forward v[i+1] = v[i] + jump(i→i+1);
 * backward v[i-1] = v[i] − jump(i-1→i) [BP §34.2–34.3].
 */
export const gradeValues = (activeSizes: readonly SizeRef[], baseIndex: number, baseValue: number, increments: readonly number[]): number[] => {
  const values: number[] = new Array<number>(activeSizes.length).fill(0);
  values[baseIndex] = baseValue;
  for (let i = baseIndex + 1; i < activeSizes.length; i += 1) values[i] = (values[i - 1] ?? 0) + (increments[i - 1] ?? 0);
  for (let i = baseIndex - 1; i >= 0; i -= 1) values[i] = (values[i + 1] ?? 0) - (increments[i] ?? 0);
  return values;
};

export const calculateGrading = (input: {
  /** Active model sizes in model order (model_sizes.sort_order). */
  readonly activeSizes: readonly SizeRef[];
  readonly baseSizeId: string | null;
  readonly parameters: readonly EngineParameter[];
  /** Every size, for range bounds outside the model (D-15). */
  readonly sizes: ReadonlyMap<string, SizeRef>;
}): EngineResult => {
  const blocking = sizeBlockingIssues(input.activeSizes, input.baseSizeId);
  if (blocking.length > 0) return { blocking, results: [] };

  const transitions = transitionsOf(input.activeSizes);
  const baseIndex = input.activeSizes.findIndex((s) => s.id === input.baseSizeId);
  const results = input.parameters.map((parameter): ParameterResult => {
    const { issues, warnings } = analyzeParameter(parameter, transitions, input.sizes);
    if (issues.length > 0 || parameter.baseValue === null) return { parameterId: parameter.id, ok: false, issues };
    const values = gradeValues(input.activeSizes, baseIndex, parameter.baseValue, incrementsOf(parameter, transitions, input.sizes));
    return {
      parameterId: parameter.id,
      ok: true,
      values: Object.fromEntries(input.activeSizes.map((s, i) => [s.id, values[i] ?? 0])),
      warnings,
    };
  });
  return { blocking, results };
};
