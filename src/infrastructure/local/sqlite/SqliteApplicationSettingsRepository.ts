import type { JsonValue } from '../../../shared/json';
import type { IsoDateTime } from '../../../shared/time';
import type {
  ApplicationSetting,
  ApplicationSettingsRepository,
} from '../../../ports/repositories/ApplicationSettingsRepository';
import type { SqlExecutor } from './SqlExecutor';

type SettingRow = {
  key: string;
  value: string;
  created_at: string;
  updated_at: string;
};

const toEntity = (row: SettingRow): ApplicationSetting => ({
  key: row.key,
  value: JSON.parse(row.value) as JsonValue,
  createdAt: row.created_at as IsoDateTime,
  updatedAt: row.updated_at as IsoDateTime,
});

export class SqliteApplicationSettingsRepository implements ApplicationSettingsRepository {
  constructor(private readonly executor: SqlExecutor) {}

  async get(key: string): Promise<ApplicationSetting | null> {
    const [row] = await this.executor.select<SettingRow>(
      'SELECT key, value, created_at, updated_at FROM application_settings WHERE key = ?',
      [key],
    );
    return row ? toEntity(row) : null;
  }

  async set(key: string, value: JsonValue, now: IsoDateTime): Promise<void> {
    await this.executor.execute(
      `INSERT INTO application_settings (key, value, created_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [key, JSON.stringify(value), now, now],
    );
  }

  async delete(key: string): Promise<void> {
    await this.executor.execute('DELETE FROM application_settings WHERE key = ?', [key]);
  }
}
