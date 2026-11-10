import type { GradingMethod } from '../../../../domain/grading/rules';
import type {
  MasterGradingRule,
  MasterModel,
  MasterParameter,
  MasterParameterRules,
  MasterStatus,
} from '../../../../domain/masterModels/MasterModel';
import type { MasterModelListFilter, MasterModelRepository, MasterModelSummary } from '../../../../ports/repositories/MasterModelRepository';
import type { SqlExecutor, SqlRow, SqlValue } from '../SqlExecutor';
import { asNumber, asNumberOrNull, asText, asTextOrNull, asTime, asUuid } from './rows';

// Master models, parameters and rules (docs/03-data-model.md §12–13, §16). D-17: only name, status and notes change.

const SUMMARY_SELECT = `
  SELECT mm.*, t.name AS model_type_name, g.name AS category_name, ss.name AS size_set_name, b.label AS base_size_label,
         src.name AS created_from_model_name,
         (SELECT COUNT(*) FROM master_model_parameters p WHERE p.master_model_id = mm.id) AS parameter_count,
         (SELECT COUNT(*) FROM models m WHERE m.source_master_model_id = mm.id) AS usage_count
  FROM master_models mm
  JOIN model_types t ON t.id = mm.model_type_id
  LEFT JOIN model_categories g ON g.id = mm.category_id
  JOIN size_sets ss ON ss.id = mm.size_set_id
  JOIN sizes b ON b.id = mm.base_size_id
  LEFT JOIN models src ON src.id = mm.created_from_model_id`;

const toMaster = (row: SqlRow): MasterModel => ({
  id: asUuid(row['id']),
  familyId: asUuid(row['family_id']),
  previousVersionId: row['previous_version_id'] === null ? null : asUuid(row['previous_version_id']),
  name: asText(row['name']),
  modelTypeId: asUuid(row['model_type_id']),
  categoryId: row['category_id'] === null ? null : asUuid(row['category_id']),
  versionNumber: asNumber(row['version_number']),
  status: row['status'] as MasterStatus,
  sizeSetId: asUuid(row['size_set_id']),
  baseSizeId: asUuid(row['base_size_id']),
  createdFromModelId: row['created_from_model_id'] === null ? null : asUuid(row['created_from_model_id']),
  notes: asTextOrNull(row['notes']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const toSummary = (row: SqlRow): MasterModelSummary => ({
  ...toMaster(row),
  modelTypeName: asText(row['model_type_name']),
  categoryName: asTextOrNull(row['category_name']),
  sizeSetName: asText(row['size_set_name']),
  baseSizeLabel: asText(row['base_size_label']),
  createdFromModelName: asTextOrNull(row['created_from_model_name']),
  parameterCount: asNumber(row['parameter_count']),
  usageCount: asNumber(row['usage_count']),
});

const toParameter = (row: SqlRow): MasterParameter => ({
  id: asUuid(row['id']),
  masterModelId: asUuid(row['master_model_id']),
  letter: asText(row['letter']),
  name: asText(row['name']),
  dictionaryId: row['dictionary_id'] === null ? null : asUuid(row['dictionary_id']),
  sortOrder: asNumber(row['sort_order']),
  baseValue: asNumberOrNull(row['base_value']),
  gradingMethod: row['grading_method'] === null ? null : (row['grading_method'] as GradingMethod),
  fixedIncrement: asNumberOrNull(row['fixed_increment']),
  notes: asTextOrNull(row['notes']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const toRule = (row: SqlRow): MasterGradingRule => ({
  id: asUuid(row['id']),
  masterParameterId: asUuid(row['master_model_parameter_id']),
  fromSizeId: asText(row['from_size_id']),
  toSizeId: asText(row['to_size_id']),
  increment: asNumber(row['increment']),
  sortOrder: asNumber(row['sort_order'] ?? 0),
  notes: asTextOrNull(row['notes']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

// Table names come from this fixed map only – never from input.
const RULE_TABLES = { range: 'master_range_grading_rules', manual: 'master_manual_grading_rules' } as const;

export class SqliteMasterModelRepository implements MasterModelRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(filter: MasterModelListFilter): Promise<MasterModelSummary[]> {
    const where: string[] = [];
    const values: SqlValue[] = [];
    if (filter.status) {
      where.push('mm.status = ?');
      values.push(filter.status);
    }
    if (filter.modelTypeId) {
      where.push('mm.model_type_id = ?');
      values.push(filter.modelTypeId);
    }
    if (filter.categoryId) {
      where.push('mm.category_id = ?');
      values.push(filter.categoryId);
    }
    const sql = `${SUMMARY_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY mm.name COLLATE NOCASE, mm.family_id, mm.version_number`;
    return (await this.db.select(sql, values)).map(toSummary);
  }

  async get(id: string): Promise<MasterModelSummary | null> {
    const [row] = await this.db.select(`${SUMMARY_SELECT} WHERE mm.id = ?`, [id]);
    return row ? toSummary(row) : null;
  }

  async highestVersion(familyId: string): Promise<number | null> {
    const [row] = await this.db.select('SELECT MAX(version_number) AS n FROM master_models WHERE family_id = ?', [familyId]);
    return row?.['n'] === null || row?.['n'] === undefined ? null : asNumber(row['n']);
  }

  async latestInFamily(familyId: string): Promise<MasterModel | null> {
    const [row] = await this.db.select('SELECT * FROM master_models WHERE family_id = ? ORDER BY version_number DESC LIMIT 1', [familyId]);
    return row ? toMaster(row) : null;
  }

  async insert(m: MasterModel): Promise<void> {
    await this.db.execute(
      `INSERT INTO master_models (id, family_id, previous_version_id, name, model_type_id, category_id, version_number, status,
                                  size_set_id, base_size_id, created_from_model_id, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        m.id,
        m.familyId,
        m.previousVersionId,
        m.name,
        m.modelTypeId,
        m.categoryId,
        m.versionNumber,
        m.status,
        m.sizeSetId,
        m.baseSizeId,
        m.createdFromModelId,
        m.notes,
        m.createdAt,
        m.updatedAt,
      ],
    );
  }

  async update(m: MasterModel): Promise<void> {
    await this.db.execute('UPDATE master_models SET name = ?, status = ?, notes = ?, updated_at = ? WHERE id = ?', [
      m.name,
      m.status,
      m.notes,
      m.updatedAt,
      m.id,
    ]);
  }

  async listParameters(masterModelId: string): Promise<MasterParameter[]> {
    return (await this.db.select('SELECT * FROM master_model_parameters WHERE master_model_id = ? ORDER BY sort_order', [masterModelId])).map(
      toParameter,
    );
  }

  async insertParameter(p: MasterParameter): Promise<void> {
    await this.db.execute(
      `INSERT INTO master_model_parameters (id, master_model_id, letter, name, dictionary_id, sort_order, base_value, grading_method,
                                            fixed_increment, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.id, p.masterModelId, p.letter, p.name, p.dictionaryId, p.sortOrder, p.baseValue, p.gradingMethod, p.fixedIncrement, p.notes, p.createdAt, p.updatedAt],
    );
  }

  async listRules(masterModelId: string): Promise<Record<string, MasterParameterRules>> {
    const rows = async (table: string) =>
      (
        await this.db.select(
          `SELECT r.* FROM ${table} r JOIN master_model_parameters p ON p.id = r.master_model_parameter_id
           WHERE p.master_model_id = ? ORDER BY r.master_model_parameter_id, r.sort_order`,
          [masterModelId],
        )
      ).map(toRule);
    const result: Record<string, { ranges: MasterGradingRule[]; manual: MasterGradingRule[] }> = {};
    const of = (id: string) => (result[id] ??= { ranges: [], manual: [] });
    for (const r of await rows(RULE_TABLES.range)) of(r.masterParameterId).ranges.push(r);
    for (const r of await rows(RULE_TABLES.manual)) of(r.masterParameterId).manual.push(r);
    return result;
  }

  async insertRule(kind: 'range' | 'manual', r: MasterGradingRule): Promise<void> {
    await this.db.execute(
      `INSERT INTO ${RULE_TABLES[kind]} (id, master_model_parameter_id, from_size_id, to_size_id, increment, sort_order, notes,
                                          created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.id, r.masterParameterId, r.fromSizeId, r.toSizeId, r.increment, r.sortOrder, r.notes, r.createdAt, r.updatedAt],
    );
  }

  async countCreatedFromModel(modelId: string): Promise<number> {
    const [row] = await this.db.select('SELECT COUNT(*) AS n FROM master_models WHERE created_from_model_id = ?', [modelId]);
    return Number(row?.['n'] ?? 0);
  }
}
