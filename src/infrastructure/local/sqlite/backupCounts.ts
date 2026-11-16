import type { BackupCounts } from '../../../ports/services/RestoreService';

/** The tables counted in a backup for the restore summary (AT-21); the schema stays in this folder. */
export const BACKUP_COUNT_TABLES: { readonly [K in keyof BackupCounts]: string } = {
  clients: 'clients',
  models: 'models',
  versions: 'measurement_versions',
};

/** Maps the counts by table name (from the backup command) to BackupCounts; a missing table is 0. */
export const toBackupCounts = (byTable: Readonly<Record<string, number>>): BackupCounts => ({
  clients: byTable[BACKUP_COUNT_TABLES.clients] ?? 0,
  models: byTable[BACKUP_COUNT_TABLES.models] ?? 0,
  versions: byTable[BACKUP_COUNT_TABLES.versions] ?? 0,
});
