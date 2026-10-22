import { hasErrors } from '../../domain/common/validation';
import { validateGradingRulesInput } from '../../domain/grading/rules';
import type { ModelParameter } from '../../domain/parameters/ModelParameter';
import type { UnitOfWork } from '../../ports/UnitOfWork';
import type { ManualGradingRule, RangeGradingRule } from '../../ports/repositories/GradingRuleRepository';
import type { Clock } from '../../ports/services/Clock';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';
import type { GradingRuleUseCases } from '../UseCases';
import { createRunner, notFound, validationFailed } from '../common/useCaseRunner';
import { loadGradingContext, parameterGrading } from './gradingContext';

// Grading method and rules per parameter (BR-08, D-15; docs/02-ui-spec.md §8.6). No calculation here.

export interface GradingRuleDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
}

export const makeGradingRuleUseCases = ({ uow, clock, ids, logger }: GradingRuleDeps): GradingRuleUseCases => {
  const run = createRunner(logger);

  return {
    overview: (modelId) =>
      run('gradingRules.overview', () =>
        uow.run(async (repos) => {
          const context = await loadGradingContext(repos, modelId);
          return {
            activeSizes: context.activeSizes,
            transitions: context.transitions,
            sizes: [...context.sizes.values()].sort((a, b) => a.generalOrder - b.generalOrder),
            parameters: context.parameters.map((p) => parameterGrading(context, p)),
          };
        }),
      ),

    save: (parameterId, input) =>
      run('gradingRules.save', () =>
        uow.run(async (repos) => {
          const current = await repos.parameters.get(parameterId);
          if (current === null || current.removedAt !== null) throw notFound('parameter', parameterId);
          const context = await loadGradingContext(repos, current.modelId);
          const { fields, errors } = validateGradingRulesInput(input, context.sizes, context.transitions);
          if (hasErrors(errors)) throw validationFailed(errors);

          const now = clock.now();
          const parameter: ModelParameter = { ...current, gradingMethod: fields.method, fixedIncrement: fields.fixedIncrement, updatedAt: now };
          const base = { modelParameterId: parameter.id, createdAt: now, updatedAt: now };
          const ranges: RangeGradingRule[] = fields.ranges.map((r, i) => ({ ...base, ...r, id: ids.newId(), sortOrder: i + 1 }));
          const manual: ManualGradingRule[] = fields.manual.map((r, i) => ({ ...base, ...r, id: ids.newId(), sortOrder: i + 1 }));

          // One transaction: method, increment and every row of the parameter; only the chosen method's rules stay.
          await repos.parameters.update(parameter);
          await repos.gradingRules.replaceForParameter(parameter.id, { ranges, manual });
          logger.info('grading rules saved', { parameterId, method: fields.method, ranges: ranges.length, manual: manual.length });
          return parameterGrading({ ...context, rules: { ...context.rules, [parameter.id]: { ranges, manual } } }, parameter);
        }),
      ),
  };
};
