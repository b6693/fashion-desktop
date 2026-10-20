import type { Repositories, UnitOfWork } from '../../../ports/UnitOfWork';
import type { SerialQueue } from './SerialQueue';
import type { SqlExecutor } from './SqlExecutor';

// Local UnitOfWork (docs/00-architecture.md §5.1): the queue keeps other callers out while
// BEGIN IMMEDIATE … COMMIT / ROLLBACK runs on the bridge's single connection (D-40).

export class SqliteUnitOfWork implements UnitOfWork {
  constructor(
    private readonly executor: SqlExecutor,
    private readonly queue: SerialQueue,
    private readonly createRepositories: (executor: SqlExecutor) => Repositories,
  ) {}

  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    return this.queue.exclusive(async () => {
      await this.executor.execute('BEGIN IMMEDIATE');
      try {
        const result = await work(this.createRepositories(this.executor));
        await this.executor.execute('COMMIT');
        return result;
      } catch (cause) {
        // A failed COMMIT may already have ended the transaction; the original error matters more.
        await this.executor.execute('ROLLBACK').catch(() => undefined);
        throw cause;
      }
    });
  }
}
