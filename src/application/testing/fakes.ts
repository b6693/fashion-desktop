// In-memory test doubles for application tests – no SQLite, no Tauri (.claude/rules/testing.md).
import type { Uuid } from '../../shared/ids';
import type { JsonValue } from '../../shared/json';
import type { IsoDateTime } from '../../shared/time';
import type { Client } from '../../domain/clients/Client';
import { sameName, type LookupItem } from '../../domain/lookups/LookupItem';
import { isOpenStatus, type Model } from '../../domain/models/Model';
import type { Season } from '../../domain/seasons/Season';
import type { ApplicationSetting, ApplicationSettingsRepository } from '../../ports/repositories/ApplicationSettingsRepository';
import type { ClientListFilter, ClientRepository, ClientSummary } from '../../ports/repositories/ClientRepository';
import type { LookupItemWithUsage, LookupRepository } from '../../ports/repositories/LookupRepository';
import type { ModelListFilter, ModelRepository, ModelSummary } from '../../ports/repositories/ModelRepository';
import type { SeasonRepository, SeasonSummary } from '../../ports/repositories/SeasonRepository';
import type { Repositories, UnitOfWork } from '../../ports/UnitOfWork';
import type { Clock } from '../../ports/services/Clock';
import type { DatabaseDiagnostics, DatabaseInfo } from '../../ports/services/DatabaseDiagnostics';
import type { IdGenerator } from '../../ports/services/IdGenerator';
import type { Logger } from '../../ports/services/Logger';

export interface Tables {
  settings: Map<string, ApplicationSetting>;
  clients: Map<string, Client>;
  seasons: Map<string, Season>;
  models: Map<string, Model>;
  modelTypes: Map<string, LookupItem>;
  modelCategories: Map<string, LookupItem>;
}

export const emptyTables = (): Tables => ({
  settings: new Map(),
  clients: new Map(),
  seasons: new Map(),
  models: new Map(),
  modelTypes: new Map(),
  modelCategories: new Map(),
});

const includes = (text: string | null, search: string) => (text ?? '').toLowerCase().includes(search.toLowerCase());

class SettingsRepo implements ApplicationSettingsRepository {
  constructor(private readonly t: Tables) {}
  async get(key: string) {
    return this.t.settings.get(key) ?? null;
  }
  async set(key: string, value: JsonValue, now: IsoDateTime) {
    const existing = this.t.settings.get(key);
    this.t.settings.set(key, { key, value, createdAt: existing?.createdAt ?? now, updatedAt: now });
  }
  async delete(key: string) {
    this.t.settings.delete(key);
  }
}

class ClientRepo implements ClientRepository {
  constructor(private readonly t: Tables) {}
  private summary(client: Client): ClientSummary {
    const models = [...this.t.models.values()].filter((m) => m.clientId === client.id);
    return {
      ...client,
      seasonCount: [...this.t.seasons.values()].filter((s) => s.clientId === client.id).length,
      modelCount: models.length,
      openModelCount: models.filter((m) => m.archivedAt === null && isOpenStatus(m.status)).length,
    };
  }
  async list(filter: ClientListFilter) {
    return [...this.t.clients.values()]
      .filter((c) => (filter.status ? c.status === filter.status : true))
      .filter((c) => (filter.search ? includes(c.name, filter.search) : true))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => this.summary(c));
  }
  async get(id: string) {
    const client = this.t.clients.get(id);
    return client ? this.summary(client) : null;
  }
  async findByName(name: string) {
    return [...this.t.clients.values()].find((c) => sameName(c.name, name)) ?? null;
  }
  async insert(client: Client) {
    this.t.clients.set(client.id, client);
  }
  async update(client: Client) {
    this.t.clients.set(client.id, client);
  }
  async delete(id: string) {
    this.t.clients.delete(id);
  }
  async countActive() {
    return [...this.t.clients.values()].filter((c) => c.status === 'active').length;
  }
}

class SeasonRepo implements SeasonRepository {
  constructor(private readonly t: Tables) {}
  private summary(season: Season): SeasonSummary {
    return {
      ...season,
      clientName: this.t.clients.get(season.clientId)?.name ?? '',
      modelCount: [...this.t.models.values()].filter((m) => m.seasonId === season.id).length,
    };
  }
  async listByClient(clientId: string) {
    return [...this.t.seasons.values()].filter((s) => s.clientId === clientId).map((s) => this.summary(s));
  }
  async get(id: string) {
    const season = this.t.seasons.get(id);
    return season ? this.summary(season) : null;
  }
  async findByName(clientId: string, name: string) {
    return [...this.t.seasons.values()].find((s) => s.clientId === clientId && s.name === name.trim()) ?? null;
  }
  async insert(season: Season) {
    this.t.seasons.set(season.id, season);
  }
  async update(season: Season) {
    this.t.seasons.set(season.id, season);
  }
  async delete(id: string) {
    this.t.seasons.delete(id);
  }
}

class ModelRepo implements ModelRepository {
  constructor(private readonly t: Tables) {}
  private summary(model: Model): ModelSummary {
    return {
      ...model,
      clientName: this.t.clients.get(model.clientId)?.name ?? '',
      seasonName: this.t.seasons.get(model.seasonId)?.name ?? '',
      modelTypeName: this.t.modelTypes.get(model.modelTypeId)?.name ?? '',
      categoryName: model.categoryId ? (this.t.modelCategories.get(model.categoryId)?.name ?? null) : null,
    };
  }
  async list(filter: ModelListFilter) {
    const { clientId, seasonId, status, modelTypeId, search, includeArchived } = filter;
    return [...this.t.models.values()]
      .filter((m) => (clientId ? m.clientId === clientId : true))
      .filter((m) => (seasonId ? m.seasonId === seasonId : true))
      .filter((m) => (modelTypeId ? m.modelTypeId === modelTypeId : true))
      .filter((m) => (status === undefined ? true : status === 'open' ? isOpenStatus(m.status) : m.status === status))
      .filter((m) => (search ? includes(m.name, search) || includes(m.modelNumber, search) : true))
      .filter((m) => (includeArchived ? true : m.archivedAt === null))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((m) => this.summary(m));
  }
  async get(id: string) {
    const model = this.t.models.get(id);
    return model ? this.summary(model) : null;
  }
  async findByNumber(seasonId: string, modelNumber: string) {
    return [...this.t.models.values()].find((m) => m.seasonId === seasonId && m.modelNumber === modelNumber) ?? null;
  }
  async insert(model: Model) {
    this.t.models.set(model.id, model);
  }
  async update(model: Model) {
    this.t.models.set(model.id, model);
  }
  async delete(id: string) {
    this.t.models.delete(id);
  }
  async countOpen() {
    return [...this.t.models.values()].filter((m) => m.archivedAt === null && isOpenStatus(m.status)).length;
  }
}

class LookupRepo implements LookupRepository {
  constructor(
    private readonly t: Tables,
    private readonly kind: 'modelTypes' | 'modelCategories',
  ) {}
  private get table() {
    return this.t[this.kind];
  }
  private withUsage(item: LookupItem): LookupItemWithUsage {
    const field = this.kind === 'modelTypes' ? 'modelTypeId' : 'categoryId';
    return { ...item, usageCount: [...this.t.models.values()].filter((m) => m[field] === item.id).length };
  }
  async list() {
    return [...this.table.values()].sort((a, b) => a.sortOrder - b.sortOrder).map((i) => this.withUsage(i));
  }
  async get(id: string) {
    const item = this.table.get(id);
    return item ? this.withUsage(item) : null;
  }
  async findByName(name: string) {
    return [...this.table.values()].find((i) => sameName(i.name, name)) ?? null;
  }
  async insert(item: LookupItem) {
    this.table.set(item.id, item);
  }
  async update(item: LookupItem) {
    this.table.set(item.id, item);
  }
  async delete(id: string) {
    this.table.delete(id);
  }
}

export const createInMemoryRepositories = (t: Tables): Repositories => ({
  applicationSettings: new SettingsRepo(t),
  clients: new ClientRepo(t),
  seasons: new SeasonRepo(t),
  models: new ModelRepo(t),
  modelTypes: new LookupRepo(t, 'modelTypes'),
  modelCategories: new LookupRepo(t, 'modelCategories'),
});

/** Transactional in-memory UnitOfWork: work runs on a copy that replaces the tables only on success. */
export class InMemoryUnitOfWork implements UnitOfWork {
  tables: Tables = emptyTables();

  constructor(private readonly options: { readonly ignoreRollback?: boolean } = {}) {}

  /** Stage 0 tests read the settings table directly. */
  get settings(): Map<string, ApplicationSetting> {
    return this.tables.settings;
  }

  async run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    const draft = this.options.ignoreRollback ? this.tables : structuredClone(this.tables);
    const result = await work(createInMemoryRepositories(draft));
    this.tables = draft;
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
