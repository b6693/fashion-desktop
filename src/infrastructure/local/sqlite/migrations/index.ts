import init from './0001_init.sql?raw';
import clientsSeasonsModels from './0002_clients_seasons_models.sql?raw';
import sizes from './0003_sizes.sql?raw';
import parametersGrading from './0004_parameters_grading.sql?raw';
import workingTable from './0005_working_table.sql?raw';
import versionsCorrections from './0006_versions_corrections.sql?raw';
import masterModels from './0007_master_models.sql?raw';
import fileReferences from './0008_file_references.sql?raw';
import payments from './0009_payments.sql?raw';
import timeEntries from './0010_time_entries.sql?raw';
import productFiles from './0011_product_files.sql?raw';
import backupHistory from './0012_backup_history.sql?raw';
import monthlyBilling from './0013_monthly_billing.sql?raw';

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
  { version: 4, name: '0004_parameters_grading', sql: parametersGrading },
  { version: 5, name: '0005_working_table', sql: workingTable },
  { version: 6, name: '0006_versions_corrections', sql: versionsCorrections },
  { version: 7, name: '0007_master_models', sql: masterModels },
  { version: 8, name: '0008_file_references', sql: fileReferences },
  { version: 9, name: '0009_payments', sql: payments },
  { version: 10, name: '0010_time_entries', sql: timeEntries },
  { version: 11, name: '0011_product_files', sql: productFiles },
  { version: 12, name: '0012_backup_history', sql: backupHistory },
  { version: 13, name: '0013_monthly_billing', sql: monthlyBilling },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS.length;
