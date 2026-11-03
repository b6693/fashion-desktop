import type { MeasurementVersion, VersionValue } from '../../domain/versions/Version';

// Measurement versions and their frozen values (docs/03-data-model.md §18–19). Versions are never
// deleted and their values never change (D-23; triggers enforce it in SQLite).

export interface VersionSummary extends MeasurementVersion {
  readonly valueCount: number;
  /** Values copied with a correction mark (D-05). */
  readonly correctionCount: number;
}

export interface VersionRepository {
  /** Newest first. */
  listByModel(modelId: string): Promise<VersionSummary[]>;
  get(id: string): Promise<VersionSummary | null>;
  /** null when the model has no versions (D-14). */
  highestNumber(modelId: string): Promise<number | null>;
  insert(version: MeasurementVersion): Promise<void>;
  insertValues(values: readonly VersionValue[]): Promise<void>;
  /** Status, notes and updated_at only. */
  update(version: MeasurementVersion): Promise<void>;
  listValues(versionId: string): Promise<VersionValue[]>;
  /** BR-19: a parameter in a version is removed softly. */
  isParameterUsed(parameterId: string): Promise<boolean>;
  /** BR-07: a size in one of the model's versions is deactivated instead of deleted. */
  isSizeUsedByModel(modelId: string, sizeId: string): Promise<boolean>;
}
