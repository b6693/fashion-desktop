// In-memory test doubles for application tests – no SQLite, no Tauri (.claude/rules/testing.md).
import type { Uuid } from '../../shared/ids';
import type { JsonValue } from '../../shared/json';
import type { IsoDateTime } from '../../shared/time';
import type { ApplicationSetting, ApplicationSettingsRepository } from '../../ports/repositories/ApplicationSettingsRepository';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { DatabaseDiagnostics, DatabaseInfo } from '../../ports/services/DatabaseDiagnostics';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';

type SettingsTable = Map<string, ApplicationSetting>;

class InMemorySettingsRepository implements ApplicationSettingsRepository {
  constructor(private readonly table: SettingsTable) {}

  async get(key: string): Promise<ApplicationSetting | null> {
    return this.table.get(key) ?? null;
  }

  async set(key: string, value: JsonValue, now: IsoDateTime): Promise<void> {
    const existing = this.table.get(key);
    this.table.set(key, { key, value, createdAt: existing?.createdAt ?? now, updatedAt: now });
  }

  async delete(key: string): Promise<void> {
    this.table.delete(key);
  }
}

/** Transactional in-memory UnitOfWork: work runs on a copy that replaces the table only on success. */
export class InMemoryUnitOfWork implements UnitOfWork {
  settings: SettingsTable = new Map();

  constructor(private readonly options: { readonly ignoreRollback?: boolean } = {}) {}

  async run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    const draft: SettingsTable = this.options.ignoreRollback ? this.settings : new Map(this.settings);
    const result = await work({ applicationSettings: new InMemorySettingsRepository(draft) });
    this.settings = draft;
    return result;
  }
}

export class FakeClock implements Clock {
  constructor(private current = '2026-10-19T08:00:00.000Z') {}

  now(): IsoDateTime {
    return this.current as IsoDateTime;
  }

  set(value: string): void {
    this.current = value;
  }
}

export class SequentialIds implements IdGenerator {
  private counter = 0;

  newId(): Uuid {
    this.counter += 1;
    return `00000000-0000-4000-8000-${String(this.counter).padStart(12, '0')}` as Uuid;
  }
}

export const healthyDatabaseInfo: DatabaseInfo = {
  sqliteVersion: '3.50.4',
  schemaVersion: 1,
  latestKnownSchemaVersion: 1,
  foreignKeysEnabled: true,
  journalMode: 'wal',
  databaseLocation: 'test.db',
};

export const fakeDiagnostics = (info: Partial<DatabaseInfo> = {}): DatabaseDiagnostics => ({
  getInfo: async () => ({ ...healthyDatabaseInfo, ...info }),
});

export const silentLogger: Logger = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };
