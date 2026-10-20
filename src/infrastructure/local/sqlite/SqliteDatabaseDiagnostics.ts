import type { DatabaseDiagnostics, DatabaseInfo } from '../../../ports/services/DatabaseDiagnostics';
import type { SerialQueue } from './SerialQueue';
import type { SqlExecutor } from './SqlExecutor';
import { readSchemaVersion } from './migrate';

export class SqliteDatabaseDiagnostics implements DatabaseDiagnostics {
  constructor(
    private readonly executor: SqlExecutor,
    private readonly queue: SerialQueue,
    private readonly options: { readonly databaseLocation: string; readonly latestKnownSchemaVersion: number },
  ) {}

  getInfo(): Promise<DatabaseInfo> {
    return this.queue.exclusive(async () => {
      const [version] = await this.executor.select<{ version: string }>('SELECT sqlite_version() AS version');
      const [fk] = await this.executor.select<{ foreign_keys: number }>('PRAGMA foreign_keys');
      const [journal] = await this.executor.select<{ journal_mode: string }>('PRAGMA journal_mode');
      return {
        sqliteVersion: version?.version ?? 'unknown',
        schemaVersion: await readSchemaVersion(this.executor),
        latestKnownSchemaVersion: this.options.latestKnownSchemaVersion,
        foreignKeysEnabled: fk?.foreign_keys === 1,
        journalMode: journal?.journal_mode ?? 'unknown',
        databaseLocation: this.options.databaseLocation,
      };
    });
  }
}
