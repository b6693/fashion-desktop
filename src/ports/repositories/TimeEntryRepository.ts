import type { TimeEntry } from '../../domain/timeEntries/TimeEntry';
import type { IsoDateTime } from '../../shared/time';

// Time entries (docs/03-data-model.md §24, BR-22).

/** The running timer with the model it belongs to (D-21: at most one). */
export interface ActiveTimeEntry extends TimeEntry {
  readonly modelName: string;
  readonly clientName: string;
}

/** D-44: a period of start times, [from, to); null = open on that side. */
export interface WorkTimeRange {
  readonly from: IsoDateTime | null;
  readonly to: IsoDateTime | null;
}

/** D-44: minutes of finished entries on one model, with the model's client. */
export interface ModelWorkTotal {
  readonly modelId: string;
  readonly clientId: string;
  readonly minutes: number;
}

export interface TimeEntryRepository {
  /** Newest first. */
  listByModel(modelId: string): Promise<TimeEntry[]>;
  get(id: string): Promise<TimeEntry | null>;
  getActive(): Promise<ActiveTimeEntry | null>;
  /** D-44: finished entries started within the range, summed per model; models without such entries are left out. */
  totalsByModel(range: WorkTimeRange): Promise<ModelWorkTotal[]>;
  insert(entry: TimeEntry): Promise<void>;
  update(entry: TimeEntry): Promise<void>;
  delete(id: string): Promise<void>;
}
