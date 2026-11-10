import type { GradingMethod } from '../grading/rules';

// Copying the grading structure of a model or a master (BR-02, BR-03, BR-04, BR-05) – pure.
// The copy gets new ids for every parameter and rule; values are copied as they are, including rules
// for sizes outside the target (they are ignored in calculation – BR-08). Sort order becomes 1..n.

export interface StructureRule {
  readonly fromSizeId: string;
  readonly toSizeId: string;
  readonly increment: number;
  readonly sortOrder: number;
  readonly notes: string | null;
}

export interface StructureParameter {
  /** Id in the source – kept as `sourceId` in the copy. */
  readonly id: string;
  readonly letter: string;
  readonly name: string;
  readonly dictionaryId: string | null;
  readonly sortOrder: number;
  readonly baseValue: number | null;
  readonly gradingMethod: GradingMethod | null;
  readonly fixedIncrement: number | null;
  readonly notes: string | null;
  readonly ranges: readonly StructureRule[];
  readonly manual: readonly StructureRule[];
}

export interface CopiedRule extends StructureRule {
  readonly id: string;
}

export interface CopiedParameter extends Omit<StructureParameter, 'ranges' | 'manual'> {
  readonly sourceId: string;
  readonly ranges: readonly CopiedRule[];
  readonly manual: readonly CopiedRule[];
}

export const copyStructure = (source: readonly StructureParameter[], newId: () => string): CopiedParameter[] =>
  [...source]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((parameter, index) => {
      const id = newId();
      const copyRules = (rules: readonly StructureRule[]): CopiedRule[] =>
        [...rules].sort((a, b) => a.sortOrder - b.sortOrder).map((rule) => ({ ...rule, id: newId() }));
      return {
        ...parameter,
        id,
        sourceId: parameter.id,
        sortOrder: index + 1,
        ranges: copyRules(parameter.ranges),
        manual: copyRules(parameter.manual),
      };
    });

export const countRules = (parameters: readonly Pick<StructureParameter, 'ranges' | 'manual'>[]): number =>
  parameters.reduce((total, p) => total + p.ranges.length + p.manual.length, 0);
