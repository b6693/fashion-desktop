import type { MasterGradingRule, MasterModel, MasterParameter, MasterParameterRules, MasterStatus } from '../../domain/masterModels/MasterModel';

// Master models, their parameters and rules (docs/03-data-model.md §12–13, §16).
// D-17: parameters and rules are written only when the master is created.

/** A master with the display names of its references. */
export interface MasterModelSummary extends MasterModel {
  readonly modelTypeName: string;
  readonly categoryName: string | null;
  readonly sizeSetName: string;
  readonly baseSizeLabel: string;
  readonly createdFromModelName: string | null;
  readonly parameterCount: number;
  /** Models created from this master; such a master can only be archived (BR-18). */
  readonly usageCount: number;
}

export interface MasterModelListFilter {
  readonly status?: MasterStatus;
  readonly modelTypeId?: string;
  readonly categoryId?: string;
}

export interface MasterModelRepository {
  /** By name, then version number. */
  list(filter: MasterModelListFilter): Promise<MasterModelSummary[]>;
  get(id: string): Promise<MasterModelSummary | null>;
  highestVersion(familyId: string): Promise<number | null>;
  /** The latest version of the family – the previous version of a new one. */
  latestInFamily(familyId: string): Promise<MasterModel | null>;
  insert(master: MasterModel): Promise<void>;
  /** Only name, status, notes and updated_at change (D-17). */
  update(master: MasterModel): Promise<void>;
  /** By sort order. */
  listParameters(masterModelId: string): Promise<MasterParameter[]>;
  insertParameter(parameter: MasterParameter): Promise<void>;
  /** Rules of every parameter of the master, keyed by parameter id; rows in sort order. */
  listRules(masterModelId: string): Promise<Record<string, MasterParameterRules>>;
  insertRule(kind: 'range' | 'manual', rule: MasterGradingRule): Promise<void>;
  /** Masters saved from the model; the model then cannot be deleted (RESTRICT). */
  countCreatedFromModel(modelId: string): Promise<number>;
}
