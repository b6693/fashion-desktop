import type { LookupItem } from '../../domain/lookups/LookupItem';

export interface LookupItemWithUsage extends LookupItem {
  /** Number of models using the value; a used value can only be deactivated (D-25). */
  readonly usageCount: number;
}

/** Shared shape of the two user-managed value lists (docs/03-data-model.md §4א). */
export interface LookupRepository {
  /** All values, active and inactive, by sort order. */
  list(): Promise<LookupItemWithUsage[]>;
  get(id: string): Promise<LookupItemWithUsage | null>;
  findByName(name: string): Promise<LookupItem | null>;
  insert(item: LookupItem): Promise<void>;
  update(item: LookupItem): Promise<void>;
  delete(id: string): Promise<void>;
}

export type ModelTypeRepository = LookupRepository;
export type ModelCategoryRepository = LookupRepository;
