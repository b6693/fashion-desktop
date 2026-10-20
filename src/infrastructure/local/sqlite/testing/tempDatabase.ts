// Fresh database file in a temporary folder – tests never touch the user's real database.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Logger } from '../../../../ports/services/Logger';
import { NodeSqlExecutor } from './NodeSqlExecutor';

export interface TempDatabase {
  readonly path: string;
  open(): NodeSqlExecutor;
  cleanup(): void;
}

export const createTempDatabase = (): TempDatabase => {
  const dir = mkdtempSync(join(tmpdir(), 'midda-tova-test-'));
  const path = join(dir, 'app.db');
  const opened: NodeSqlExecutor[] = [];
  return {
    path,
    open: () => {
      const executor = new NodeSqlExecutor(path);
      opened.push(executor);
      return executor;
    },
    cleanup: () => {
      for (const executor of opened) {
        try {
          executor.close();
        } catch {
          // already closed by the test
        }
      }
      rmSync(dir, { recursive: true, force: true });
    },
  };
};

export const testLogger: Logger = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };
