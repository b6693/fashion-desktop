import type { Model, ModelStatus } from '../../domain/models/Model';

/** A model with the display names of its references. */
export interface ModelSummary extends Model {
  readonly clientName: string;
  readonly seasonName: string;
  readonly modelTypeName: string;
  readonly categoryName: string | null;
  readonly initialSizeSetName: string | null;
  readonly baseSizeLabel: string | null;
  /** Active sizes in model order: first and last label (size range, docs/02-ui-spec.md §8.1), and count. */
  readonly firstSizeLabel: string | null;
  readonly lastSizeLabel: string | null;
  readonly activeSizeCount: number;
  /** Source shown on the general tab (AT-03, AT-04). */
  readonly sourceMasterName: string | null;
  readonly sourceMasterVersion: number | null;
  readonly sourceModelName: string | null;
}

export interface ModelListFilter {
  readonly clientId?: string;
  readonly seasonId?: string;
  /** 'open' = every status except completed. */
  readonly status?: ModelStatus | 'open';
  readonly modelTypeId?: string;
  /** Substring of the name or the model number. */
  readonly search?: string;
  /** D-23: archived models are hidden unless requested. */
  readonly includeArchived?: boolean;
}

export interface ModelRepository {
  /** Most recently updated first. */
  list(filter: ModelListFilter): Promise<ModelSummary[]>;
  get(id: string): Promise<ModelSummary | null>;
  findByNumber(seasonId: string, modelNumber: string): Promise<Model | null>;
  insert(model: Model): Promise<void>;
  update(model: Model): Promise<void>;
  delete(id: string): Promise<void>;
  /** Not archived and not completed. */
  countOpen(): Promise<number>;
  /** Models duplicated from this one; the source then cannot be deleted (RESTRICT). */
  countDuplicatesOf(modelId: string): Promise<number>;
}
