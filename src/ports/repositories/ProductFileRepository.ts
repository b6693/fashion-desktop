import type { FileReference } from '../../domain/files/FileReference';
import type { ModelStatus } from '../../domain/models/Model';
import type { ProductFile, ProductFileFile, ProductFileModel, ProductFileStatus } from '../../domain/productFiles/ProductFile';

// Product files, their models and linked files (docs/03-data-model.md §21–22א; D-06, D-09).

export interface ProductFileSummary extends ProductFile {
  readonly clientName: string;
  readonly seasonName: string;
  readonly modelCount: number;
  readonly folder: FileReference | null;
}

export interface ProductFileModelView extends ProductFileModel {
  readonly modelName: string;
  readonly modelNumber: string | null;
  readonly modelStatus: ModelStatus;
}

export interface ProductFileFileView extends ProductFileFile {
  readonly reference: FileReference;
}

export interface ProductFileListFilter {
  readonly clientId?: string;
  readonly seasonId?: string;
  /** Archived product files are hidden unless requested. */
  readonly includeArchived?: boolean;
  readonly status?: ProductFileStatus;
}

export interface ProductFileRepository {
  /** By name. */
  list(filter: ProductFileListFilter): Promise<ProductFileSummary[]>;
  get(id: string): Promise<ProductFileSummary | null>;
  findByName(seasonId: string, name: string): Promise<ProductFile | null>;
  insert(productFile: ProductFile): Promise<void>;
  update(productFile: ProductFile): Promise<void>;
  /** Its model links and file links go by CASCADE. */
  delete(id: string): Promise<void>;

  /** In sort order. */
  listModels(productFileId: string): Promise<ProductFileModelView[]>;
  /** D-06: the product file of a model, if any. */
  findByModel(modelId: string): Promise<ProductFileSummary | null>;
  insertModel(link: ProductFileModel): Promise<void>;
  updateModel(link: ProductFileModel): Promise<void>;
  deleteModel(linkId: string): Promise<void>;

  listFiles(productFileId: string): Promise<ProductFileFileView[]>;
  getFile(id: string): Promise<ProductFileFileView | null>;
  insertFile(file: ProductFileFile): Promise<void>;
  deleteFile(id: string): Promise<void>;
}
