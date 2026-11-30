# 00 – ארכיטקטורת המערכת

מסמך זה מגדיר את מבנה התוכנה. ההחלטות כאן הן **המלצות מימוש** אלא אם צוין אחרת. מסמכי המקור (`docs/source/`) מתארים מערכת Airtable + Make ואינם מתייחסים לארכיטקטורה זו. נושאים שלא נסגרו מופנים ל-`07-open-decisions.md`.
כללים מחייבים בתמצית: `.claude/rules/architecture.md`.

## 1. מטרות ארכיטקטוניות

- **עכשיו (MVP):** תוכנת Windows מקומית, משתמשת אחת: React + Tauri 2 + SQLite מקומי. ללא שרת, API, דומיין, התחברות או מסד בענן.
- **בעתיד (לא ממומש):** אפשרות להפעיל את אותו ממשק React ואותה לוגיקה עסקית מול API מרוחק (גרסת Web עם דומיין ו-Backend).
- המעבר העתידי אינו אוטומטי, אך אסור שהקוד המקומי יחייב כתיבה מחדש של הלוגיקה העסקית או של הממשק. מה שיוחלף הוא שכבת התשתית בלבד (§15).

## 2. סקירה

```
┌───────────────────────────── Tauri 2 Application (Windows) ─────────────────────────────┐
│ WebView2                                                                                 │
│  ┌───────────────────────────────── src/ (TypeScript) ─────────────────────────────────┐ │
│  │ ui (React) ──► application (use cases) ──► domain (grading engine, rules)           │ │
│  │     │                 │                                                             │ │
│  │     │                 └──► ports (interfaces) ◄── implemented by ──┐                │ │
│  │     └── capabilities ◄─────────────────────────────────────────────┤                │ │
│  │                                                    infrastructure/local              │ │
│  │                                                      ├─ sqlite (SQL, migrations)     │ │
│  │                                                      └─ tauri  (@tauri-apps/*)       │ │
│  │ main.tsx = composition root                                    │                     │ │
│  └────────────────────────────────────────────────────────────────┼─────────────────────┘ │
│                                                     IPC (invoke)  ▼                       │
│  src-tauri/ (Rust, מינימלי): plugins + גשר SQLite + גיבוי/שחזור. ללא לוגיקה עסקית.       │
│        │                         │                          │                            │
│        ▼                         ▼                          ▼                            │
│  SQLite (%APPDATA%)     תיקיית עבודה (ניתנת לסנכרון ענן)   תיקיית גיבויים                 │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

## 3. שכבות

| שכבה | תיקייה | אחריות | דוגמאות |
|---|---|---|---|
| shared | `src/shared/` | טיפוסים וכלים טהורים משותפים | `Result<T>`, `AppError`, `Uuid`, `IsoDateTime`, `IsoDate`, פונקציות עזר מספריות |
| domain | `src/domain/` | ישויות, value objects, כללים עסקיים, מנוע הדירוג | `Model`, `ModelParameter`, `GradingMethod`, `gradeParameter()`, `applyOverrideRules()`, `validateBeforeCalculation()`, `FileReference` |
| ports | `src/ports/` | ממשקים שה-application צריך מהעולם | `ModelRepository`, `UnitOfWork`, `FileService`, `ExternalApplicationService`, `Clock`, `IdGenerator`, `RuntimeCapabilities` |
| application | `src/application/` | use cases – פעולה עסקית אחת לכל כפתור | `createClient`, `createModelFromMaster`, `duplicateModel`, `calculateWorkingTable`, `createVersion`, `markCorrection` |
| infrastructure/local/sqlite | `src/infrastructure/local/sqlite/` | מימוש repositories ו-UnitOfWork ב-SQL, migrations | `SqliteModelRepository`, `migrations/0002_*.sql`, `runMigrations()` |
| infrastructure/local/tauri | `src/infrastructure/local/tauri/` | adapters ל-Tauri: דרייבר SQL, קבצים, דיאלוגים, פתיחה, גיבוי, הגדרות מכשיר, capabilities | `TauriSqlExecutor`, `TauriFileService`, `TauriExternalApplicationService`, `createLocalServices()` |
| ui | `src/ui/` | React: routes, pages, components, hooks, i18n | `routes.tsx`, `ModelCardPage`, `useUseCases()`, `useCapabilities()` |
| composition root | `src/main.tsx` | בחירת המימוש והזרקתו ל-UI | `createLocalServices()` → `<ServicesProvider>` |

כללי תלות ואכיפה (ESLint `no-restricted-imports`): `.claude/rules/architecture.md` §2.

### 3.1 domain

- TypeScript טהור. ללא React, `@tauri-apps/*`, SQLite, `window`, Node.js APIs, נתיבי Windows.
- מנוע הדירוג הוא פונקציה טהורה: קלט – מידות פעילות ממוינות, מידת בסיס, פרמטרים וחוקים; פלט – ערך לכל תא או שגיאה לפרמטר (BR-09).
- כללי דריסה (BR-10), בניית Snapshot (BR-13) ובדיקות תקינות (BR-08d) – פונקציות טהורות שה-application משתמש בהן.
- ישויות הן אובייקטים serializable (טיפוסים / interfaces, לא מחלקות עם מצב נסתר).

### 3.2 application

- use case = פונקציה (או מחלקה קטנה) שמקבלת תלויות מ-ports ופרמטרים serializable, ומחזירה `Result<T, AppError>` serializable.
- use case שכותב יותר מרשומה אחת רץ בתוך `UnitOfWork.run(...)`.
- ולידציה עסקית מתבצעת כאן (הסמכות), גם אם הטופס בדק.
- ה-UI ניגש ל-application דרך אובייקט `UseCases` אחד (ממשק מוגדר ב-application), כך שבעתיד ניתן להחליף את מימושו (§15).

### 3.3 ports

**Repositories** (`src/ports/repositories/`): `ClientRepository`, `SeasonRepository`, `ModelRepository`, `SizeRepository` (קובץ אחד: `SizeRepository`, `SizeSetRepository`, `ModelSizeRepository`), `ParameterRepository` (כולל ספריית פרמטרים), `GradingRuleRepository`, `WorkingTableRepository`, `VersionRepository`, `MasterModelRepository`, `ProductFileRepository`, `PaymentRepository`, `TimeEntryRepository`, `FileReferenceRepository`.

**UnitOfWork:**

```
UnitOfWork.run<T>(work: (repos: Repositories) => Promise<T>): Promise<T>
```

כל ה-repositories שמתקבלים בתוך `work` פועלים באותו transaction. חריגה → rollback.

**שירותי מערכת** (`src/ports/services/`): `FileService`, `ExternalApplicationService`, `BackupService`, `RestoreService`, `ExportService`, `ImportService`, `ClipboardService` (D-43), `DialogService`, `AppSettingsService`, וכן `Clock`, `IdGenerator`, `Logger`.

**RuntimeCapabilities** – אובייקט קריאה בלבד שה-UI מקבל:

```
canOpenLocalFile, canOpenLocalFolder, canPickLocalFile, canPickLocalFolder,
canCopyIntoWorkspace, canBackupLocally, canRestoreLocally, canExportFile,
canImportFile, canCopyToClipboard
```

ב-MVP כולם `true`. מימוש עתידי לדפדפן יחזיר את מה שזמין.

### 3.4 infrastructure/local

**sqlite** – כל ה-SQL במערכת (פרט לחריג ב-§5.3):
- repositories, UnitOfWork מקומי, migrations runner, קובצי migration.
- ניגש לדרייבר רק דרך ממשק `SqlExecutor` (`execute`, `select`, `executeBatch` – להרצת קובץ migration עם כמה פקודות) המוגדר בתיקייה זו. transactions מנוהלים ב-`SqliteUnitOfWork` (§5.1), לא בממשק ה-executor. לכן התיקייה אינה מייבאת `@tauri-apps/*`, וניתן לבדוק אותה בסביבת node עם דרייבר SQLite אחר.

**tauri** – כל ה-imports מ-`@tauri-apps/*`:
- `TauriSqlExecutor` – מממש `SqlExecutor` מעל גשר ה-SQLite (D-40).
- `TauriFileService`, `TauriExternalApplicationService`, `TauriDialogService`, `TauriBackupService`, `TauriRestoreService`, `TauriExportService`, `TauriImportService`, `TauriAppSettingsService`.
- `WebViewClipboardService` – לוח המערכת דרך ה-WebView (`navigator.clipboard`, ללא חבילה; D-43). אינו מייבא `@tauri-apps/*`; מימוש Web עתידי יכול להשתמש באותו API.
- `createLocalServices()` – מרכיב את כל המימושים המקומיים, מריץ migrations בהפעלה, ומחזיר `{ useCases, capabilities }`.

### 3.5 ui

- React בלבד. מקבל `UseCases` ו-`RuntimeCapabilities` מ-`ServicesProvider`.
- ניווט מרכזי ב-`src/ui/routes.tsx`.
- פעולות מקומיות מוצגות לפי capabilities (למשל "פתח ב-Illustrator").
- ספריות: React Router (משלב 0). מומלצות לשלב 1 ואילך, מותקנות רק כשנדרשות: TanStack Query (cache מעל use cases), react-hook-form + zod.

### 3.6 composition root

`src/main.tsx` הוא המקום **היחיד** שבוחר מימוש:

```
const services = await createLocalServices();      // MVP
// בעתיד: createRemoteServices(config)              // לא קיים
render(<ServicesProvider value={services}><App/></ServicesProvider>)
```

## 4. מיפוי תרחישי Make ל-use cases

שדות התפעול מהמקור (`פעולה לביצוע`, `סטטוס פעולה`, `שגיאה אחרונה`) [BP §7, §30] **אינם נדרשים**: הפעולה רצה מהכפתור והתוצאה חוזרת ישירות לממשק.

| במקור (Make) [BP §30–37] | use case (`src/application/`) |
|---|---|
| העתק מדגם אב | `createModelFromMaster` |
| שכפל דגם קיים | `duplicateModel` |
| חשב טבלת עבודה | `calculateWorkingTable({ mode: 'normal' })` |
| אפס וחשב טבלת עבודה | `calculateWorkingTable({ mode: 'reset' })` |
| צור גרסה | `createVersion` |
| שמור כדגם אב חדש | `saveModelAsMaster` |
| עדכן דגם אב קיים | `createMasterVersionFromModel` |
| ייבא דגם היסטורי | תלוי ב-D-02 / D-03 |
| יצא טבלת סמפל / ייצור | `exportVersion` – תלוי ב-D-11 |

מנוע החישוב ממומש ב-TypeScript (D-31 – הוכרע).

## 5. SQLite

### 5.1 גישה מ-TypeScript

- ה-repositories (TypeScript) שולחים SQL דרך `SqlExecutor`. המימוש המקומי (`TauriSqlExecutor`) מעביר את הפקודות ל-Rust.
- מנגנון הגשר (הוכרע D-40): גשר Rust דק משלנו – rusqlite (`bundled`), חיבור יחיד, פקודות Tauri גנריות `db_execute` / `db_select` / `db_execute_batch` שאינן מכילות SQL עסקי. לא משתמשים ב-`tauri-plugin-sql`.
- בדיקות node של שכבת sqlite משתמשות ב-`node:sqlite` המובנה ב-Node (`testing/NodeSqlExecutor.ts`) – ללא דרייבר native נוסף.
- **Transactions:** `UnitOfWork` מקומי מחזיק נעילה אסינכרונית (mutex) ב-TypeScript, שולח `BEGIN IMMEDIATE`, מריץ את ה-work, ושולח `COMMIT` או `ROLLBACK`. הנעילה מבטיחה שפקודות אחרות לא ייכנסו ל-transaction פתוח. החיבור היחיד בגשר מבטיח שכל פקודות ה-transaction רצות על אותו חיבור; שלב 0 כולל בדיקת אינטגרציה שמאמתת זאת ואת ה-rollback.

### 5.2 חיבור ו-migrations

- בפתיחה (מ-`infrastructure/local/sqlite/connection.ts`): `PRAGMA foreign_keys = ON; journal_mode = WAL; busy_timeout = 5000; synchronous = NORMAL`.
- migrations: קובצי SQL ב-`src/infrastructure/local/sqlite/migrations/NNNN_name.sql` (נטענים כטקסט בבנייה), runner ב-TypeScript, גרסה ב-`PRAGMA user_version`, כל migration ב-transaction. לפני migration על מסד קיים – `BackupService.createBackup({ kind: 'pre_migration' })`.
- מודל הנתונים: `03-data-model.md`. כללים: `.claude/rules/database.md`.

### 5.3 חריג מתועד

פקודות הגיבוי והשחזור ב-Rust משתמשות ב-SQLite Online Backup API ומריצות `PRAGMA integrity_check` / `PRAGMA user_version` על **קובץ הגיבוי** לצורך אימות. זה SQL תשתיתי בלבד, לא עסקי.

## 6. Rust (src-tauri) – תפקיד מינימלי

- הרכבת האפליקציה, הגדרות חלון, plugins: log (משלב 0); dialog (משלב 5 – חלון "שמירה בשם" לייצוא, ופקודת `export_write_file` שכותבת רק `.pdf` / `.xlsx` לנתיב שנבחר); opener, fs (מוגבל ל-scope של תיקיית העבודה והגיבויים) – מתווספים בשלב שבו נדרשים.
- גשר SQLite גנרי: rusqlite `bundled`, חיבור יחיד, `db_execute` / `db_select` (D-40).
- פקודות `create_backup`, `verify_backup`, `restore_backup` (צריכות גישה ישירה לקובץ המסד ולסגירת החיבור).
- אין לוגיקה עסקית ואין SQL עסקי. כל פקודה נקראת רק מ-`src/infrastructure/local/tauri/`.

## 7. קבצים

### 7.1 FileReference

הלוגיקה העסקית מכירה רק את המודל:

| שדה | תיאור |
|---|---|
| `id` | UUID |
| `storageProvider` | `local` ב-MVP; בעתיד `remote` |
| `storageKey` | MVP: נתיב יחסי לתיקיית העבודה, מפריד `/` (למשל `clients/acme-1a2b/fw-27-3c4d/sarafan-5e6f/main.ai`). עתיד: מזהה באחסון ענן |
| `displayName` | שם לתצוגה |
| `fileType` | `illustrator` / `image` / `pdf` / `spreadsheet` / `folder` / `other` |
| `mimeType` | אם ידוע |
| `sizeBytes` | אם ידוע |
| `createdAt` | UTC |

- אין נתיב Windows מוחלט ואין אות כונן בלוגיקה העסקית או בטבלאות העסקיות.
- תיקיית הדגם היא `FileReference` עם `fileType = folder`.
- תרגום `storageKey` → מיקום פיזי: רק `TauriFileService`, לפי `workspaceRoot` מ-`AppSettingsService`.
- קובץ שהמשתמשת בוחרת מחוץ לתיקיית העבודה – מועתק לתיקייה שקושרה לדגם לפני הקישור (D-09). אין קישור לנתיב חיצוני.
- טבלאות: `file_references`, `model_files` (`03-data-model.md`).

### 7.2 תיקיית עבודה (workspace root)

- תיקייה אחת שהמשתמשת בוחרת בהגדרות; יכולה להיות בתוך Google Drive / OneDrive מסונכרן. הסנכרון באחריות לקוח הסנכרון של Windows; התוכנה לא מתקשרת עם הענן.
- נשמרת בהגדרות המכשיר (§10), לא במסד – כך ששחזור במחשב אחר אינו מביא נתיב שגוי.
- מבנה (D-09, הוכרע 2026-11-15): התוכנה אינה יוצרת תיקיות ואינה כופה מבנה. תיקיית העבודה = התיקייה שמכילה את תיקיות הלקוחות (יכולה להיות שורש כונן, למשל `C:\`); המבנה בתוכה של המשתמשת ומשתנה מלקוחה ללקוחה.
- קובץ בתוך תיקיית העבודה מקושר במקומו. לדגם אפשר לקשר תיקייה קיימת (גם תיקייה משותפת לכל דגמי העונה). קובץ מחוץ לתיקיית העבודה מועתק לתיקייה שקושרה לדגם (קובץ בשם זהה – מתווסף מספר); אין תיקייה – נבחרת בדיאלוג ונקשרת לדגם.
- כל פעולות הדיסק – פקודות Rust (`src-tauri/src/workspace.rs`) שמקבלות את תיקיית העבודה ו-`storageKey`, ומסרבות לכל נתיב מחוצה לה (`..`, נתיב מוחלט, אות כונן). הפקודות אינן מוחקות ואינן מעבירות קבצים.

### 7.3 Illustrator

- פתיחה – `ExternalApplicationService.openFile(fileReference)`: בדיקת קיום, ופתיחה דרך שיוך הקבצים של Windows (crate `tauri-plugin-opener` בצד Rust בלבד; אין הרשאת opener ל-JavaScript). המשתמשת עורכת ושומרת כרגיל; התוכנה לא מעתיקה ולא נועלת את הקובץ.
- פתיחת תיקייה – `ExternalApplicationService.openFolder(fileReference)` ב-Explorer.
- יכולת מקומית בלבד: הכפתור מוצג רק כש-`capabilities.canOpenLocalFile` (D-38).
- קובץ חסר → `AppError` עם `code = FILE_NOT_FOUND` ואפשרות "קשר מחדש".

## 8. זרימת מידע

### 8.1 קריאה

```
ModelCardPage → useModel(id) → useCases.getModel(id) → ModelRepository.getById(id)
             → SqliteModelRepository → SqlExecutor.select → TauriSqlExecutor → invoke → SQLite
```

### 8.2 "חשב טבלת עבודה"

1. המשתמשת לוחצת "חשב טבלת עבודה".
2. ה-UI קורא `useCases.calculateWorkingTable({ modelId, mode: 'normal' })`.
3. ה-use case: `UnitOfWork.run(repos => …)`:
   - טעינת מידות פעילות, מידת בסיס, פרמטרים, חוקים ותאים קיימים דרך repositories.
   - `validateBeforeCalculation()` (domain, BR-08d).
   - `gradeParameters()` (domain, BR-09).
   - `applyOverrideRules()` (domain, BR-10) → רשימת שינויים.
   - `repos.workingTable.upsertMany(changes)`.
4. מוחזר `Result` עם מספר תאים שעודכנו, ערכים ידניים שנשמרו ושגיאות לפי פרמטר.

### 8.3 מסד + קבצים – יצירת דגם

1. `UnitOfWork`: יצירת דגם, מידות, פרמטרים וחוקים (בהעתקה) → commit.
2. אחרי ה-commit: `FileService.createFolder(...)` → יצירת `FileReference` ועדכון הדגם.
3. כישלון בשלב 2 → הדגם קיים, אזהרה, ופעולה "צור תיקייה" זמינה.

## 9. מיקום מסד הנתונים

- `%APPDATA%\com.middatova.app\data\app.db` (`app_data_dir` של Tauri). Identifier `com.middatova.app`, שם תצוגה "מידה טובה", productName `MiddaTova` (D-29). ה-identifier אינו משתנה לאחר תחילת שימוש – שינוי מעביר את תיקיית הנתונים.
- **אסור** בתיקייה מסונכרנת לענן (סיכון השחתה).
- הנתיב מוצג במסך הגדרות לקריאה בלבד.

## 10. הגדרות ומיקומי קבצים

| סוג | מיקום | מנוהל ע"י |
|---|---|---|
| מסד נתונים | `%APPDATA%\com.middatova.app\data\app.db` | קבוע |
| הגדרות מכשיר: `workspaceRoot`, `backupDir`, `setupCompleted`, `pendingRestore` | `%APPDATA%\com.middatova.app\device-settings.json` (פקודות `device_settings_read` / `device_settings_write`) | `AppSettingsService` |
| הגדרות תוכנה ניידות (תצוגה, גיבוי אוטומטי) | טבלת `application_settings` | `AppSettingsService` |
| קובצי עבודה | `<workspaceRoot>` | `FileService` |
| גיבויים | `<backupDir>` | `BackupService` |
| לוגים | `%LOCALAPPDATA%\com.middatova.app\logs` | plugin log |

- הפעלה ראשונה: אשף לבחירת `workspaceRoot` ו-`backupDir`, או שחזור מגיבוי (AT-22).

## 11. גיבוי ושחזור

מדיניות: D-08. ממשקים: `BackupService`, `RestoreService`. מימוש: פקודות Rust (§6).

**גיבוי** – תיקייה `MiddaTova-YYYY-MM-DD_HHMMSS` (שעה מקומית) בתוך תיקיית הגיבויים (עודכן בשלב 9 – תיקייה במקום zip, בלי חבילות):

```
manifest.json   format, folderName, appVersion, schemaVersion, createdAt (UTC), kind, sizeBytes, sha256
app.db          עותק עקבי של המסד החי (VACUUM INTO – כולל WAL), עבר PRAGMA integrity_check
```

קובצי העבודה אינם נכללים (D-08). SHA-256 ממומש בצד Rust (`src-tauri/src/backup.rs`). גיבוי לפני migration – `%APPDATA%\com.middatova.app\backups` (ללא תלות בכונן החיצוני).

**סוגים:** ידני; אוטומטי (D-08); לפני migration; לפני שחזור.

**שחזור:** בחירת תיקיית גיבוי → אימות (manifest, checksum, integrity, `schemaVersion` ≤ מוכר) → סיכום ואישור (תאריך, גרסת תוכנה, ספירת לקוחות / דגמים / גרסאות – AT-21; שמות הטבלאות נשלחים מ-TypeScript, `infrastructure/local/sqlite/backupCounts.ts`, וה-Rust רק סופר שורות) → גיבוי בטיחות (`pre_restore`) → סגירת חיבור והחלפת `app.db` (העתקה לצד המסד ואז החלפה) → רישום "שחזור ממתין" בהגדרות המכשיר → הפעלה מחדש: migrations, ואז רישום השחזור ב-`backup_history` של המסד המשוחזר. כישלון לפני ההחלפה – המסד הנוכחי לא נפגע; כישלון בהחלפה – החזרה מגיבוי הבטיחות.

נתיבי קבצים יחסיים (`storageKey`) + הגדרות מכשיר מחוץ למסד ⇒ שחזור במחשב אחר דורש רק בחירת תיקיית עבודה.

## 12. טיפול בשגיאות

- כל use case מחזיר `Result<T, AppError>`; `AppError` (ב-`shared`) serializable:

```json
{ "code": "GRADING_MISSING_MANUAL_RULE", "message": "...", "details": { "parameterId": "...", "from": "5", "to": "6" } }
```

- קטגוריות: `VALIDATION_*`, `NOT_FOUND`, `CONFLICT_*`, `GRADING_*`, `FILE_*`, `DB_*`, `BACKUP_*`, `CAPABILITY_UNAVAILABLE`, `INTERNAL`.
- adapters ב-infrastructure ממירים שגיאות Tauri / SQLite (למשל הפרת UNIQUE) ל-`AppError`. ה-application וה-UI לא רואים שגיאות גולמיות.
- ה-UI ממפה `code` להודעה בעברית; לא ממופה → הודעה כללית + מזהה שגיאה שמופיע בלוג.
- שגיאת חישוב בפרמטר אחד אינה מבטלת את שאר הפרמטרים (BR-09).

## 13. לוגים מקומיים

- `Logger` (port). מימוש מקומי: plugin log של Tauri, קובץ ב-`%LOCALAPPDATA%\com.middatova.app\logs`, רוטציה (למשל 5MB × 5).
- רמות: `error`, `warn`, `info` (ברירת מחדל), `debug` (פיתוח).
- נרשם: הפעלה וסגירה, גרסאות אפליקציה וסכמה, migrations, כל use case שכותב (שם + מזהים), גיבוי ושחזור, שגיאות.
- לא נרשמים תוכן הערות ונתונים כספיים מלאים.

## 14. אריזה והתקנה

- מתקין Windows מ-Tauri bundler: ‎.exe של NSIS בלבד (`bundle.targets = ["nsis"]`), התקנה למשתמשת הנוכחית (`installMode = currentUser` – בלי הרשאות מנהל, תחת `%LOCALAPPDATA%`), שפת המתקין עברית (שלב 9ב).
- WebView2: מותקן ב-Windows 10/11 עדכניים; אם חסר – המתקין מוריד אותו (`downloadBootstrapper`, דורש אינטרנט בהתקנה).
- ללא חתימה דיגיטלית וללא עדכון אוטומטי (D-13): גרסה חדשה = הרצת מתקין חדש מעל הקיים; המסד והגדרות המחשב ב-`%APPDATA%` נשמרים, ובהפעלה הראשונה נוצר גיבוי לפני migration.
- בנייה: `npm run tauri build` → `src-tauri/target/release/bundle/nsis/MiddaTova_<גרסה>_x64-setup.exe`. מסמך התקנה למשתמשת: `docs/08-installation.md`.

## 15. הכנה לגרסת Web עתידית (תיעוד בלבד – לא ממומש)

### 15.1 מה נשאר זהה

- `src/domain`, `src/application`, `src/ports`, `src/shared`, `src/ui`.
- מבנה הנתונים הלוגי (UUID, UTC, שמות באנגלית, DTOs serializable).
- `FileReference` – עם `storageProvider = 'remote'`.

### 15.2 מה יתווסף

```
src/infrastructure/
  remote/
    http/          repositories / UseCases gateway מעל HTTP, FileService מרוחק, capabilities של דפדפן
```

- `createRemoteServices(config)` נוסף ל-composition root לצד `createLocalServices()`.
- Backend ו-API נפרדים (מחוץ לפרויקט זה), מסד מרוחק, אחסון קבצים, הרשאות – לפי D-32 עד D-39.

### 15.3 היכן ירוצו ה-use cases בגרסת Web (D-41)

- **אפשרות א':** use cases רצים בדפדפן, repositories מרוחקים מעל HTTP. מתאים לפעולות פשוטות; פעולות מורכבות (יצירת גרסה, שכפול) דורשות atomicity שאינה זמינה בין קריאות HTTP נפרדות.
- **אפשרות ב':** אותו קוד `domain` + `application` רץ ב-Backend (Node.js) עם repositories מול המסד המרוחק, וה-UI מקבל מימוש מרוחק של `UseCases` (gateway מעל HTTP).
- כדי ששתי האפשרויות יישארו פתוחות: ה-UI מדבר רק עם הממשק `UseCases`, וה-application אינו מניח שהוא רץ בדפדפן או ב-Tauri.

### 15.4 מה **לא** נעשה עכשיו

אין API, אין Backend, אין התחברות, אין `tenant_id` / `user_id`, אין סנכרון ענן, אין מסד בענן, אין `infrastructure/remote` בפועל.
