// The only way the sqlite layer reaches a driver (docs/00-architecture.md §3.4).
// Production: TauriSqlExecutor (Rust bridge, D-40). Tests: testing/NodeSqlExecutor (node:sqlite).
// Implementations must use a single connection, so a transaction spans consecutive calls.

/** Booleans are stored as 0/1 (docs/03-data-model.md §0); no BLOBs in the business model. */
export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

export interface ExecuteResult {
  readonly rowsAffected: number;
}

export interface SqlExecutor {
  /** A single statement that returns no rows. Parameters are positional (`?`). */
  execute(sql: string, params?: readonly SqlValue[]): Promise<ExecuteResult>;
  /** A single statement; returns all rows as plain objects keyed by column name. */
  select<T extends SqlRow = SqlRow>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  /** Several statements without parameters – migration files only. */
  executeBatch(sql: string): Promise<void>;
}
