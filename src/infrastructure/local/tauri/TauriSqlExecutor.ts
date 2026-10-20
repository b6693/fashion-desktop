import { invoke } from '@tauri-apps/api/core';
import type { ExecuteResult, SqlExecutor, SqlRow, SqlValue } from '../sqlite/SqlExecutor';

// SqlExecutor over the Rust bridge (src-tauri/src/db.rs, D-40): one connection, generic commands.
// Rust errors arrive as { message }; they are rethrown as Error and mapped to AppError by sqlite/errors.ts.

const call = async <T>(command: string, args: Record<string, unknown>): Promise<T> => {
  try {
    return await invoke<T>(command, args);
  } catch (cause) {
    const message =
      typeof cause === 'object' && cause !== null && 'message' in cause ? String(cause.message) : String(cause);
    throw new Error(message, { cause });
  }
};

export class TauriSqlExecutor implements SqlExecutor {
  execute(sql: string, params: readonly SqlValue[] = []): Promise<ExecuteResult> {
    return call<ExecuteResult>('db_execute', { sql, params });
  }

  select<T extends SqlRow = SqlRow>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    return call<T[]>('db_select', { sql, params });
  }

  async executeBatch(sql: string): Promise<void> {
    await call<null>('db_execute_batch', { sql });
  }
}
