// In-memory test doubles for application tests – no SQLite, no Tauri (.claude/rules/testing.md).
import type { Uuid } from '../../shared/ids';
import type { JsonValue } from '../../shared/json';
import type { IsoDate, IsoDateTime } from '../../shared/time';
import type { Client } from '../../domain/clients/Client';
import { sameName, type LookupItem } from '../../domain/lookups/LookupItem';
import { isOpenStatus, type Model } from '../../domain/models/Model';
import type { Season } from '../../domain/seasons/Season';
import type { ModelParameter } from '../../domain/parameters/ModelParameter';
import type { DictionaryEntry } from '../../domain/parameters/ParameterDictionary';
import type { ModelSize } from '../../domain/sizes/ModelSize';
import type { WorkingTableCell } from '../../domain/workingTable/WorkingTableCell';
import type { MeasurementVersion, VersionValue } from '../../domain/versions/Version';
import type { MasterGradingRule, MasterModel, MasterParameter, MasterParameterRules } from '../../domain/masterModels/MasterModel';
import type { MasterModelListFilter, MasterModelRepository, MasterModelSummary } from '../../ports/repositories/MasterModelRepository';
import type { FileReference, ModelFile } from '../../domain/files/FileReference';
import type { FileReferenceRepository, ModelFileView } from '../../ports/repositories/FileReferenceRepository';
import type { Payment } from '../../domain/payments/Payment';
import type { PaymentListFilter, PaymentRepository, PaymentSummary } from '../../ports/repositories/PaymentRepository';
import type { TimeEntry } from '../../domain/timeEntries/TimeEntry';
import type { ModelWorkTotal, TimeEntryRepository, WorkTimeRange } from '../../ports/repositories/TimeEntryRepository';
import type { ProductFile, ProductFileFile, ProductFileModel } from '../../domain/productFiles/ProductFile';
import type { ProductFileListFilter, ProductFileRepository, ProductFileSummary } from '../../ports/repositories/ProductFileRepository';
import type { BackupRecord } from '../../domain/backup/Backup';
import type { BackupHistoryRepository } from '../../ports/repositories/BackupHistoryRepository';
import { sameSize, type Size, type SizeType } from '../../domain/sizes/Size';
import type { SizeSet, SizeSetItem } from '../../domain/sizes/SizeSet';
import type { ApplicationSetting, ApplicationSettingsRepository } from '../../ports/repositories/ApplicationSettingsRepository';
import type { ClientListFilter, ClientRepository, ClientSummary } from '../../ports/repositories/ClientRepository';
import type { LookupItemWithUsage, LookupRepository } from '../../ports/repositories/LookupRepository';
import type {
  GradingRuleRepository,
  ManualGradingRule,
  ParameterRules,
  RangeGradingRule,
} from '../../ports/repositories/GradingRuleRepository';
import type { ModelListFilter, ModelRepository, ModelSummary } from '../../ports/repositories/ModelRepository';
import type { DictionaryEntryWithUsage, ParameterDictionaryRepository, ParameterRepository } from '../../ports/repositories/ParameterRepository';
import type { SeasonRepository, SeasonSummary } from '../../ports/repositories/SeasonRepository';
import type {
  ModelSizeRepository,
  ModelSizeView,
  SizeRepository,
  SizeSetDetail,
  SizeSetRepository,
  SizeWithUsage,
} from '../../ports/repositories/SizeRepository';
import type { VersionRepository, VersionSummary } from '../../ports/repositories/VersionRepository';
import type { WorkingTableRepository } from '../../ports/repositories/WorkingTableRepository';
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
  sizes: Map<string, Size>;
  sizeSets: Map<string, SizeSet>;
  sizeSetItems: Map<string, SizeSetItem>;
  modelSizes: Map<string, ModelSize>;
  parameterDictionary: Map<string, DictionaryEntry>;
  parameters: Map<string, ModelParameter>;
  rangeRules: Map<string, RangeGradingRule>;
  manualRules: Map<string, ManualGradingRule>;
  workingTable: Map<string, WorkingTableCell>;
  versions: Map<string, MeasurementVersion>;
  versionValues: Map<string, VersionValue>;
  masterModels: Map<string, MasterModel>;
  masterParameters: Map<string, MasterParameter>;
  masterRangeRules: Map<string, MasterGradingRule>;
  masterManualRules: Map<string, MasterGradingRule>;
  fileReferences: Map<string, FileReference>;
  modelFiles: Map<string, ModelFile>;
  /** models.folder_file_reference_id */
  modelFolders: Map<string, string>;
  payments: Map<string, Payment>;
  timeEntries: Map<string, TimeEntry>;
  productFiles: Map<string, ProductFile>;
  productFileModels: Map<string, ProductFileModel>;
  productFileFiles: Map<string, ProductFileFile>;
  backupHistory: BackupRecord[];
}

export const emptyTables = (): Tables => ({
  settings: new Map(),
  clients: new Map(),
  seasons: new Map(),
  models: new Map(),
  modelTypes: new Map(),
  modelCategories: new Map(),
  sizes: new Map(),
  sizeSets: new Map(),
  sizeSetItems: new Map(),
  modelSizes: new Map(),
  parameterDictionary: new Map(),
  parameters: new Map(),
  rangeRules: new Map(),
  manualRules: new Map(),
  workingTable: new Map(),
  versions: new Map(),
  versionValues: new Map(),
  masterModels: new Map(),
  masterParameters: new Map(),
  masterRangeRules: new Map(),
  masterManualRules: new Map(),
  fileReferences: new Map(),
  modelFiles: new Map(),
  modelFolders: new Map(),
  payments: new Map(),
  timeEntries: new Map(),
  productFiles: new Map(),
  productFileModels: new Map(),
  productFileFiles: new Map(),
  backupHistory: [],
});

/** ON DELETE CASCADE of working table cells. */
const deleteCellsWhere = (t: Tables, match: (c: WorkingTableCell) => boolean) => {
  for (const c of [...t.workingTable.values()]) if (match(c)) t.workingTable.delete(c.id);
};

/** ON DELETE CASCADE of a parameter's rules. */
const deleteRulesOf = (t: Tables, parameterId: string) => {
  for (const r of [...t.rangeRules.values()]) if (r.modelParameterId === parameterId) t.rangeRules.delete(r.id);
  for (const r of [...t.manualRules.values()]) if (r.modelParameterId === parameterId) t.manualRules.delete(r.id);
};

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
    const label = (sizeId: string | null) => (sizeId ? (this.t.sizes.get(sizeId)?.label ?? null) : null);
    const active = [...this.t.modelSizes.values()]
      .filter((s) => s.modelId === model.id && s.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    return {
      ...model,
      clientName: this.t.clients.get(model.clientId)?.name ?? '',
      seasonName: this.t.seasons.get(model.seasonId)?.name ?? '',
      modelTypeName: this.t.modelTypes.get(model.modelTypeId)?.name ?? '',
      categoryName: model.categoryId ? (this.t.modelCategories.get(model.categoryId)?.name ?? null) : null,
      initialSizeSetName: model.initialSizeSetId ? (this.t.sizeSets.get(model.initialSizeSetId)?.name ?? null) : null,
      baseSizeLabel: label(model.baseSizeId),
      firstSizeLabel: label(active[0]?.sizeId ?? null),
      lastSizeLabel: label(active.at(-1)?.sizeId ?? null),
      activeSizeCount: active.length,
      sourceMasterName: model.sourceMasterModelId ? (this.t.masterModels.get(model.sourceMasterModelId)?.name ?? null) : null,
      sourceMasterVersion: model.sourceMasterModelId ? (this.t.masterModels.get(model.sourceMasterModelId)?.versionNumber ?? null) : null,
      sourceModelName: model.sourceModelId ? (this.t.models.get(model.sourceModelId)?.name ?? null) : null,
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
    // ON DELETE CASCADE
    for (const s of [...this.t.modelSizes.values()]) if (s.modelId === id) this.t.modelSizes.delete(s.id);
    deleteCellsWhere(this.t, (c) => c.modelId === id);
    for (const f of [...this.t.modelFiles.values()]) if (f.modelId === id) this.t.modelFiles.delete(f.id);
    for (const l of [...this.t.productFileModels.values()]) if (l.modelId === id) this.t.productFileModels.delete(l.id);
    this.t.modelFolders.delete(id);
    for (const p of [...this.t.parameters.values()]) {
      if (p.modelId !== id) continue;
      this.t.parameters.delete(p.id);
      deleteRulesOf(this.t, p.id);
    }
  }
  async countOpen() {
    return [...this.t.models.values()].filter((m) => m.archivedAt === null && isOpenStatus(m.status)).length;
  }
  async countDuplicatesOf(modelId: string) {
    return [...this.t.models.values()].filter((m) => m.sourceModelId === modelId).length;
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
    const usageCount =
      [...this.t.models.values()].filter((m) => m[field] === item.id).length +
      [...this.t.masterModels.values()].filter((m) => m[field] === item.id).length;
    return { ...item, usageCount };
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

class SizeRepo implements SizeRepository {
  constructor(private readonly t: Tables) {}
  private withUsage(size: Size): SizeWithUsage {
    const usageCount =
      [...this.t.sizeSetItems.values()].filter((i) => i.sizeId === size.id).length +
      [...this.t.modelSizes.values()].filter((m) => m.sizeId === size.id).length +
      [...this.t.models.values()].filter((m) => m.baseSizeId === size.id).length +
      [...this.t.sizeSets.values()].filter((s) => s.defaultBaseSizeId === size.id).length +
      [...this.t.rangeRules.values(), ...this.t.manualRules.values()].filter((r) => r.fromSizeId === size.id || r.toSizeId === size.id).length +
      [...this.t.versionValues.values()].filter((v) => v.sizeId === size.id).length +
      [...this.t.versions.values()].filter((v) => v.baseSizeId === size.id).length +
      [...this.t.masterModels.values()].filter((m) => m.baseSizeId === size.id).length +
      [...this.t.masterRangeRules.values(), ...this.t.masterManualRules.values()].filter((r) => r.fromSizeId === size.id || r.toSizeId === size.id).length;
    return { ...size, usageCount };
  }
  async list() {
    return [...this.t.sizes.values()].sort((a, b) => a.sortOrder - b.sortOrder).map((s) => this.withUsage(s));
  }
  async get(id: string) {
    const size = this.t.sizes.get(id);
    return size ? this.withUsage(size) : null;
  }
  async findByLabel(sizeType: SizeType, label: string) {
    return [...this.t.sizes.values()].find((s) => sameSize(s, { sizeType, label })) ?? null;
  }
  async insert(size: Size) {
    this.t.sizes.set(size.id, size);
  }
  async update(size: Size) {
    this.t.sizes.set(size.id, size);
  }
  async delete(id: string) {
    this.t.sizes.delete(id);
  }
}

class SizeSetRepo implements SizeSetRepository {
  constructor(private readonly t: Tables) {}
  private detail(set: SizeSet): SizeSetDetail {
    const items = [...this.t.sizeSetItems.values()]
      .filter((i) => i.sizeSetId === set.id)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((i) => {
        const size = this.t.sizes.get(i.sizeId);
        return { ...i, label: size?.label ?? '', sizeType: size?.sizeType ?? 'other', sizeIsActive: size?.isActive ?? false };
      });
    return {
      ...set,
      items,
      defaultBaseSizeLabel: set.defaultBaseSizeId ? (this.t.sizes.get(set.defaultBaseSizeId)?.label ?? null) : null,
      usageCount:
        [...this.t.models.values()].filter((m) => m.initialSizeSetId === set.id).length +
        [...this.t.masterModels.values()].filter((m) => m.sizeSetId === set.id).length,
    };
  }
  async list() {
    return [...this.t.sizeSets.values()].sort((a, b) => a.name.localeCompare(b.name)).map((s) => this.detail(s));
  }
  async get(id: string) {
    const set = this.t.sizeSets.get(id);
    return set ? this.detail(set) : null;
  }
  async findByName(name: string) {
    return [...this.t.sizeSets.values()].find((s) => sameName(s.name, name)) ?? null;
  }
  async insert(set: SizeSet) {
    this.t.sizeSets.set(set.id, set);
  }
  async update(set: SizeSet) {
    this.t.sizeSets.set(set.id, set);
  }
  async delete(id: string) {
    this.t.sizeSets.delete(id);
    for (const i of [...this.t.sizeSetItems.values()]) if (i.sizeSetId === id) this.t.sizeSetItems.delete(i.id);
  }
  async replaceItems(sizeSetId: string, items: readonly SizeSetItem[]) {
    for (const i of [...this.t.sizeSetItems.values()]) if (i.sizeSetId === sizeSetId) this.t.sizeSetItems.delete(i.id);
    for (const i of items) this.t.sizeSetItems.set(i.id, i);
  }
}

class ModelSizeRepo implements ModelSizeRepository {
  constructor(private readonly t: Tables) {}
  private view(modelSize: ModelSize): ModelSizeView {
    const size = this.t.sizes.get(modelSize.sizeId);
    return { ...modelSize, label: size?.label ?? '', sizeType: size?.sizeType ?? 'other', generalOrder: size?.sortOrder ?? 0 };
  }
  async listByModel(modelId: string) {
    return [...this.t.modelSizes.values()]
      .filter((s) => s.modelId === modelId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => this.view(s));
  }
  async get(id: string) {
    const modelSize = this.t.modelSizes.get(id);
    return modelSize ? this.view(modelSize) : null;
  }
  async insert(modelSize: ModelSize) {
    this.t.modelSizes.set(modelSize.id, modelSize);
  }
  async update(modelSize: ModelSize) {
    this.t.modelSizes.set(modelSize.id, modelSize);
  }
  async delete(id: string) {
    this.t.modelSizes.delete(id);
    deleteCellsWhere(this.t, (c) => c.modelSizeId === id);
  }
}

class DictionaryRepo implements ParameterDictionaryRepository {
  constructor(private readonly t: Tables) {}
  private withUsage(entry: DictionaryEntry): DictionaryEntryWithUsage {
    const usageCount =
      [...this.t.parameters.values()].filter((p) => p.dictionaryId === entry.id).length +
      [...this.t.masterParameters.values()].filter((p) => p.dictionaryId === entry.id).length;
    return { ...entry, usageCount };
  }
  async list() {
    return [...this.t.parameterDictionary.values()].sort((a, b) => a.name.localeCompare(b.name)).map((e) => this.withUsage(e));
  }
  async get(id: string) {
    const entry = this.t.parameterDictionary.get(id);
    return entry ? this.withUsage(entry) : null;
  }
  async findByName(name: string) {
    return [...this.t.parameterDictionary.values()].find((e) => sameName(e.name, name)) ?? null;
  }
  async insert(entry: DictionaryEntry) {
    this.t.parameterDictionary.set(entry.id, entry);
  }
  async update(entry: DictionaryEntry) {
    this.t.parameterDictionary.set(entry.id, entry);
  }
  async delete(id: string) {
    this.t.parameterDictionary.delete(id);
  }
}

class ParameterRepo implements ParameterRepository {
  constructor(private readonly t: Tables) {}
  async listByModel(modelId: string) {
    return [...this.t.parameters.values()]
      .filter((p) => p.modelId === modelId && p.removedAt === null)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }
  async get(id: string) {
    return this.t.parameters.get(id) ?? null;
  }
  async insert(parameter: ModelParameter) {
    this.t.parameters.set(parameter.id, parameter);
  }
  async update(parameter: ModelParameter) {
    this.t.parameters.set(parameter.id, parameter);
  }
  async delete(id: string) {
    this.t.parameters.delete(id);
    deleteRulesOf(this.t, id);
    deleteCellsWhere(this.t, (c) => c.modelParameterId === id);
  }
}

class GradingRuleRepo implements GradingRuleRepository {
  constructor(private readonly t: Tables) {}
  async listByModel(modelId: string) {
    const result: Record<string, ParameterRules> = {};
    const bySort = <T extends { sortOrder: number }>(rows: T[]) => rows.sort((a, b) => a.sortOrder - b.sortOrder);
    for (const p of this.t.parameters.values()) {
      if (p.modelId !== modelId) continue;
      result[p.id] = {
        ranges: bySort([...this.t.rangeRules.values()].filter((r) => r.modelParameterId === p.id)),
        manual: bySort([...this.t.manualRules.values()].filter((r) => r.modelParameterId === p.id)),
      };
    }
    return result;
  }
  async replaceForParameter(parameterId: string, rules: ParameterRules) {
    deleteRulesOf(this.t, parameterId);
    for (const r of rules.ranges) this.t.rangeRules.set(r.id, r);
    for (const r of rules.manual) this.t.manualRules.set(r.id, r);
  }
}

class WorkingTableRepo implements WorkingTableRepository {
  constructor(private readonly t: Tables) {}
  async listByModel(modelId: string) {
    return [...this.t.workingTable.values()].filter((c) => c.modelId === modelId);
  }
  async get(id: string) {
    return this.t.workingTable.get(id) ?? null;
  }
  async insert(cell: WorkingTableCell) {
    this.t.workingTable.set(cell.id, cell);
  }
  async update(cell: WorkingTableCell) {
    this.t.workingTable.set(cell.id, cell);
  }
  async clearCorrections(modelId: string, now: IsoDateTime) {
    let cleared = 0;
    for (const c of [...this.t.workingTable.values()]) {
      if (c.modelId !== modelId || (c.correctionType === null && c.correctionNote === null)) continue;
      this.t.workingTable.set(c.id, { ...c, correctionType: null, correctionNote: null, updatedAt: now });
      cleared += 1;
    }
    return cleared;
  }
}

class VersionRepo implements VersionRepository {
  constructor(private readonly t: Tables) {}
  private summary(version: MeasurementVersion): VersionSummary {
    const values = [...this.t.versionValues.values()].filter((v) => v.versionId === version.id);
    return { ...version, valueCount: values.length, correctionCount: values.filter((v) => v.correctionType !== null).length };
  }
  async listByModel(modelId: string) {
    return [...this.t.versions.values()]
      .filter((v) => v.modelId === modelId)
      .sort((a, b) => b.versionNumber - a.versionNumber)
      .map((v) => this.summary(v));
  }
  async get(id: string) {
    const version = this.t.versions.get(id);
    return version ? this.summary(version) : null;
  }
  async highestNumber(modelId: string) {
    const numbers = [...this.t.versions.values()].filter((v) => v.modelId === modelId).map((v) => v.versionNumber);
    return numbers.length > 0 ? Math.max(...numbers) : null;
  }
  async insert(version: MeasurementVersion) {
    // UNIQUE (model_id, version_number)
    if ([...this.t.versions.values()].some((v) => v.modelId === version.modelId && v.versionNumber === version.versionNumber)) {
      throw new Error('UNIQUE constraint failed: measurement_versions.model_id, measurement_versions.version_number');
    }
    this.t.versions.set(version.id, version);
  }
  async insertValues(values: readonly VersionValue[]) {
    for (const v of values) this.t.versionValues.set(v.id, v);
  }
  async update(version: MeasurementVersion) {
    const current = this.t.versions.get(version.id);
    if (!current) return;
    // Only status, notes and updated_at change (trigger in SQLite).
    this.t.versions.set(version.id, { ...current, status: version.status, notes: version.notes, updatedAt: version.updatedAt });
  }
  async listValues(versionId: string) {
    return [...this.t.versionValues.values()]
      .filter((v) => v.versionId === versionId)
      .sort((a, b) => a.parameterSortOrder - b.parameterSortOrder || a.sizeSortOrder - b.sizeSortOrder);
  }
  async isParameterUsed(parameterId: string) {
    return [...this.t.versionValues.values()].some((v) => v.sourceModelParameterId === parameterId);
  }
  async isSizeUsedByModel(modelId: string, sizeId: string) {
    return [...this.t.versionValues.values()].some((v) => v.sizeId === sizeId && this.t.versions.get(v.versionId)?.modelId === modelId);
  }
}

class MasterModelRepo implements MasterModelRepository {
  constructor(private readonly t: Tables) {}
  private summary(master: MasterModel): MasterModelSummary {
    return {
      ...master,
      modelTypeName: this.t.modelTypes.get(master.modelTypeId)?.name ?? '',
      categoryName: master.categoryId ? (this.t.modelCategories.get(master.categoryId)?.name ?? null) : null,
      sizeSetName: this.t.sizeSets.get(master.sizeSetId)?.name ?? '',
      baseSizeLabel: this.t.sizes.get(master.baseSizeId)?.label ?? '',
      createdFromModelName: master.createdFromModelId ? (this.t.models.get(master.createdFromModelId)?.name ?? null) : null,
      parameterCount: [...this.t.masterParameters.values()].filter((p) => p.masterModelId === master.id).length,
      usageCount: [...this.t.models.values()].filter((m) => m.sourceMasterModelId === master.id).length,
    };
  }
  async list(filter: MasterModelListFilter) {
    return [...this.t.masterModels.values()]
      .filter((m) => (filter.status ? m.status === filter.status : true))
      .filter((m) => (filter.modelTypeId ? m.modelTypeId === filter.modelTypeId : true))
      .filter((m) => (filter.categoryId ? m.categoryId === filter.categoryId : true))
      .sort((a, b) => a.name.localeCompare(b.name) || a.familyId.localeCompare(b.familyId) || a.versionNumber - b.versionNumber)
      .map((m) => this.summary(m));
  }
  async get(id: string) {
    const master = this.t.masterModels.get(id);
    return master ? this.summary(master) : null;
  }
  async highestVersion(familyId: string) {
    const numbers = [...this.t.masterModels.values()].filter((m) => m.familyId === familyId).map((m) => m.versionNumber);
    return numbers.length > 0 ? Math.max(...numbers) : null;
  }
  async latestInFamily(familyId: string) {
    return [...this.t.masterModels.values()].filter((m) => m.familyId === familyId).sort((a, b) => b.versionNumber - a.versionNumber)[0] ?? null;
  }
  async insert(master: MasterModel) {
    // UNIQUE (family_id, version_number)
    if ([...this.t.masterModels.values()].some((m) => m.familyId === master.familyId && m.versionNumber === master.versionNumber)) {
      throw new Error('UNIQUE constraint failed: master_models.family_id, master_models.version_number');
    }
    this.t.masterModels.set(master.id, master);
  }
  async update(master: MasterModel) {
    const current = this.t.masterModels.get(master.id);
    if (!current) return;
    // Only name, status and notes change (trigger in SQLite).
    this.t.masterModels.set(master.id, { ...current, name: master.name, status: master.status, notes: master.notes, updatedAt: master.updatedAt });
  }
  async listParameters(masterModelId: string) {
    return [...this.t.masterParameters.values()].filter((p) => p.masterModelId === masterModelId).sort((a, b) => a.sortOrder - b.sortOrder);
  }
  async insertParameter(parameter: MasterParameter) {
    this.t.masterParameters.set(parameter.id, parameter);
  }
  async listRules(masterModelId: string) {
    const result: Record<string, MasterParameterRules> = {};
    const bySort = (rows: MasterGradingRule[]) => rows.sort((a, b) => a.sortOrder - b.sortOrder);
    for (const p of this.t.masterParameters.values()) {
      if (p.masterModelId !== masterModelId) continue;
      result[p.id] = {
        ranges: bySort([...this.t.masterRangeRules.values()].filter((r) => r.masterParameterId === p.id)),
        manual: bySort([...this.t.masterManualRules.values()].filter((r) => r.masterParameterId === p.id)),
      };
    }
    return result;
  }
  async insertRule(kind: 'range' | 'manual', rule: MasterGradingRule) {
    (kind === 'range' ? this.t.masterRangeRules : this.t.masterManualRules).set(rule.id, rule);
  }
  async countCreatedFromModel(modelId: string) {
    return [...this.t.masterModels.values()].filter((m) => m.createdFromModelId === modelId).length;
  }
}

class FileReferenceRepo implements FileReferenceRepository {
  constructor(private readonly t: Tables) {}
  private view(file: ModelFile): ModelFileView {
    const reference = this.t.fileReferences.get(file.fileReferenceId);
    if (!reference) throw new Error('FOREIGN KEY constraint failed');
    return { ...file, reference };
  }
  async getReference(id: string) {
    return this.t.fileReferences.get(id) ?? null;
  }
  async findByKey(storageKey: string) {
    return [...this.t.fileReferences.values()].find((r) => r.storageKey === storageKey) ?? null;
  }
  async insertReference(reference: FileReference) {
    // UNIQUE (storage_provider, storage_key)
    if ([...this.t.fileReferences.values()].some((r) => r.storageKey === reference.storageKey)) {
      throw new Error('UNIQUE constraint failed: file_references.storage_provider, file_references.storage_key');
    }
    this.t.fileReferences.set(reference.id, reference);
  }
  async updateReference(reference: FileReference) {
    this.t.fileReferences.set(reference.id, reference);
  }
  async deleteReference(id: string) {
    this.t.fileReferences.delete(id);
  }
  async countUsage(id: string) {
    return (
      [...this.t.modelFiles.values()].filter((f) => f.fileReferenceId === id).length +
      [...this.t.modelFolders.values()].filter((r) => r === id).length +
      [...this.t.payments.values()].filter((p) => p.accountingDocFileId === id).length +
      [...this.t.productFiles.values()].filter((p) => p.folderFileReferenceId === id).length +
      [...this.t.productFileFiles.values()].filter((f) => f.fileReferenceId === id).length
    );
  }
  async listModelFiles(modelId: string) {
    return [...this.t.modelFiles.values()]
      .filter((f) => f.modelId === modelId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((f) => this.view(f));
  }
  async getModelFile(id: string) {
    const file = this.t.modelFiles.get(id);
    return file ? this.view(file) : null;
  }
  async insertModelFile(file: ModelFile) {
    const others = [...this.t.modelFiles.values()].filter((f) => f.modelId === file.modelId);
    if (others.some((f) => f.fileReferenceId === file.fileReferenceId)) throw new Error('UNIQUE constraint failed: model_files.model_id, model_files.file_reference_id');
    if ((file.role === 'cover' || file.role === 'illustrator_main') && others.some((f) => f.role === file.role)) throw new Error('UNIQUE constraint failed: model_files.model_id');
    this.t.modelFiles.set(file.id, file);
  }
  async updateModelFile(file: ModelFile) {
    const others = [...this.t.modelFiles.values()].filter((f) => f.modelId === file.modelId && f.id !== file.id);
    if ((file.role === 'cover' || file.role === 'illustrator_main') && others.some((f) => f.role === file.role)) throw new Error('UNIQUE constraint failed: model_files.model_id');
    this.t.modelFiles.set(file.id, file);
  }
  async deleteModelFile(id: string) {
    this.t.modelFiles.delete(id);
  }
  async getModelFolder(modelId: string) {
    const id = this.t.modelFolders.get(modelId);
    return id ? (this.t.fileReferences.get(id) ?? null) : null;
  }
  async setModelFolder(modelId: string, referenceId: string | null) {
    if (referenceId === null) this.t.modelFolders.delete(modelId);
    else this.t.modelFolders.set(modelId, referenceId);
  }
}

class PaymentRepo implements PaymentRepository {
  constructor(private readonly t: Tables) {}
  private summary(payment: Payment): PaymentSummary {
    const model = payment.modelId ? this.t.models.get(payment.modelId) : undefined;
    const doc = payment.accountingDocFileId ? this.t.fileReferences.get(payment.accountingDocFileId) : undefined;
    return {
      ...payment,
      clientName: this.t.clients.get(payment.clientId)?.name ?? '',
      seasonName: payment.seasonId ? (this.t.seasons.get(payment.seasonId)?.name ?? null) : null,
      modelName: model?.name ?? null,
      modelNumber: model?.modelNumber ?? null,
      accountingDocFile: doc ? { storageKey: doc.storageKey, displayName: doc.displayName } : null,
    };
  }
  async list(filter: PaymentListFilter) {
    const key = (p: Payment) => p.chargeDate ?? p.createdAt.slice(0, 10);
    return [...this.t.payments.values()]
      .filter((p) => (filter.clientId ? p.clientId === filter.clientId : true))
      .filter((p) => (filter.seasonId ? p.seasonId === filter.seasonId : true))
      .filter((p) => (filter.modelId ? p.modelId === filter.modelId : true))
      .map((p, index) => ({ p, index }))
      .sort((a, b) => key(b.p).localeCompare(key(a.p)) || b.p.createdAt.localeCompare(a.p.createdAt) || b.index - a.index)
      .map(({ p }) => this.summary(p));
  }
  async get(id: string) {
    const payment = this.t.payments.get(id);
    return payment ? this.summary(payment) : null;
  }
  async insert(payment: Payment) {
    this.t.payments.set(payment.id, payment);
  }
  async update(payment: Payment) {
    this.t.payments.set(payment.id, payment);
  }
  async delete(id: string) {
    this.t.payments.delete(id);
  }
}

class TimeEntryRepo implements TimeEntryRepository {
  constructor(private readonly t: Tables) {}
  /** ux_time_entries_active (D-21). */
  private checkActive(entry: TimeEntry) {
    if (entry.endedAt === null && [...this.t.timeEntries.values()].some((e) => e.endedAt === null && e.id !== entry.id)) {
      throw new Error('UNIQUE constraint failed: index ux_time_entries_active');
    }
  }
  async listByModel(modelId: string) {
    return [...this.t.timeEntries.values()]
      .map((e, index) => ({ e, index }))
      .filter(({ e }) => e.modelId === modelId)
      .sort((a, b) => b.e.startedAt.localeCompare(a.e.startedAt) || b.index - a.index)
      .map(({ e }) => e);
  }
  async get(id: string) {
    return this.t.timeEntries.get(id) ?? null;
  }
  async getActive() {
    const entry = [...this.t.timeEntries.values()].find((e) => e.endedAt === null);
    if (!entry) return null;
    const model = this.t.models.get(entry.modelId);
    return { ...entry, modelName: model?.name ?? '', clientName: model ? (this.t.clients.get(model.clientId)?.name ?? '') : '' };
  }
  async totalsByModel(range: WorkTimeRange) {
    const totals = new Map<string, ModelWorkTotal>();
    for (const e of this.t.timeEntries.values()) {
      if (e.endedAt === null || e.durationMinutes === null) continue;
      if ((range.from !== null && e.startedAt < range.from) || (range.to !== null && e.startedAt >= range.to)) continue;
      const clientId = this.t.models.get(e.modelId)?.clientId ?? '';
      const current = totals.get(e.modelId);
      totals.set(e.modelId, { modelId: e.modelId, clientId, minutes: (current?.minutes ?? 0) + e.durationMinutes });
    }
    return [...totals.values()];
  }
  async insert(entry: TimeEntry) {
    this.checkActive(entry);
    this.t.timeEntries.set(entry.id, entry);
  }
  async update(entry: TimeEntry) {
    this.checkActive(entry);
    this.t.timeEntries.set(entry.id, entry);
  }
  async delete(id: string) {
    this.t.timeEntries.delete(id);
  }
}

class ProductFileRepo implements ProductFileRepository {
  constructor(private readonly t: Tables) {}
  private summary(p: ProductFile): ProductFileSummary {
    return {
      ...p,
      clientName: this.t.clients.get(p.clientId)?.name ?? '',
      seasonName: this.t.seasons.get(p.seasonId)?.name ?? '',
      modelCount: [...this.t.productFileModels.values()].filter((l) => l.productFileId === p.id).length,
      folder: p.folderFileReferenceId ? (this.t.fileReferences.get(p.folderFileReferenceId) ?? null) : null,
    };
  }
  async list(filter: ProductFileListFilter) {
    return [...this.t.productFiles.values()]
      .filter((p) => (filter.clientId ? p.clientId === filter.clientId : true))
      .filter((p) => (filter.seasonId ? p.seasonId === filter.seasonId : true))
      .filter((p) => (filter.status ? p.status === filter.status : true))
      .filter((p) => (filter.includeArchived ? true : p.status !== 'archived'))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => this.summary(p));
  }
  async get(id: string) {
    const p = this.t.productFiles.get(id);
    return p ? this.summary(p) : null;
  }
  async findByName(seasonId: string, name: string) {
    return [...this.t.productFiles.values()].find((p) => p.seasonId === seasonId && sameName(p.name, name)) ?? null;
  }
  async insert(p: ProductFile) {
    this.t.productFiles.set(p.id, p);
  }
  async update(p: ProductFile) {
    this.t.productFiles.set(p.id, p);
  }
  async delete(id: string) {
    this.t.productFiles.delete(id);
    for (const l of [...this.t.productFileModels.values()]) if (l.productFileId === id) this.t.productFileModels.delete(l.id);
    for (const f of [...this.t.productFileFiles.values()]) if (f.productFileId === id) this.t.productFileFiles.delete(f.id);
  }
  async listModels(productFileId: string) {
    return [...this.t.productFileModels.values()]
      .filter((l) => l.productFileId === productFileId)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((l) => {
        const model = this.t.models.get(l.modelId);
        return { ...l, modelName: model?.name ?? '', modelNumber: model?.modelNumber ?? null, modelStatus: model?.status ?? 'draft' };
      });
  }
  async findByModel(modelId: string) {
    const link = [...this.t.productFileModels.values()].find((l) => l.modelId === modelId);
    return link ? this.get(link.productFileId) : null;
  }
  async insertModel(link: ProductFileModel) {
    // UNIQUE (model_id) – D-06
    if ([...this.t.productFileModels.values()].some((l) => l.modelId === link.modelId)) throw new Error('UNIQUE constraint failed: product_file_models.model_id');
    this.t.productFileModels.set(link.id, link);
  }
  async updateModel(link: ProductFileModel) {
    this.t.productFileModels.set(link.id, link);
  }
  async deleteModel(linkId: string) {
    this.t.productFileModels.delete(linkId);
  }
  async listFiles(productFileId: string) {
    return [...this.t.productFileFiles.values()]
      .filter((f) => f.productFileId === productFileId)
      .map((f) => {
        const reference = this.t.fileReferences.get(f.fileReferenceId);
        if (!reference) throw new Error('FOREIGN KEY constraint failed');
        return { ...f, reference };
      });
  }
  async getFile(id: string) {
    const f = this.t.productFileFiles.get(id);
    const reference = f ? this.t.fileReferences.get(f.fileReferenceId) : undefined;
    return f && reference ? { ...f, reference } : null;
  }
  async insertFile(file: ProductFileFile) {
    if ([...this.t.productFileFiles.values()].some((f) => f.productFileId === file.productFileId && f.fileReferenceId === file.fileReferenceId)) {
      throw new Error('UNIQUE constraint failed: product_file_files.product_file_id, product_file_files.file_reference_id');
    }
    this.t.productFileFiles.set(file.id, file);
  }
  async deleteFile(id: string) {
    this.t.productFileFiles.delete(id);
  }
}

class BackupHistoryRepo implements BackupHistoryRepository {
  constructor(private readonly t: Tables) {}
  private newestFirst() {
    return [...this.t.backupHistory].map((r, i) => ({ r, i })).sort((a, b) => b.r.startedAt.localeCompare(a.r.startedAt) || b.i - a.i).map(({ r }) => r);
  }
  async insert(record: BackupRecord) {
    this.t.backupHistory.push(record);
  }
  async list(limit: number) {
    return this.newestFirst().slice(0, limit);
  }
  async lastSuccessfulBackup() {
    return this.newestFirst().find((r) => r.operation === 'backup' && r.status === 'success' && (r.kind === 'manual' || r.kind === 'automatic')) ?? null;
  }
}

export const createInMemoryRepositories = (t: Tables): Repositories => ({
  applicationSettings: new SettingsRepo(t),
  clients: new ClientRepo(t),
  seasons: new SeasonRepo(t),
  models: new ModelRepo(t),
  modelTypes: new LookupRepo(t, 'modelTypes'),
  modelCategories: new LookupRepo(t, 'modelCategories'),
  sizes: new SizeRepo(t),
  sizeSets: new SizeSetRepo(t),
  modelSizes: new ModelSizeRepo(t),
  parameterDictionary: new DictionaryRepo(t),
  parameters: new ParameterRepo(t),
  gradingRules: new GradingRuleRepo(t),
  workingTable: new WorkingTableRepo(t),
  versions: new VersionRepo(t),
  masterModels: new MasterModelRepo(t),
  files: new FileReferenceRepo(t),
  payments: new PaymentRepo(t),
  timeEntries: new TimeEntryRepo(t),
  productFiles: new ProductFileRepo(t),
  backupHistory: new BackupHistoryRepo(t),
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

  /** The date part of the fake time. */
  today(): IsoDate {
    return this.current.slice(0, 10) as IsoDate;
  }

  /** 2026-11-16T08:15:30.000Z → 2026-11-16_081530 (the fake treats UTC as local). */
  localStamp(): string {
    return `${this.current.slice(0, 10)}_${this.current.slice(11, 19).replace(/:/g, '')}`;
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
