/** Read-only technical state of the database, for the system info and health check screens. */
export interface DatabaseInfo {
  readonly sqliteVersion: string;
  readonly schemaVersion: number;
  readonly latestKnownSchemaVersion: number;
  readonly foreignKeysEnabled: boolean;
  readonly journalMode: string;
  /** For display only. Business logic never uses this value. */
  readonly databaseLocation: string;
}

export interface DatabaseDiagnostics {
  getInfo(): Promise<DatabaseInfo>;
}
