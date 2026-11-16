import type { TimeEntry } from '../../domain/timeEntries/TimeEntry';

// Time entries (docs/03-data-model.md §24, BR-22).

/** The running timer with the model it belongs to (D-21: at most one). */
export interface ActiveTimeEntry extends TimeEntry {
  readonly modelName: string;
  readonly clientName: string;
}

export interface TimeEntryRepository {
  /** Newest first. */
  listByModel(modelId: string): Promise<TimeEntry[]>;
  get(id: string): Promise<TimeEntry | null>;
  getActive(): Promise<ActiveTimeEntry | null>;
  insert(entry: TimeEntry): Promise<void>;
  update(entry: TimeEntry): Promise<void>;
  delete(id: string): Promise<void>;
}
