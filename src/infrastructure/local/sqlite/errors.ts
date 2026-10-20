import { AppErrorException, appError, type AppError } from '../../../shared/AppError';
import type { SqlExecutor } from './SqlExecutor';

// Converts raw driver errors into AppError so application and UI never see SQLite messages
// (docs/00-architecture.md §12). Both drivers report SQLite's own message text.

export const mapSqliteError = (cause: unknown): AppError => {
  if (cause instanceof AppErrorException) return cause.appError;
  const message = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : JSON.stringify(cause);
  if (/UNIQUE constraint failed/i.test(message)) return appError('CONFLICT_UNIQUE', message);
  if (/FOREIGN KEY constraint failed/i.test(message)) return appError('CONFLICT_FOREIGN_KEY', message);
  return appError('DB_ERROR', message);
};

export const withErrorMapping = (executor: SqlExecutor): SqlExecutor => {
  const mapped =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      try {
        return await fn(...args);
      } catch (cause) {
        throw new AppErrorException(mapSqliteError(cause));
      }
    };
  return {
    execute: mapped((sql, params) => executor.execute(sql, params)),
    select: mapped((sql, params) => executor.select(sql, params)) as SqlExecutor['select'],
    executeBatch: mapped((sql: string) => executor.executeBatch(sql)),
  };
};
