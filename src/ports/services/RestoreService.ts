// Interface only. Implemented in stage 9.

export interface RestoreService {
  /** Validates the backup, creates a safety backup, then replaces the database. */
  restore(fileHandle: string): Promise<void>;
}
