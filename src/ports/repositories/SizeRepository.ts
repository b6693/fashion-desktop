import type { ModelSize } from '../../domain/sizes/ModelSize';
import type { Size, SizeType } from '../../domain/sizes/Size';
import type { SizeSet, SizeSetItem } from '../../domain/sizes/SizeSet';

// Sizes, size sets and model sizes (docs/03-data-model.md §6–9). One file, three repositories
// (docs/00-architecture.md §3.3).

export interface SizeWithUsage extends Size {
  /** References from sets, models and model sizes; a used size can only be deactivated (BR-18). */
  readonly usageCount: number;
}

export interface SizeRepository {
  /** All sizes, active and inactive, by general order. */
  list(): Promise<SizeWithUsage[]>;
  get(id: string): Promise<SizeWithUsage | null>;
  findByLabel(sizeType: SizeType, label: string): Promise<Size | null>;
  insert(size: Size): Promise<void>;
  update(size: Size): Promise<void>;
  delete(id: string): Promise<void>;
}

/** A set item with the size it points to. */
export interface SizeSetItemView extends SizeSetItem {
  readonly label: string;
  readonly sizeType: SizeType;
  readonly sizeIsActive: boolean;
}

export interface SizeSetDetail extends SizeSet {
  /** In set order. */
  readonly items: readonly SizeSetItemView[];
  readonly defaultBaseSizeLabel: string | null;
  /** Models created from the set; a used set can only be deactivated (BR-18). */
  readonly usageCount: number;
}

export interface SizeSetRepository {
  /** All sets, active and inactive, by name. */
  list(): Promise<SizeSetDetail[]>;
  get(id: string): Promise<SizeSetDetail | null>;
  findByName(name: string): Promise<SizeSet | null>;
  insert(set: SizeSet): Promise<void>;
  update(set: SizeSet): Promise<void>;
  delete(id: string): Promise<void>;
  /** Replaces all items of the set (saved together with the set – docs/03-data-model.md §8). */
  replaceItems(sizeSetId: string, items: readonly SizeSetItem[]): Promise<void>;
}

/** A model size with the size it points to. */
export interface ModelSizeView extends ModelSize {
  readonly label: string;
  readonly sizeType: SizeType;
  /** General order (`sizes.sort_order`) – used to place a new size (BR-06). */
  readonly generalOrder: number;
}

export interface ModelSizeRepository {
  /** All sizes of the model, active and inactive, in model order. */
  listByModel(modelId: string): Promise<ModelSizeView[]>;
  get(id: string): Promise<ModelSizeView | null>;
  insert(modelSize: ModelSize): Promise<void>;
  update(modelSize: ModelSize): Promise<void>;
  delete(id: string): Promise<void>;
}
