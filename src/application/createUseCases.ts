import type { UnitOfWork } from '../ports/UnitOfWork';
import type { Clock } from '../ports/services/Clock';
import type { ClipboardService } from '../ports/services/ClipboardService';
import type { ExportService } from '../ports/services/ExportService';
import type { ImportService } from '../ports/services/ImportService';
import type { AppSettingsService } from '../ports/services/AppSettingsService';
import type { DialogService } from '../ports/services/DialogService';
import type { ExternalApplicationService } from '../ports/services/ExternalApplicationService';
import type { FileService } from '../ports/services/FileService';
import type { BackupService } from '../ports/services/BackupService';
import type { RestoreService } from '../ports/services/RestoreService';
import type { DatabaseDiagnostics } from '../ports/services/DatabaseDiagnostics';
import type { IdGenerator } from '../ports/services/IdGenerator';
import type { Logger } from '../ports/services/Logger';
import type { UseCases } from './UseCases';
import { makeClientUseCases } from './clients/clientUseCases';
import { makeDashboardUseCases } from './dashboard/dashboardUseCases';
import { makeFileUseCases } from './files/fileUseCases';
import { makePaymentUseCases } from './payments/paymentUseCases';
import { makeTimeEntryUseCases } from './timeEntries/timeEntryUseCases';
import { makeProductFileUseCases } from './productFiles/productFileUseCases';
import { makeBackupUseCases } from './backup/backupUseCases';
import { makeBaseTableImportUseCases } from './import/baseTableImportUseCases';
import { makeSettingsUseCases } from './settings/settingsUseCases';
import { makeLookupUseCases } from './lookups/lookupUseCases';
import { makeMasterModelUseCases } from './masterModels/masterModelUseCases';
import { makeModelUseCases } from './models/modelUseCases';
import { makeDictionaryUseCases } from './parameters/dictionaryUseCases';
import { makeGradingRuleUseCases } from './parameters/gradingRuleUseCases';
import { makeParameterUseCases } from './parameters/parameterUseCases';
import { makeSeasonUseCases } from './seasons/seasonUseCases';
import { makeVersionUseCases } from './versions/versionUseCases';
import { makeWorkingTableUseCases } from './workingTable/workingTableUseCases';
import { makeModelSizeUseCases } from './sizes/modelSizeUseCases';
import { makeSizeSetUseCases } from './sizes/sizeSetUseCases';
import { makeSizeUseCases } from './sizes/sizeUseCases';
import { makeGetSystemInfo, type AppInfo } from './system/getSystemInfo';
import { makeRecordAppLaunch } from './system/recordAppLaunch';
import { makeRunHealthCheck } from './system/runHealthCheck';

export interface UseCaseDeps {
  readonly uow: UnitOfWork;
  readonly diagnostics: DatabaseDiagnostics;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  readonly logger: Logger;
  readonly appInfo: AppInfo;
  /** D-11: saving export files; absent where the runtime cannot (capability canExportFile). */
  readonly exportService?: ExportService;
  /** BR-23: picking an Excel file to import; absent where the runtime cannot (capability canImportFile). */
  readonly importService?: ImportService;
  /** D-43: copying a table to the clipboard; absent where the runtime cannot (capability canCopyToClipboard). */
  readonly clipboardService?: ClipboardService;
  /** Stage 7 (D-09, D-38): absent where the runtime has no local files. */
  readonly fileService?: FileService;
  readonly dialogService?: DialogService;
  readonly externalApps?: ExternalApplicationService;
  readonly appSettings?: AppSettingsService;
  /** Stage 9 (D-08): absent where the runtime cannot back up or restore (capabilities). */
  readonly backupService?: BackupService;
  readonly restoreService?: RestoreService;
}

export const createUseCases = (deps: UseCaseDeps): UseCases => ({
  system: {
    getSystemInfo: makeGetSystemInfo(deps),
    recordAppLaunch: makeRecordAppLaunch(deps),
    runHealthCheck: makeRunHealthCheck(deps),
  },
  clients: makeClientUseCases(deps),
  seasons: makeSeasonUseCases(deps),
  models: makeModelUseCases(deps),
  modelTypes: makeLookupUseCases(deps, 'modelTypes'),
  modelCategories: makeLookupUseCases(deps, 'modelCategories'),
  sizes: makeSizeUseCases(deps),
  sizeSets: makeSizeSetUseCases(deps),
  modelSizes: makeModelSizeUseCases(deps),
  parameterDictionary: makeDictionaryUseCases(deps),
  parameters: makeParameterUseCases(deps),
  gradingRules: makeGradingRuleUseCases(deps),
  workingTable: makeWorkingTableUseCases(deps),
  versions: makeVersionUseCases(deps),
  masterModels: makeMasterModelUseCases(deps),
  baseTableImport: makeBaseTableImportUseCases(deps),
  files: makeFileUseCases(deps),
  settings: makeSettingsUseCases(deps),
  payments: makePaymentUseCases(deps),
  timeEntries: makeTimeEntryUseCases(deps),
  productFiles: makeProductFileUseCases(deps),
  backup: makeBackupUseCases(deps),
  dashboard: makeDashboardUseCases(deps),
});
