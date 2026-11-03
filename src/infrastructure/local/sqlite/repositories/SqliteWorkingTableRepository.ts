import type { CorrectionType } from '../../../../domain/corrections/Correction';
import type { WorkingTableCell } from '../../../../domain/workingTable/WorkingTableCell';
import type { WorkingTableRepository } from '../../../../ports/repositories/WorkingTableRepository';
import type { IsoDateTime } from '../../../../shared/time';
import type { SqlExecutor, SqlRow } from '../SqlExecutor';
import { asNumber, asNumberOrNull, asTextOrNull, asTime, asTimeOrNull, asUuid } from './rows';

// Working table cells (docs/03-data-model.md §17).

const toCell = (row: SqlRow): WorkingTableCell => ({
  id: asUuid(row['id']),
  modelId: asUuid(row['model_id']),
  modelParameterId: asUuid(row['model_parameter_id']),
  modelSizeId: asUuid(row['model_size_id']),
  computedValue: asNumberOrNull(row['computed_value']),
  finalValue: asNumber(row['final_value']),
  isManuallyEdited: row['is_manually_edited'] === 1,
  correctionType: asTextOrNull(row['correction_type']) as CorrectionType | null,
  correctionNote: asTextOrNull(row['correction_note']),
  calculatedAt: asTimeOrNull(row['calculated_at']),
  createdAt: asTime(row['created_at']),
  updatedAt: asTime(row['updated_at']),
});

export class SqliteWorkingTableRepository implements WorkingTableRepository {
  constructor(private readonly db: SqlExecutor) {}

  async listByModel(modelId: string): Promise<WorkingTableCell[]> {
    return (await this.db.select('SELECT * FROM working_table_values WHERE model_id = ?', [modelId])).map(toCell);
  }

  async get(id: string): Promise<WorkingTableCell | null> {
    const [row] = await this.db.select('SELECT * FROM working_table_values WHERE id = ?', [id]);
    return row ? toCell(row) : null;
  }

  async insert(c: WorkingTableCell): Promise<void> {
    await this.db.execute(
      `INSERT INTO working_table_values (id, model_id, model_parameter_id, model_size_id, computed_value, final_value,
                                         is_manually_edited, correction_type, correction_note, calculated_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        c.id,
        c.modelId,
        c.modelParameterId,
        c.modelSizeId,
        c.computedValue,
        c.finalValue,
        c.isManuallyEdited ? 1 : 0,
        c.correctionType,
        c.correctionNote,
        c.calculatedAt,
        c.createdAt,
        c.updatedAt,
      ],
    );
  }

  async update(c: WorkingTableCell): Promise<void> {
    await this.db.execute(
      `UPDATE working_table_values SET computed_value = ?, final_value = ?, is_manually_edited = ?, correction_type = ?,
                                       correction_note = ?, calculated_at = ?, updated_at = ?
       WHERE id = ?`,
      [c.computedValue, c.finalValue, c.isManuallyEdited ? 1 : 0, c.correctionType, c.correctionNote, c.calculatedAt, c.updatedAt, c.id],
    );
  }

  async clearCorrections(modelId: string, now: IsoDateTime): Promise<number> {
    const result = await this.db.execute(
      `UPDATE working_table_values SET correction_type = NULL, correction_note = NULL, updated_at = ?
       WHERE model_id = ? AND (correction_type IS NOT NULL OR correction_note IS NOT NULL)`,
      [now, modelId],
    );
    return result.rowsAffected;
  }
}
