import type { RuleRow } from '../../domain/grading/rules';
import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';

// Range and manual grading rules of model parameters (docs/03-data-model.md §14–15).

export interface GradingRule extends RuleRow {
  readonly id: Uuid;
  readonly modelParameterId: Uuid;
  readonly sortOrder: number;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface RangeGradingRule extends GradingRule {
  readonly notes: string | null;
}

export type ManualGradingRule = GradingRule;

export interface ParameterRules {
  readonly ranges: readonly RangeGradingRule[];
  readonly manual: readonly ManualGradingRule[];
}

export interface GradingRuleRepository {
  /** Rules of every parameter of the model, keyed by parameter id; rows in sort order. */
  listByModel(modelId: string): Promise<Record<string, ParameterRules>>;
  /** Replaces all rules of one parameter – the rules are saved together (docs/02-ui-spec.md §8.6). */
  replaceForParameter(parameterId: string, rules: ParameterRules): Promise<void>;
}
