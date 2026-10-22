import type { Uuid } from '../../shared/ids';
import type { IsoDateTime } from '../../shared/time';

// One cell of the working table: parameter × model size [SYS §17, BP §20]; docs/03-data-model.md §17.
// Correction fields and last_version_id arrive in stage 5.

export interface WorkingTableCell {
  readonly id: Uuid;
  readonly modelId: Uuid;
  readonly modelParameterId: Uuid;
  readonly modelSizeId: Uuid;
  /** Output of the grading engine (BR-11). */
  readonly computedValue: number | null;
  /** The value that counts – shown, exported and copied to versions (BR-11). */
  readonly finalValue: number;
  readonly isManuallyEdited: boolean;
  readonly calculatedAt: IsoDateTime | null;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}
