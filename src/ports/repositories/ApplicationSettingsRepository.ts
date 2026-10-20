import type { JsonValue } from '../../shared/json';
import type { IsoDateTime } from '../../shared/time';

/** A portable application setting (docs/03-data-model.md §25). */
export interface ApplicationSetting {
  readonly key: string;
  readonly value: JsonValue;
  readonly createdAt: IsoDateTime;
  readonly updatedAt: IsoDateTime;
}

export interface ApplicationSettingsRepository {
  get(key: string): Promise<ApplicationSetting | null>;
  /** Insert or update; createdAt is kept on update. */
  set(key: string, value: JsonValue, now: IsoDateTime): Promise<void>;
  delete(key: string): Promise<void>;
}
