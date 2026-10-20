import init from './0001_init.sql?raw';
import clientsSeasonsModels from './0002_clients_seasons_models.sql?raw';
import sizes from './0003_sizes.sql?raw';

export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

/** Ordered list of all migrations. Append only; the version equals the file number. */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, name: '0001_init', sql: init },
  { version: 2, name: '0002_clients_seasons_models', sql: clientsSeasonsModels },
  { version: 3, name: '0003_sizes', sql: sizes },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS.length;
