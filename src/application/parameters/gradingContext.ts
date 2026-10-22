import { analyzeParameter, transitionsOf, type SizeRef, type Transition } from '../../domain/grading/rules';
import type { Model } from '../../domain/models/Model';
import type { ModelParameter } from '../../domain/parameters/ModelParameter';
import type { Repositories } from '../../ports/UnitOfWork';
import type { ParameterRules } from '../../ports/repositories/GradingRuleRepository';
import type { ParameterGrading } from '../UseCases';
import { notFound } from '../common/useCaseRunner';
import { toModel } from '../models/toModel';

// Everything the grading rules and the integrity check need for one model, read in one transaction.

export interface GradingContext {
  readonly model: Model;
  /** Every size by id (D-15: range bounds may be sizes outside the model). */
  readonly sizes: ReadonlyMap<string, SizeRef & { readonly isActive: boolean }>;
  /** Active model sizes in model order. */
  readonly activeSizes: readonly SizeRef[];
  /** size id → model size id of the active sizes (working table cells point at model sizes). */
  readonly modelSizeIdOf: ReadonlyMap<string, string>;
  readonly transitions: readonly Transition[];
  readonly parameters: readonly ModelParameter[];
  readonly rules: Readonly<Record<string, ParameterRules>>;
}

const NO_RULES: ParameterRules = { ranges: [], manual: [] };

export const loadGradingContext = async (repos: Repositories, modelId: string): Promise<GradingContext> => {
  const summary = await repos.models.get(modelId);
  if (summary === null) throw notFound('model', modelId);
  const allSizes = await repos.sizes.list();
  const sizes = new Map(allSizes.map((s) => [s.id as string, { id: s.id, label: s.label, generalOrder: s.sortOrder, isActive: s.isActive }]));
  const activeModelSizes = (await repos.modelSizes.listByModel(modelId)).filter((s) => s.isActive);
  const activeSizes = activeModelSizes.map((s) => ({ id: s.sizeId, label: s.label, generalOrder: s.generalOrder }));
  return {
    model: toModel(summary),
    sizes,
    activeSizes,
    modelSizeIdOf: new Map(activeModelSizes.map((s) => [s.sizeId as string, s.id as string])),
    transitions: transitionsOf(activeSizes),
    parameters: await repos.parameters.listByModel(modelId),
    rules: await repos.gradingRules.listByModel(modelId),
  };
};

export const rulesOf = (context: GradingContext, parameterId: string): ParameterRules => context.rules[parameterId] ?? NO_RULES;

/** One parameter with its rules, missing items and warnings (BR-08d, D-15). */
export const parameterGrading = (context: GradingContext, parameter: ModelParameter): ParameterGrading => {
  const rules = rulesOf(context, parameter.id);
  const { issues, warnings } = analyzeParameter({ ...parameter, ...rules }, context.transitions, context.sizes);
  return { parameter, ranges: rules.ranges, manual: rules.manual, issues, warnings };
};
