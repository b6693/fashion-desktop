// SqlExecutor for node tests only, on Node's built-in node:sqlite (docs/00-architecture.md §5.1).
// Never used by the application. Like the Rust bridge, it holds exactly one connection.
import { DatabaseSync } from 'node:sqlite';
import type { ExecuteResult, SqlExecutor, SqlRow, SqlValue } from '../SqlExecutor';

export class NodeSqlExecutor implements SqlExecutor {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
  }

  async execute(sql: string, params: readonly SqlValue[] = []): Promise<ExecuteResult> {
    const result = this.db.prepare(sql).run(...params);
    return { rowsAffected: Number(result.changes) };
  }

  async select<T extends SqlRow = SqlRow>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    // Rows come back with a null prototype; copy them into plain objects like the Tauri bridge returns.
    return this.db.prepare(sql).all(...params).map((row) => ({ ...row }) as T);
  }

  async executeBatch(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  close(): void {
    this.db.close();
  }
}
