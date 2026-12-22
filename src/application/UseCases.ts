import type { Result } from '../shared/Result';
import type { IsoDateTime } from '../shared/time';
import type { Client, ClientInput, ClientStatus } from '../domain/clients/Client';
import type { LookupItem } from '../domain/lookups/LookupItem';
import type { CorrectionInput } from '../domain/corrections/Correction';
import type { ExportFormat, ExportKind } from '../domain/export/exportTable';
import type { MeasurementVersion, VersionInput, VersionValue } from '../domain/versions/Version';
import type { BlockingIssue, IntegrityReport } from '../domain/grading/integrity';
import type { GradingIssue, GradingRulesInput, GradingWarning, SizeRef, Transition } from '../domain/grading/rules';
import type { Model, ModelInput, ModelSourceInput, NewModelInput } from '../domain/models/Model';
import type { MasterDetailsInput, MasterGradingRule, MasterModel, MasterParameter, SaveAsMasterInput } from '../domain/masterModels/MasterModel';
import type { MasterModelListFilter, MasterModelSummary } from '../ports/repositories/MasterModelRepository';
import type { BaseTable } from '../domain/import/baseTable';
import type { FileReference } from '../domain/files/FileReference';
import type { ModelFileView } from '../ports/repositories/FileReferenceRepository';
import type { DeviceSettings } from '../ports/services/AppSettingsService';
import type { BackupRecord, BackupWarning } from '../domain/backup/Backup';
import type { BackupManifest } from '../ports/services/BackupService';
import type { VerifiedBackup } from '../ports/services/RestoreService';
import type { CurrencyTotal, PaymentInput } from '../domain/payments/Payment';
import type { PaymentListFilter, PaymentSummary } from '../ports/repositories/PaymentRepository';
import type { TimeEntry, TimeEntryInput } from '../domain/timeEntries/TimeEntry';
import type { ActiveTimeEntry, WorkTimeRange } from '../ports/repositories/TimeEntryRepository';
import type { ProductFileInput } from '../domain/productFiles/ProductFile';
import type {
  ProductFileFileView,
  ProductFileListFilter,
  ProductFileModelView,
  ProductFileSummary,
} from '../ports/repositories/ProductFileRepository';
import type { ImportChoices } from '../domain/import/deriveGrading';
import type { ModelParameter, ParameterInput } from '../domain/parameters/ModelParameter';
import type { DictionaryEntry, DictionaryEntryInput } from '../domain/parameters/ParameterDictionary';
import type { CalculationMode } from '../domain/workingTable/overrideRules';
import type { WorkingTableCell } from '../domain/workingTable/WorkingTableCell';
import type { Season, SeasonInput } from '../domain/seasons/Season';
import type { RemovalOutcome, Size, SizeInput } from '../domain/sizes/Size';
import type { SizeSet, SizeSetInput } from '../domain/sizes/SizeSet';
import type { ClientListFilter, ClientSummary } from '../ports/repositories/ClientRepository';
import type { LookupItemWithUsage } from '../ports/repositories/LookupRepository';
import type { ManualGradingRule, RangeGradingRule } from '../ports/repositories/GradingRuleRepository';
import type { ModelListFilter, ModelSummary } from '../ports/repositories/ModelRepository';
import type { DictionaryEntryWithUsage } from '../ports/repositories/ParameterRepository';
import type { SeasonSummary } from '../ports/repositories/SeasonRepository';
import type { ModelSizeView, SizeSetDetail, SizeWithUsage } from '../ports/repositories/SizeRepository';
import type { VersionSummary } from '../ports/repositories/VersionRepository';
import type { DatabaseInfo } from '../ports/services/DatabaseDiagnostics';

// The single entry point the UI uses (docs/00-architecture.md §3.2).
// Every method returns a serializable Result so a future remote implementation can match it.
// Ids arrive as plain strings (route parameters); the use case validates that they exist.

export interface SystemInfo {
  readonly appName: string;
  readonly appVersion: string;
  readonly database: DatabaseInfo;
}

export interface LaunchStats {
  readonly launchCount: number;
  readonly firstLaunchAt: IsoDateTime;
  readonly lastLaunchAt: IsoDateTime;
}

export type HealthCheckId =
  | 'foreign_keys'
  | 'journal_mode'
  | 'schema_version'
  | 'transaction_commit'
  | 'transaction_rollback';

export interface HealthCheckItem {
  readonly id: HealthCheckId;
  readonly passed: boolean;
  /** Raw technical value (e.g. "wal", "1/1"); labels come from the UI text file. */
  readonly detail: string;
}

export interface HealthCheckReport {
  readonly checkedAt: IsoDateTime;
  readonly allPassed: boolean;
  readonly checks: readonly HealthCheckItem[];
  readonly database: DatabaseInfo;
  readonly launchStats: LaunchStats | null;
}

export interface SystemUseCases {
  getSystemInfo(): Promise<Result<SystemInfo>>;
  /** Called once at startup; increments the persisted launch counter. */
  recordAppLaunch(): Promise<Result<LaunchStats>>;
  /** Temporary stage 0 diagnostics: database state, commit and rollback self-test. */
  runHealthCheck(): Promise<Result<HealthCheckReport>>;
}

export interface ClientUseCases {
  list(filter?: ClientListFilter): Promise<Result<ClientSummary[]>>;
  get(id: string): Promise<Result<ClientSummary>>;
  create(input: ClientInput): Promise<Result<Client>>;
  update(id: string, input: ClientInput): Promise<Result<Client>>;
  setStatus(id: string, status: ClientStatus): Promise<Result<Client>>;
  /** Only without seasons or models (BR-18); otherwise CONFLICT_FOREIGN_KEY. */
  delete(id: string): Promise<Result<null>>;
}

export interface SeasonUseCases {
  listByClient(clientId: string): Promise<Result<SeasonSummary[]>>;
  get(id: string): Promise<Result<SeasonSummary>>;
  create(clientId: string, input: SeasonInput): Promise<Result<Season>>;
  update(id: string, input: SeasonInput): Promise<Result<Season>>;
  /** Only without models (BR-18); otherwise CONFLICT_FOREIGN_KEY. */
  delete(id: string): Promise<Result<null>>;
}

/** What the wizard proposes for a master or a duplicate source (docs/02-ui-spec.md §7). */
export interface SourceDefaults {
  readonly name: string;
  /** Master version; null for a duplicate. */
  readonly versionNumber: number | null;
  readonly modelTypeId: string;
  readonly categoryId: string | null;
  /** Null when the source has no set or the set is inactive. */
  readonly sizeSetId: string | null;
  /** Active sizes in order. */
  readonly sizeIds: readonly string[];
  readonly baseSizeId: string | null;
  readonly parameterCount: number;
  readonly ruleCount: number;
}

export interface ModelUseCases {
  list(filter?: ModelListFilter): Promise<Result<ModelSummary[]>>;
  get(id: string): Promise<Result<ModelSummary>>;
  /**
   * From scratch (BR-01), from an active master (BR-02, D-30) or as a duplicate (BR-03), with its sizes
   * and base size (D-20) – one transaction. Files: stage 7.
   */
  create(input: NewModelInput): Promise<Result<Model>>;
  describeSource(source: Exclude<ModelSourceInput, { type: 'scratch' }>): Promise<Result<SourceDefaults>>;
  update(id: string, input: ModelInput): Promise<Result<Model>>;
  archive(id: string): Promise<Result<Model>>;
  unarchive(id: string): Promise<Result<Model>>;
  /** D-23: only without versions, payments, time entries or duplicates (enforced by FK RESTRICT). */
  delete(id: string): Promise<Result<null>>;
}

export interface LookupUseCases {
  /** Active values only, unless includeInactive (settings screen). */
  list(options?: { readonly includeInactive?: boolean }): Promise<Result<LookupItemWithUsage[]>>;
  create(name: string): Promise<Result<LookupItem>>;
  rename(id: string, name: string): Promise<Result<LookupItem>>;
  /** Moves one value up or down by one place. */
  move(id: string, direction: 'up' | 'down'): Promise<Result<null>>;
  setActive(id: string, active: boolean): Promise<Result<LookupItem>>;
  /** Only when unused (D-25); a used value must be deactivated instead. */
  delete(id: string): Promise<Result<null>>;
}

export interface SizeUseCases {
  /** Active sizes by general order, unless includeInactive (settings screen). */
  list(options?: { readonly includeInactive?: boolean }): Promise<Result<SizeWithUsage[]>>;
  /** insertAt = 0-based place in the general order; default last. */
  create(input: SizeInput & { readonly insertAt?: number | null }): Promise<Result<Size>>;
  update(id: string, input: SizeInput): Promise<Result<Size>>;
  move(id: string, direction: 'up' | 'down'): Promise<Result<null>>;
  setActive(id: string, active: boolean): Promise<Result<Size>>;
  /** A size in use is deactivated instead (BR-18). */
  delete(id: string): Promise<Result<RemovalOutcome>>;
}

export interface SizeSetUseCases {
  /** Active sets by name, unless includeInactive (settings screen). */
  list(options?: { readonly includeInactive?: boolean }): Promise<Result<SizeSetDetail[]>>;
  get(id: string): Promise<Result<SizeSetDetail>>;
  /** Saves the set with its sizes in the given order. */
  create(input: SizeSetInput): Promise<Result<SizeSet>>;
  update(id: string, input: SizeSetInput): Promise<Result<SizeSet>>;
  setActive(id: string, active: boolean): Promise<Result<SizeSet>>;
  /** A set that models were created from is deactivated instead (BR-18). */
  delete(id: string): Promise<Result<RemovalOutcome>>;
}

/** The size list of one model (BR-06, BR-07, D-19, D-20). Ids are model size ids unless named otherwise. */
export interface ModelSizeUseCases {
  /** All sizes of the model, active and inactive, in model order. */
  list(modelId: string): Promise<Result<ModelSizeView[]>>;
  /** BR-06: placed by general order; a size removed earlier is reactivated. */
  add(modelId: string, sizeId: string): Promise<Result<ModelSizeView>>;
  /** Adds the active sizes of a set that the model lacks; returns the added ones. */
  addFromSet(modelId: string, sizeSetId: string): Promise<Result<ModelSizeView[]>>;
  move(id: string, direction: 'up' | 'down'): Promise<Result<null>>;
  /** D-20: the base size cannot be deactivated. */
  setActive(id: string, active: boolean): Promise<Result<ModelSizeView>>;
  /** D-20: only an active size of the model. */
  setBase(id: string): Promise<Result<Model>>;
  /** BR-07; the base size cannot be deleted. */
  delete(id: string): Promise<Result<RemovalOutcome>>;
}

export interface ParameterDictionaryUseCases {
  /** Active entries by name, unless includeInactive (settings screen). */
  list(options?: { readonly includeInactive?: boolean }): Promise<Result<DictionaryEntryWithUsage[]>>;
  create(input: DictionaryEntryInput): Promise<Result<DictionaryEntry>>;
  update(id: string, input: DictionaryEntryInput): Promise<Result<DictionaryEntry>>;
  setActive(id: string, active: boolean): Promise<Result<DictionaryEntry>>;
  /** An entry used by parameters is deactivated instead (BR-18). */
  delete(id: string): Promise<Result<RemovalOutcome>>;
}

export interface ParameterWriteOptions {
  /** [BP §38.10]: a letter that already exists in the model is saved only with explicit confirmation. */
  readonly confirmDuplicateLetter?: boolean;
}

export interface BaseValueInput {
  readonly parameterId: string;
  /** null clears the value. */
  readonly baseValue: number | null;
}

/** A parameter that is already in the base size table: its letter can change with its value. */
export interface BaseTableRowInput {
  readonly parameterId: string;
  readonly letter: string;
  /** null clears the value. */
  readonly baseValue: number | null;
}

/** A parameter added in the base size table ("+"). */
export interface BaseTableNewRowInput {
  readonly letter: string;
  readonly name: string;
  /** Set when the name is a library name (BR-19). */
  readonly dictionaryId?: string | null;
  readonly baseValue: number | null;
}

/**
 * The base size table saved as one (docs/02-ui-spec.md §8.5, 2026-12-22): letters and values of the listed
 * parameters, new parameters and parameters removed with "✕". Field errors: `letters.<id>`, `baseValues.<id>`,
 * `added.<index>.<letter|name|dictionaryId|baseValue>`, `removed.<id>`.
 */
export interface BaseTableInput {
  readonly rows: readonly BaseTableRowInput[];
  readonly added: readonly BaseTableNewRowInput[];
  /** Removed like "delete" in the parameters tab – softly when used in a version (BR-19). */
  readonly removed: readonly string[];
}

export interface BaseTableResult {
  readonly parameters: ModelParameter[];
  /** Removed parameters kept softly because a version uses them (BR-19). */
  readonly deactivated: number;
}

/** Parameters of one model (BR-19; docs/02-ui-spec.md §8.4–8.5). */
export interface ParameterUseCases {
  /** Parameters that are not removed, in order. */
  list(modelId: string): Promise<Result<ModelParameter[]>>;
  /** A duplicate letter without confirmation fails with reason "duplicate_letter" (details: letter, parameterName). */
  create(modelId: string, input: ParameterInput, options?: ParameterWriteOptions): Promise<Result<ModelParameter>>;
  update(id: string, input: ParameterInput, options?: ParameterWriteOptions): Promise<Result<ModelParameter>>;
  move(id: string, direction: 'up' | 'down'): Promise<Result<null>>;
  /** Stage 3: always deleted with its rules; from stage 5 a parameter in a version is removed softly (BR-19). */
  delete(id: string): Promise<Result<RemovalOutcome>>;
  /** Saves the base values of several parameters together (docs/02-ui-spec.md §8.5). */
  saveBaseValues(modelId: string, values: readonly BaseValueInput[]): Promise<Result<ModelParameter[]>>;
  /**
   * The base size tab: letters, values, added and removed parameters in one transaction. A letter that is new or
   * changed and equals another letter fails with reason "duplicate_letter" unless confirmed [BP §38.10].
   */
  saveBaseTable(modelId: string, input: BaseTableInput, options?: ParameterWriteOptions): Promise<Result<BaseTableResult>>;
  /** BR-08d – what is missing before calculation. */
  checkIntegrity(modelId: string): Promise<Result<IntegrityReport>>;
}

/** One parameter with its rules and its state (docs/02-ui-spec.md §8.6). */
export interface ParameterGrading {
  readonly parameter: ModelParameter;
  readonly ranges: readonly RangeGradingRule[];
  readonly manual: readonly ManualGradingRule[];
  readonly issues: readonly GradingIssue[];
  readonly warnings: readonly GradingWarning[];
}

export interface GradingOverview {
  /** Active model sizes in model order. */
  readonly activeSizes: readonly SizeRef[];
  readonly transitions: readonly Transition[];
  /** Every size in general order – range bounds may lie outside the model (D-15). */
  readonly sizes: readonly (SizeRef & { readonly isActive: boolean })[];
  readonly parameters: readonly ParameterGrading[];
}

export interface GradingRuleUseCases {
  overview(modelId: string): Promise<Result<GradingOverview>>;
  /** Saves the method and the rules of one parameter together; returns its state with warnings (D-15). */
  save(parameterId: string, input: GradingRulesInput): Promise<Result<ParameterGrading>>;
}

export interface WorkingTableParameter {
  readonly id: string;
  readonly letter: string;
  readonly name: string;
}

/** What the working table tab shows (docs/02-ui-spec.md §8.7). */
export interface WorkingTableView {
  /** Columns: active model sizes in model order. */
  readonly sizes: readonly (SizeRef & { readonly modelSizeId: string })[];
  readonly baseSizeId: string | null;
  /** Rows: parameters that are not removed, in order. */
  readonly parameters: readonly WorkingTableParameter[];
  /** Cells of active parameters × active sizes; hidden cells of inactive sizes are not included (D-19). */
  readonly cells: readonly WorkingTableCell[];
  readonly lastCalculatedAt: IsoDateTime | null;
  /** Active parameter × active size without a cell – "the table is not up to date". */
  readonly missingCells: number;
  /** Manually edited visible cells – shown in the "reset and calculate" confirmation (BR-10). */
  readonly manualCount: number;
}

export interface ParameterProblem<T> extends WorkingTableParameter {
  readonly items: readonly T[];
}

/** Result of a calculation (docs/02-ui-spec.md §8.7 messages). */
export interface CalculationSummary {
  /** BR-08d checks 1–3: nothing was calculated. */
  readonly blocking: readonly BlockingIssue[];
  /** Cells whose final value was written by the calculation. */
  readonly updated: number;
  /** "calculate": manual values kept (computed value updated). */
  readonly manualKept: number;
  /** "reset": manual values overwritten. */
  readonly manualOverwritten: number;
  /** Parameters not calculated; their cells did not change. */
  readonly failed: readonly ParameterProblem<GradingIssue>[];
  /** Calculated with warnings (D-15). */
  readonly warnings: readonly ParameterProblem<GradingWarning>[];
}

export interface WorkingTableUseCases {
  get(modelId: string): Promise<Result<WorkingTableView>>;
  /** "calculate" keeps manual values, "reset" overwrites them (BR-10, D-26). One transaction. */
  calculate(modelId: string, mode: CalculationMode): Promise<Result<CalculationSummary>>;
  /** "Recalculate parameter" (docs/02-ui-spec.md §8.6) – the "calculate" rules for one parameter. */
  calculateParameter(parameterId: string): Promise<Result<CalculationSummary>>;
  /** BR-12: sets the final value and marks the cell as manually edited. */
  editCell(cellId: string, finalValue: number): Promise<Result<WorkingTableCell>>;
  /** BR-12: back to the computed value. */
  revertCell(cellId: string): Promise<Result<WorkingTableCell>>;
  /** BR-14/15, D-04, D-05: sets the correction mark (type + note) of a cell; the value does not change. */
  markCorrection(cellId: string, input: CorrectionInput): Promise<Result<WorkingTableCell>>;
  clearCorrection(cellId: string): Promise<Result<WorkingTableCell>>;
  /** D-43: the final values and current marks, in the export layout, to the clipboard. */
  copyTable(modelId: string, kind: ExportKind): Promise<Result<null>>;
}

/** A version with its frozen table (docs/02-ui-spec.md §8.8). */
export interface VersionDetail {
  readonly version: VersionSummary;
  /** Columns: the version's sizes in the model order at creation. */
  readonly sizes: readonly { readonly sizeId: string; readonly label: string }[];
  /** Rows: the parameters as they were at creation, in order. */
  readonly parameters: readonly WorkingTableParameter[];
  readonly values: readonly VersionValue[];
}

export interface ExportRequest {
  /** "sample" = the base size only; "production" = every size of the version (D-11). */
  readonly kind: ExportKind;
  readonly format: ExportFormat;
  /** Suggested in the save dialog, without extension. */
  readonly fileName: string;
}

export interface VersionUseCases {
  /** Newest first. */
  list(modelId: string): Promise<Result<VersionSummary[]>>;
  get(id: string): Promise<Result<VersionDetail>>;
  /**
   * BR-13 in one transaction: automatic number (D-14); blocked when the table is empty or a cell is
   * missing (D-27 – reason "version_table_incomplete" with `count`); copies the marks and clears them
   * from the working table (D-05).
   */
  create(modelId: string, input: VersionInput): Promise<Result<MeasurementVersion>>;
  /** Status and notes only – the values are frozen. */
  update(id: string, input: VersionInput): Promise<Result<MeasurementVersion>>;
  /** D-11: builds the file and saves it through the save dialog; `saved` is false when cancelled. */
  export(id: string, request: ExportRequest): Promise<Result<{ readonly saved: boolean }>>;
  /** D-43: the table in the export layout to the clipboard (SVG for Illustrator + HTML), for the product file. */
  copyTable(id: string, kind: ExportKind): Promise<Result<null>>;
}

export interface DashboardSummary {
  readonly activeClientCount: number;
  readonly openModelCount: number;
  /** Stage 8א (D-22): charges not paid and not cancelled, and those overdue – per currency. */
  readonly outstandingPayments: readonly CurrencyTotal[];
  readonly overduePayments: readonly CurrencyTotal[];
  /** Stage 8ב: the running timer (D-21), and models waiting for a sample / for corrections. */
  readonly activeTimer: ActiveTimeEntry | null;
  readonly awaitingSample: ModelShortList;
  readonly awaitingCorrections: ModelShortList;
}

/** A count with up to five models (docs/02-ui-spec.md §1). */
export interface ModelShortList {
  readonly count: number;
  readonly models: readonly { readonly id: string; readonly name: string; readonly clientName: string }[];
}

export interface DashboardUseCases {
  getSummary(): Promise<Result<DashboardSummary>>;
}

export interface MasterParameterView extends MasterParameter {
  readonly ranges: readonly MasterGradingRule[];
  readonly manual: readonly MasterGradingRule[];
}

export interface MasterModelDetail {
  readonly master: MasterModelSummary;
  /** The set's sizes in set order. */
  readonly sizes: readonly { readonly id: string; readonly label: string }[];
  readonly parameters: readonly MasterParameterView[];
  /** Labels of every size the rules mention (rules may point outside the set). */
  readonly sizeLabels: Readonly<Record<string, string>>;
  /** All versions of the family, oldest first. */
  readonly family: readonly MasterModelSummary[];
}

export interface MasterModelUseCases {
  list(filter?: MasterModelListFilter): Promise<Result<MasterModelSummary[]>>;
  get(id: string): Promise<Result<MasterModelDetail>>;
  /** D-17: name, status and notes only. An active master needs a grading method on every parameter. */
  update(id: string, input: MasterDetailsInput): Promise<Result<MasterModel>>;
  /** BR-04 (new master, version 1) / BR-05 (new version of a family) – one transaction. */
  saveFromModel(input: SaveAsMasterInput): Promise<Result<MasterModel>>;
}

/** A base table read from an Excel file, with the existing size each column matches (BR-23). */
export interface BaseTablePreview {
  readonly fileName: string;
  readonly table: BaseTable;
  /** By size key; null = the size will be created. */
  readonly sizeMatches: Readonly<Record<string, { readonly sizeId: string; readonly isActive: boolean } | null>>;
}

/** Step 1 of the import: a regular model (like the wizard) or a master (like "save as master"). */
export type ImportTarget =
  | { readonly type: 'model'; readonly model: Omit<NewModelInput, 'sizeSetId' | 'sizeIds' | 'baseSizeId' | 'source'> }
  | { readonly type: 'master'; readonly master: Omit<SaveAsMasterInput, 'modelId'> };

export interface BaseTableImportInput {
  readonly table: BaseTable;
  readonly choices: ImportChoices;
  readonly target: ImportTarget;
}

export interface BaseTableImportUseCases {
  /** Opens the file dialog and reads the table; null when cancelled. Needs canImportFile. */
  readFile(): Promise<Result<BaseTablePreview | null>>;
  /** One transaction: new sizes, the model or master, its set, parameters and rules. */
  save(input: BaseTableImportInput): Promise<Result<{ readonly kind: 'model' | 'master'; readonly id: string }>>;
}

export interface ModelFileItem extends ModelFileView {
  /** The file is not on disk any more (checked only when a workspace folder is set). */
  readonly missing: boolean;
}

/** The files tab (docs/02-ui-spec.md §8.2). */
export interface ModelFilesView {
  readonly workspaceSet: boolean;
  readonly folder: { readonly reference: FileReference; readonly missing: boolean } | null;
  readonly files: readonly ModelFileItem[];
}

/** After creating a duplicate: the Illustrator files copied next to the source files (D-09, D-18). */
export interface NewModelFilesOutcome {
  readonly workspaceSet: boolean;
  readonly copiedFiles: number;
  readonly failedFiles: number;
}

/** Model folders and files (D-09, D-38). Methods returning null: the user cancelled the dialog. */
export interface FileUseCases {
  list(modelId: string): Promise<Result<ModelFilesView>>;
  /** Called after models.create; never fails the creation – problems come back as counts. */
  prepareNewModel(modelId: string): Promise<Result<NewModelFilesOutcome>>;
  /** An existing folder inside the workspace; it may be shared by several models (D-09). */
  linkModelFolder(modelId: string): Promise<Result<FileReference | null>>;
  /** D-09: linked in place from inside the workspace; from outside copied into the model folder (picked when none). */
  attach(modelId: string): Promise<Result<ModelFileView | null>>;
  open(modelFileId: string): Promise<Result<null>>;
  openFolder(modelId: string): Promise<Result<null>>;
  relink(modelFileId: string): Promise<Result<ModelFileView | null>>;
  /** Removes the link only; the file on disk stays. */
  unlink(modelFileId: string): Promise<Result<null>>;
  setCover(modelFileId: string): Promise<Result<ModelFileView>>;
  /** Picks an image, links it (copied in from outside like attach) and makes it the cover in one step. */
  chooseCover(modelId: string): Promise<Result<ModelFileView | null>>;
  /** The cover as a data URL; null when there is none or it cannot be read. */
  coverImage(modelId: string): Promise<Result<string | null>>;
}

export interface SettingsUseCases {
  getDevice(): Promise<Result<DeviceSettings>>;
  /** Opens a folder dialog; null when cancelled. */
  chooseWorkspace(): Promise<Result<DeviceSettings | null>>;
}

/** A charge with its overdue state for today (D-22 – calculated, not stored). */
export interface PaymentItem extends PaymentSummary {
  readonly overdue: boolean;
}

export type PaymentView = 'all' | 'outstanding' | 'overdue' | 'paid';

export interface PaymentListQuery extends PaymentListFilter {
  /** Quick views (docs/02-ui-spec.md §10); the totals always cover the client / season / model filter. */
  readonly view?: PaymentView;
}

export interface PaymentList {
  readonly payments: readonly PaymentItem[];
  readonly totals: {
    readonly outstanding: readonly CurrencyTotal[];
    readonly overdue: readonly CurrencyTotal[];
    readonly paid: readonly CurrencyTotal[];
  };
}

/** Charges (BR-21, D-12, D-22). Methods returning null: the user cancelled the dialog. */
export interface PaymentUseCases {
  list(query?: PaymentListQuery): Promise<Result<PaymentList>>;
  get(id: string): Promise<Result<PaymentItem>>;
  create(input: PaymentInput): Promise<Result<PaymentItem>>;
  update(id: string, input: PaymentInput): Promise<Result<PaymentItem>>;
  /** Paid date = today unless already set. */
  markPaid(id: string): Promise<Result<PaymentItem>>;
  cancel(id: string): Promise<Result<PaymentItem>>;
  /** Only after explicit confirmation in the UI; cancelling is the usual way. */
  delete(id: string): Promise<Result<null>>;
  /** A document file from the workspace (D-09, D-12); a file from outside is copied into a chosen folder. */
  attachDocument(id: string): Promise<Result<PaymentItem | null>>;
  /** Removes the link only; the file stays on disk. */
  removeDocument(id: string): Promise<Result<PaymentItem>>;
  /** The document file, else the link. */
  openDocument(id: string): Promise<Result<null>>;
}

export interface TimeEntryList {
  /** Newest first. */
  readonly entries: readonly TimeEntry[];
  /** Finished entries only (BR-22). */
  readonly totalMinutes: number;
  /** The running timer anywhere in the program (D-21). */
  readonly active: ActiveTimeEntry | null;
}

/** Time tracking (BR-22, D-21, D-25). */
/** D-44: minutes of finished entries in a period, per model and per client (ids without time are left out). */
export interface WorkTotals {
  readonly byModel: Readonly<Record<string, number>>;
  readonly byClient: Readonly<Record<string, number>>;
}

export interface TimeEntryUseCases {
  list(modelId: string): Promise<Result<TimeEntryList>>;
  /** D-44: the hours columns of the client and model lists; a reversed range fails on `to` (end_before_start). */
  totals(range: WorkTimeRange): Promise<Result<WorkTotals>>;
  active(): Promise<Result<ActiveTimeEntry | null>>;
  /**
   * Starts the timer on the model. A timer running on another model fails with reason
   * "timer_running_elsewhere" (details: text = model name, modelId) unless `stopOther` – then both happen together.
   */
  start(modelId: string, options?: { readonly workType?: string | null; readonly note?: string | null; readonly stopOther?: boolean }): Promise<Result<TimeEntry>>;
  /** Stops the running timer, wherever it is. */
  stop(): Promise<Result<TimeEntry>>;
  /** A manual entry with start and end. */
  create(modelId: string, input: TimeEntryInput): Promise<Result<TimeEntry>>;
  update(id: string, input: TimeEntryInput): Promise<Result<TimeEntry>>;
  delete(id: string): Promise<Result<null>>;
}

export interface ProductFileFileItem extends ProductFileFileView {
  /** Not on disk any more (checked only when a workspace folder is set). */
  readonly missing: boolean;
}

/** The product file card (docs/02-ui-spec.md §14). */
export interface ProductFileDetail {
  readonly productFile: ProductFileSummary;
  /** In order. */
  readonly models: readonly ProductFileModelView[];
  readonly files: readonly ProductFileFileItem[];
  readonly folderMissing: boolean;
  readonly workspaceSet: boolean;
}

/** The model tab (docs/02-ui-spec.md §8.10). */
export interface ModelProductFile {
  /** D-06: one at most. */
  readonly productFile: ProductFileSummary | null;
  readonly models: readonly ProductFileModelView[];
  /** When the model has none: the product files of its season. */
  readonly candidates: readonly ProductFileSummary[];
}

/** Product files (BR-20, D-06, D-09). Methods returning null: the user cancelled the dialog. */
export interface ProductFileUseCases {
  list(filter?: ProductFileListFilter): Promise<Result<ProductFileSummary[]>>;
  get(id: string): Promise<Result<ProductFileDetail>>;
  create(input: ProductFileInput): Promise<Result<ProductFileSummary>>;
  /** The client is fixed; the season changes only while the product file has no models. */
  update(id: string, input: ProductFileInput): Promise<Result<ProductFileSummary>>;
  /** Only without models; otherwise archive. Linked files stay on disk. */
  delete(id: string): Promise<Result<null>>;
  forModel(modelId: string): Promise<Result<ModelProductFile>>;
  /** D-06: same season; a model in another product file fails with reason "model_in_other_product_file" (text = its name). */
  addModel(productFileId: string, modelId: string): Promise<Result<ProductFileModelView[]>>;
  removeModel(productFileId: string, modelId: string): Promise<Result<ProductFileModelView[]>>;
  moveModel(productFileId: string, modelId: string, direction: 'up' | 'down'): Promise<Result<ProductFileModelView[]>>;
  /** An existing folder inside the workspace (D-09). */
  linkFolder(id: string): Promise<Result<ProductFileSummary | null>>;
  openFolder(id: string): Promise<Result<null>>;
  /** Linked in place from inside the workspace; from outside copied into the product file folder (picked when none). */
  attachFile(id: string): Promise<Result<ProductFileFileView | null>>;
  openFile(fileId: string): Promise<Result<null>>;
  /** Removes the link only; the file stays on disk. */
  unlinkFile(fileId: string): Promise<Result<null>>;
}

/** The backup screen (docs/02-ui-spec.md §12, D-08). */
export interface BackupStatus {
  /** Shown to the user as chosen; null = not chosen. */
  readonly backupDir: string | null;
  /** The folder is reachable now (an external drive may be unplugged). */
  readonly available: boolean;
  readonly autoOnExit: boolean;
  readonly lastBackupAt: string | null;
  readonly warning: BackupWarning;
  /** Newest first. */
  readonly history: readonly BackupRecord[];
}

export type ExitBackupOutcome = 'done' | 'skipped' | 'failed';

/** Backup and restore (D-08, BR-17). Methods returning null: the user cancelled the dialog. */
export interface BackupUseCases {
  status(): Promise<Result<BackupStatus>>;
  chooseFolder(): Promise<Result<BackupStatus | null>>;
  setAutoOnExit(enabled: boolean): Promise<Result<BackupStatus>>;
  backupNow(): Promise<Result<BackupManifest>>;
  /** Called when the program closes – at most once a day, skipped when the folder is not reachable; never fails. */
  onExit(): Promise<Result<ExitBackupOutcome>>;
  /** Picks a backup folder and checks it without changing anything. */
  chooseRestore(): Promise<Result<{ readonly handle: string; readonly manifest: VerifiedBackup } | null>>;
  /** Safety backup, restore, then the program starts again. */
  restore(handle: string): Promise<Result<BackupManifest>>;
  /** At start: records a restore done before the restart in the restored database. */
  completePendingRestore(): Promise<Result<boolean>>;
  /** First-run wizard: an empty database and setup not completed (AT-22). */
  firstRun(): Promise<Result<{ readonly needed: boolean }>>;
  completeSetup(): Promise<Result<null>>;
}

export interface UseCases {
  readonly system: SystemUseCases;
  readonly clients: ClientUseCases;
  readonly seasons: SeasonUseCases;
  readonly models: ModelUseCases;
  readonly modelTypes: LookupUseCases;
  readonly modelCategories: LookupUseCases;
  readonly sizes: SizeUseCases;
  readonly sizeSets: SizeSetUseCases;
  readonly modelSizes: ModelSizeUseCases;
  readonly parameterDictionary: ParameterDictionaryUseCases;
  readonly parameters: ParameterUseCases;
  readonly gradingRules: GradingRuleUseCases;
  readonly workingTable: WorkingTableUseCases;
  readonly versions: VersionUseCases;
  readonly masterModels: MasterModelUseCases;
  readonly baseTableImport: BaseTableImportUseCases;
  readonly files: FileUseCases;
  readonly settings: SettingsUseCases;
  readonly payments: PaymentUseCases;
  readonly timeEntries: TimeEntryUseCases;
  readonly productFiles: ProductFileUseCases;
  readonly backup: BackupUseCases;
  readonly dashboard: DashboardUseCases;
}
