import type { FileReference, ModelFile } from '../../domain/files/FileReference';

// File references and the files of a model (docs/03-data-model.md §5, §5א). Disk work is FileService's.

export interface ModelFileView extends ModelFile {
  readonly reference: FileReference;
}

export interface FileReferenceRepository {
  getReference(id: string): Promise<FileReference | null>;
  findByKey(storageKey: string): Promise<FileReference | null>;
  insertReference(reference: FileReference): Promise<void>;
  /** Relink changes storage_key, display_name, size and type. */
  updateReference(reference: FileReference): Promise<void>;
  /** Only for a reference nothing points to; the file on disk stays. */
  deleteReference(id: string): Promise<void>;
  /** Model files and folders, payment documents, product file folders and files pointing to the reference. */
  countUsage(id: string): Promise<number>;

  /** Files of the model, oldest first (insertion order within the same time). */
  listModelFiles(modelId: string): Promise<ModelFileView[]>;
  getModelFile(id: string): Promise<ModelFileView | null>;
  insertModelFile(file: ModelFile): Promise<void>;
  updateModelFile(file: ModelFile): Promise<void>;
  deleteModelFile(id: string): Promise<void>;

  /** models.folder_file_reference_id. */
  getModelFolder(modelId: string): Promise<FileReference | null>;
  setModelFolder(modelId: string, referenceId: string | null): Promise<void>;
}
