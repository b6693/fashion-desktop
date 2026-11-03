import type { CorrectionType } from '../../../../domain/corrections/Correction';
import type { MeasurementVersion, VersionStatus, VersionValue } from '../../../../domain/versions/Version';
import type { VersionRepository, VersionSummary } from '../../../../ports/repositories/VersionRepository';
import type { SqlExecutor, SqlRow } from '../SqlExecutor';
import { asNumber, asText, asTextOrNull, asTime, asUuid } from './rows';

// Measurement versions and their frozen values (docs/03-data-model.md §18–19). Triggers in
// migration 0006 block deleting a version and changing its values.

const VERSION_SELECT = `
  SELECT v.*,
    (SELECT COUNT(*) FROM version_values x WHERE x.version_id = v.id) AS value_count,
    (SELECT COUNT(*) FROM version_values x WHERE x.version_id = v.id AND x.correction_type IS NOT NULL) AS correction_count
  FROM measurement_versions v`;

const toSummary = (row: SqlRow): VersionSummary => ({
  id: asUuid(row['id']),
  modelId: asUuid(row['model_id']),
  versionNumber: asNumber(row['version_number']),
  status: asText(row['status']) as VersionStatus,
  notes: asTextOrNull(row['notes']),
  baseSizeId: asUuid(row['base_size_id']),
  baseSizeLabel: asText(row['base_size_label']),
  modelNameSnapshot: asText(row['model_name_snapshot']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
  valueCount: asNumber(row['value_count']),
  correctionCount: asNumber(row['correction_count']),
});

const toValue = (row: SqlRow): VersionValue => ({
  id: asUuid(row['id']),
  versionId: asUuid(row['version_id']),
  sourceModelParameterId: asUuid(row['source_model_parameter_id']),
  letter: asText(row['letter_snapshot']),
  parameterName: asText(row['parameter_name_snapshot']),
  parameterSortOrder: asNumber(row['parameter_sort_order']),
  sizeId: asUuid(row['size_id']),
  sizeLabel: asText(row['size_label_snapshot']),
  sizeSortOrder: asNumber(row['size_sort_order']),
  value: asNumber(row['value']),
  correctionType: asTextOrNull(row['correction_type']) as CorrectionType | null,
  correctionNote: asTextOrNull(row['correction_note']),
  createdAt: asTime(row['created_at']),
});

export class SqliteVersionRepository implements VersionRepository {
  constructor(private readonly db: SqlExecutor) {}

  async listByModel(modelId: string): Promise<VersionSummary[]> {
    return (await this.db.select(`${VERSION_SELECT} WHERE v.model_id = ? ORDER BY v.version_number DESC`, [modelId])).map(toSummary);
  }

  async get(id: string): Promise<VersionSummary | null> {
    const [row] = await this.db.select(`${VERSION_SELECT} WHERE v.id = ?`, [id]);
    return row ? toSummary(row) : null;
  }

  async highestNumber(modelId: string): Promise<number | null> {
    const [row] = await this.db.select('SELECT MAX(version_number) AS highest FROM measurement_versions WHERE model_id = ?', [modelId]);
    return row && row['highest'] !== null ? asNumber(row['highest']) : null;
  }

  async insert(v: MeasurementVersion): Promise<void> {
    await this.db.execute(
      `INSERT INTO measurement_versions (id, model_id, version_number, status, notes, base_size_id, base_size_label,
                                         model_name_snapshot, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [v.id, v.modelId, v.versionNumber, v.status, v.notes, v.baseSizeId, v.baseSizeLabel, v.modelNameSnapshot, v.createdAt, v.updatedAt],
    );
  }

  async insertValues(values: readonly VersionValue[]): Promise<void> {
    for (const x of values) {
      await this.db.execute(
        `INSERT INTO version_values (id, version_id, source_model_parameter_id, letter_snapshot, parameter_name_snapshot,
                                     parameter_sort_order, size_id, size_label_snapshot, size_sort_order, value,
                                     correction_type, correction_note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          x.id,
          x.versionId,
          x.sourceModelParameterId,
          x.letter,
          x.parameterName,
          x.parameterSortOrder,
          x.sizeId,
          x.sizeLabel,
          x.sizeSortOrder,
          x.value,
          x.correctionType,
          x.correctionNote,
          x.createdAt,
          x.createdAt,
        ],
      );
    }
  }

  async update(v: MeasurementVersion): Promise<void> {
    await this.db.execute('UPDATE measurement_versions SET status = ?, notes = ?, updated_at = ? WHERE id = ?', [v.status, v.notes, v.updatedAt, v.id]);
  }

  async listValues(versionId: string): Promise<VersionValue[]> {
    return (
      await this.db.select('SELECT * FROM version_values WHERE version_id = ? ORDER BY parameter_sort_order, size_sort_order', [versionId])
    ).map(toValue);
  }

  async isParameterUsed(parameterId: string): Promise<boolean> {
    const [row] = await this.db.select('SELECT EXISTS (SELECT 1 FROM version_values WHERE source_model_parameter_id = ?) AS used', [parameterId]);
    return asNumber(row?.['used']) === 1;
  }

  async isSizeUsedByModel(modelId: string, sizeId: string): Promise<boolean> {
    const [row] = await this.db.select(
      `SELECT EXISTS (SELECT 1 FROM version_values x JOIN measurement_versions v ON v.id = x.version_id
                      WHERE v.model_id = ? AND x.size_id = ?) AS used`,
      [modelId, sizeId],
    );
    return asNumber(row?.['used']) === 1;
  }
}
