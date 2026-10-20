import type { Model, ModelStatus } from '../../domain/models/Model';

/** A model with the display names of its references. */
export interface ModelSummary extends Model {
  readonly clientName: string;
  readonly seasonName: string;
  readonly modelTypeName: string;
  readonly categoryName: string | null;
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
}
