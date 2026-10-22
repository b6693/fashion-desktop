import { sameLetter } from '../parameters/ModelParameter';
import {
  analyzeParameter,
  transitionsOf,
  type GradingIssue,
  type GradingWarning,
  type ParameterGradingState,
  type SizeRef,
} from './rules';

// BR-08d – integrity check before calculation ("בדיקת שלמות", docs/02-ui-spec.md §8.5).
// Checks 1–4 block the whole calculation; checks 5–9 block only their parameter; check 10 is a warning
// because a duplicate letter is saved only after explicit confirmation [BP §38.10].

export type BlockingIssue =
  | { readonly code: 'no_active_sizes' }
  | { readonly code: 'no_base_size' }
  | { readonly code: 'base_size_inactive' }
  | { readonly code: 'no_parameters' };

export interface IntegrityParameter extends ParameterGradingState {
  readonly id: string;
  readonly letter: string;
  readonly name: string;
}

export interface ParameterReport {
  readonly parameterId: string;
  readonly letter: string;
  readonly name: string;
  readonly issues: readonly GradingIssue[];
  readonly warnings: readonly GradingWarning[];
}

export interface IntegrityReport {
  readonly blocking: readonly BlockingIssue[];
  /** In parameter order. */
  readonly parameters: readonly ParameterReport[];
  /** Nothing blocks and every parameter can be calculated. */
  readonly ready: boolean;
}

/** BR-08d checks 1–3: without them nothing can be calculated. */
export const sizeBlockingIssues = (activeSizes: readonly SizeRef[], baseSizeId: string | null): BlockingIssue[] => {
  const blocking: BlockingIssue[] = [];
  if (activeSizes.length === 0) blocking.push({ code: 'no_active_sizes' });
  if (baseSizeId === null) blocking.push({ code: 'no_base_size' });
  else if (!activeSizes.some((s) => s.id === baseSizeId)) blocking.push({ code: 'base_size_inactive' });
  return blocking;
};

export const checkIntegrity = (input: {
  /** Active model sizes in model order. */
  readonly activeSizes: readonly SizeRef[];
  readonly baseSizeId: string | null;
  /** Parameters that are not removed, in order. */
  readonly parameters: readonly IntegrityParameter[];
  /** Every size, for range bounds outside the model (D-15). */
  readonly sizes: ReadonlyMap<string, SizeRef>;
}): IntegrityReport => {
  const blocking = sizeBlockingIssues(input.activeSizes, input.baseSizeId);
  if (input.parameters.length === 0) blocking.push({ code: 'no_parameters' });

  const transitions = transitionsOf(input.activeSizes);
  const parameters = input.parameters.map((parameter): ParameterReport => {
    const { issues, warnings } = analyzeParameter(parameter, transitions, input.sizes);
    const duplicate = input.parameters.some((other) => other.id !== parameter.id && sameLetter(other.letter, parameter.letter));
    return {
      parameterId: parameter.id,
      letter: parameter.letter,
      name: parameter.name,
      issues,
      warnings: duplicate ? [...warnings, { code: 'duplicate_letter', letter: parameter.letter }] : warnings,
    };
  });

  return { blocking, parameters, ready: blocking.length === 0 && parameters.every((p) => p.issues.length === 0) };
};
