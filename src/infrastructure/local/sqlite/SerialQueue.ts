/**
 * Async mutex for the single database connection. Every database operation (UnitOfWork, diagnostics,
 * migrations) runs inside `exclusive`, so no statement can slip into another caller's open transaction.
 * Not re-entrant: code running inside `exclusive` must not call `exclusive` again.
 */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  exclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = this.tail.then(task);
    this.tail = next.catch(() => undefined);
    return next;
  }
}
