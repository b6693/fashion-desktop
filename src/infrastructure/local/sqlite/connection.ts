import { AppErrorException, appError } from '../../../shared/AppError';
import type { SqlExecutor } from './SqlExecutor';

// Applied to every connection when it is opened (docs/00-architecture.md §5.2, .claude/rules/database.md).
// PRAGMAs go through `select` because some of them return a row.

export const BUSY_TIMEOUT_MS = 5000;

export const configureConnection = async (executor: SqlExecutor): Promise<void> => {
  await executor.select('PRAGMA foreign_keys = ON');
  await executor.select('PRAGMA journal_mode = WAL');
  await executor.select(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  await executor.select('PRAGMA synchronous = NORMAL');

  const [row] = await executor.select<{ foreign_keys: number }>('PRAGMA foreign_keys');
  if (row?.foreign_keys !== 1) {
    throw new AppErrorException(appError('DB_ERROR', 'foreign_keys could not be enabled'));
  }
};
