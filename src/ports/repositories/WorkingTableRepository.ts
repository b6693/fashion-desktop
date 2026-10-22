import type { WorkingTableCell } from '../../domain/workingTable/WorkingTableCell';

// Working table cells (docs/03-data-model.md §17).

export interface WorkingTableRepository {
  /** All cells of the model, including hidden cells of inactive sizes (D-19). */
  listByModel(modelId: string): Promise<WorkingTableCell[]>;
  get(id: string): Promise<WorkingTableCell | null>;
  insert(cell: WorkingTableCell): Promise<void>;
  /** Updates values, mark and times; ids and links never change. */
  update(cell: WorkingTableCell): Promise<void>;
}
