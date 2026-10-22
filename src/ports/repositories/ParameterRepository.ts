import type { ModelParameter } from '../../domain/parameters/ModelParameter';
import type { DictionaryEntry } from '../../domain/parameters/ParameterDictionary';

// Model parameters and the parameter library (docs/03-data-model.md §10–11).

export interface DictionaryEntryWithUsage extends DictionaryEntry {
  /** Parameters that came from the entry; a used entry can only be deactivated (BR-18). */
  readonly usageCount: number;
}

export interface ParameterDictionaryRepository {
  /** All entries, active and inactive, by name. */
  list(): Promise<DictionaryEntryWithUsage[]>;
  get(id: string): Promise<DictionaryEntryWithUsage | null>;
  findByName(name: string): Promise<DictionaryEntry | null>;
  insert(entry: DictionaryEntry): Promise<void>;
  update(entry: DictionaryEntry): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface ParameterRepository {
  /** Parameters of the model that are not removed, by sort order. */
  listByModel(modelId: string): Promise<ModelParameter[]>;
  get(id: string): Promise<ModelParameter | null>;
  insert(parameter: ModelParameter): Promise<void>;
  update(parameter: ModelParameter): Promise<void>;
  /** Deletes the parameter; its rules go by CASCADE. */
  delete(id: string): Promise<void>;
}
