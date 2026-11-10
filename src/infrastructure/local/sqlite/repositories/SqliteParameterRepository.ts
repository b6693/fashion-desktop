import type { GradingMethod } from '../../../../domain/grading/rules';
import type { ModelParameter, ParameterSource } from '../../../../domain/parameters/ModelParameter';
import { MEASUREMENT_UNIT, type DictionaryEntry } from '../../../../domain/parameters/ParameterDictionary';
import type {
  GradingRuleRepository,
  ManualGradingRule,
  ParameterRules,
  RangeGradingRule,
} from '../../../../ports/repositories/GradingRuleRepository';
import type { DictionaryEntryWithUsage, ParameterDictionaryRepository, ParameterRepository } from '../../../../ports/repositories/ParameterRepository';
import type { SqlExecutor, SqlRow } from '../SqlExecutor';
import { asNumber, asNumberOrNull, asText, asTextOrNull, asTime, asTimeOrNull, asUuid } from './rows';

// Parameter library, model parameters and grading rules (docs/03-data-model.md §10–11, §14–15).

const toEntry = (row: SqlRow): DictionaryEntry => ({
  id: asUuid(row['id']),
  name: asText(row['name']),
  description: asTextOrNull(row['description']),
  unit: MEASUREMENT_UNIT,
  category: asTextOrNull(row['category']),
  isActive: row['is_active'] === 1,
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

const DICTIONARY_SELECT = `
  SELECT d.*, (SELECT COUNT(*) FROM model_parameters p WHERE p.dictionary_id = d.id)
    + (SELECT COUNT(*) FROM master_model_parameters mp WHERE mp.dictionary_id = d.id) AS usage_count
  FROM parameter_dictionary d`;

const withUsage = (row: SqlRow): DictionaryEntryWithUsage => ({ ...toEntry(row), usageCount: asNumber(row['usage_count']) });

export class SqliteParameterDictionaryRepository implements ParameterDictionaryRepository {
  constructor(private readonly db: SqlExecutor) {}

  async list(): Promise<DictionaryEntryWithUsage[]> {
    return (await this.db.select(`${DICTIONARY_SELECT} ORDER BY d.name COLLATE NOCASE`)).map(withUsage);
  }

  async get(id: string): Promise<DictionaryEntryWithUsage | null> {
    const [row] = await this.db.select(`${DICTIONARY_SELECT} WHERE d.id = ?`, [id]);
    return row ? withUsage(row) : null;
  }

  async findByName(name: string): Promise<DictionaryEntry | null> {
    const [row] = await this.db.select('SELECT * FROM parameter_dictionary WHERE name = ? COLLATE NOCASE', [name.trim()]);
    return row ? toEntry(row) : null;
  }

  async insert(e: DictionaryEntry): Promise<void> {
    await this.db.execute(
      `INSERT INTO parameter_dictionary (id, name, description, unit, category, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [e.id, e.name, e.description, e.unit, e.category, e.isActive ? 1 : 0, e.createdAt, e.updatedAt],
    );
  }

  async update(e: DictionaryEntry): Promise<void> {
    await this.db.execute('UPDATE parameter_dictionary SET name = ?, description = ?, category = ?, is_active = ?, updated_at = ? WHERE id = ?', [
      e.name,
      e.description,
      e.category,
      e.isActive ? 1 : 0,
      e.updatedAt,
      e.id,
    ]);
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM parameter_dictionary WHERE id = ?', [id]);
  }
}

const toParameter = (row: SqlRow): ModelParameter => ({
  id: asUuid(row['id']),
  modelId: asUuid(row['model_id']),
  letter: asText(row['letter']),
  name: asText(row['name']),
  dictionaryId: row['dictionary_id'] === null ? null : asUuid(row['dictionary_id']),
  sortOrder: asNumber(row['sort_order']),
  source: row['source'] as ParameterSource,
  sourceMasterParameterId: row['source_master_parameter_id'] === null ? null : asUuid(row['source_master_parameter_id']),
  sourceModelParameterId: row['source_model_parameter_id'] === null ? null : asUuid(row['source_model_parameter_id']),
  baseValue: asNumberOrNull(row['base_value']),
  gradingMethod: row['grading_method'] === null ? null : (row['grading_method'] as GradingMethod),
  fixedIncrement: asNumberOrNull(row['fixed_increment']),
  notes: asTextOrNull(row['notes']),
  removedAt: asTimeOrNull(row['removed_at']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

export class SqliteParameterRepository implements ParameterRepository {
  constructor(private readonly db: SqlExecutor) {}

  async listByModel(modelId: string): Promise<ModelParameter[]> {
    return (
      await this.db.select('SELECT * FROM model_parameters WHERE model_id = ? AND removed_at IS NULL ORDER BY sort_order', [modelId])
    ).map(toParameter);
  }

  async get(id: string): Promise<ModelParameter | null> {
    const [row] = await this.db.select('SELECT * FROM model_parameters WHERE id = ?', [id]);
    return row ? toParameter(row) : null;
  }

  async insert(p: ModelParameter): Promise<void> {
    await this.db.execute(
      `INSERT INTO model_parameters (id, model_id, letter, name, dictionary_id, sort_order, source, base_value, grading_method,
                                     fixed_increment, notes, removed_at, created_at, updated_at, source_master_parameter_id,
                                     source_model_parameter_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.id,
        p.modelId,
        p.letter,
        p.name,
        p.dictionaryId,
        p.sortOrder,
        p.source,
        p.baseValue,
        p.gradingMethod,
        p.fixedIncrement,
        p.notes,
        p.removedAt,
        p.createdAt,
        p.updatedAt,
        p.sourceMasterParameterId,
        p.sourceModelParameterId,
      ],
    );
  }

  // model_id, source and source_* never change (docs/03-data-model.md §11).
  async update(p: ModelParameter): Promise<void> {
    await this.db.execute(
      `UPDATE model_parameters SET letter = ?, name = ?, dictionary_id = ?, sort_order = ?, base_value = ?, grading_method = ?,
                                   fixed_increment = ?, notes = ?, removed_at = ?, updated_at = ?
       WHERE id = ?`,
      [p.letter, p.name, p.dictionaryId, p.sortOrder, p.baseValue, p.gradingMethod, p.fixedIncrement, p.notes, p.removedAt, p.updatedAt, p.id],
    );
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM model_parameters WHERE id = ?', [id]);
  }
}

const toRule = (row: SqlRow): RangeGradingRule => ({
  id: asUuid(row['id']),
  modelParameterId: asUuid(row['model_parameter_id']),
  fromSizeId: asText(row['from_size_id']),
  toSizeId: asText(row['to_size_id']),
  increment: asNumber(row['increment']),
  sortOrder: asNumber(row['sort_order'] ?? 0),
  notes: asTextOrNull(row['notes']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

// Table names come from this fixed list only – never from input.
const RULE_TABLES = ['range_grading_rules', 'manual_grading_rules'] as const;

export class SqliteGradingRuleRepository implements GradingRuleRepository {
  constructor(private readonly db: SqlExecutor) {}

  private async rows(table: (typeof RULE_TABLES)[number], modelId: string): Promise<RangeGradingRule[]> {
    const rows = await this.db.select(
      `SELECT r.* FROM ${table} r JOIN model_parameters p ON p.id = r.model_parameter_id
       WHERE p.model_id = ? ORDER BY r.model_parameter_id, r.sort_order`,
      [modelId],
    );
    return rows.map(toRule);
  }

  async listByModel(modelId: string): Promise<Record<string, ParameterRules>> {
    const ranges = await this.rows('range_grading_rules', modelId);
    const manual = await this.rows('manual_grading_rules', modelId);
    const result: Record<string, { ranges: RangeGradingRule[]; manual: ManualGradingRule[] }> = {};
    const of = (id: string) => (result[id] ??= { ranges: [], manual: [] });
    for (const r of ranges) of(r.modelParameterId).ranges.push(r);
    for (const { notes: _n, ...r } of manual) of(r.modelParameterId).manual.push(r);
    return result;
  }

  async replaceForParameter(parameterId: string, rules: ParameterRules): Promise<void> {
    for (const table of RULE_TABLES) await this.db.execute(`DELETE FROM ${table} WHERE model_parameter_id = ?`, [parameterId]);
    const insert = (table: (typeof RULE_TABLES)[number], r: ManualGradingRule, notes: string | null) =>
      this.db.execute(
        `INSERT INTO ${table} (id, model_parameter_id, from_size_id, to_size_id, increment, sort_order, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [r.id, parameterId, r.fromSizeId, r.toSizeId, r.increment, r.sortOrder, notes, r.createdAt, r.updatedAt],
      );
    for (const r of rules.ranges) await insert('range_grading_rules', r, r.notes);
    for (const r of rules.manual) await insert('manual_grading_rules', r, null);
  }
}
