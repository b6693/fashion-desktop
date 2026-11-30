# 05 – תוכנית מימוש

## כללים לכל שלב

- משימה אחת = שלב אחד (או חלק מוגדר משלב). לא מתחילים שלב לפני שהקודם עומד בתנאי הסיום.
- לפני שלב: לבדוק את ההחלטות החוסמות שלו ב-`07-open-decisions.md`. החלטה חוסמת ללא הכרעה → עוצרים ושואלים.
- כל שלב מוסיף migration חדש (אם נדרש) ב-`src/infrastructure/local/sqlite/migrations/` ואינו עורך migrations קודמים.
- כל שלב שומר על כללי השכבות (`.claude/rules/architecture.md`): לוגיקה ב-`domain`/`application`, SQL ב-`infrastructure/local/sqlite`, Tauri ב-`infrastructure/local/tauri`, React ב-`ui`.
- כל שלב מסתיים ב: `npm run lint` (כולל כללי תלות) עובר, `npm test` עובר, `cargo test` עובר (אם שונה קוד Rust), תרחישי הקבלה של השלב עוברים ידנית, סיכום קבצים ובדיקות.
- לא נבנים בשום שלב: API, Backend, התחברות, מסד בענן, סנכרון, `infrastructure/remote`.
- הנתיבים כאן מתוכננים; המבנה המלא – `00-architecture.md` §3.

תבנית קבצים לתחום `<x>` בכל שלב:

```
src/domain/<x>/                      ישויות, כללים טהורים, בדיקות
src/ports/repositories/<X>Repository.ts
src/application/<x>/                 use cases, בדיקות עם repositories בזיכרון
src/infrastructure/local/sqlite/repositories/Sqlite<X>Repository.ts (+ בדיקות מול SQLite בסביבת node)
src/ui/features/<x>/, src/ui/pages/
```

---

## שלב 0 – תשתית

**מטרה:** פרויקט Tauri 2 + React + TypeScript שרץ ב-Windows, עם מבנה השכבות, SQLite דרך `SqlExecutor`, migrations, `UnitOfWork`, מערכת שגיאות, לוגים, capabilities ומעטפת RTL. ללא ישויות עסקיות.

**קבצים צפויים:**
- `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js` (כולל `no-restricted-imports` לכל שכבה), `index.html` (`dir="rtl" lang="he"`)
- `src/shared/` – `Result.ts`, `AppError.ts`, `ids.ts`, `time.ts`
- `src/domain/` – ריק פרט ל-`index.ts` (נוצר כדי לאכוף את כללי התלות)
- `src/ports/` – `UnitOfWork.ts`, `repositories/ApplicationSettingsRepository.ts`, `services/{FileService,ExternalApplicationService,BackupService,RestoreService,ExportService,DialogService,AppSettingsService,Clock,IdGenerator,Logger,DatabaseDiagnostics}.ts`, `RuntimeCapabilities.ts` (ממשקים בלבד)
- `src/application/` – `UseCases.ts` (ממשק), `system/{getSystemInfo,recordAppLaunch,runHealthCheck}.ts`
- `src/infrastructure/local/sqlite/` – `SqlExecutor.ts` (ממשק: `execute`, `select`, `executeBatch`), `connection.ts` (PRAGMA), `migrate.ts`, `SqliteUnitOfWork.ts`, `SqliteApplicationSettingsRepository.ts`, `SqliteDatabaseDiagnostics.ts`, `migrations/0001_init.sql` (`application_settings` בלבד), `testing/NodeSqlExecutor.ts` (מימוש לבדיקות node מעל `node:sqlite` המובנה ב-Node)
- `src/infrastructure/local/tauri/` – `TauriSqlExecutor.ts`, `TauriLogger.ts`, `capabilities.ts`, `createLocalServices.ts`
- `src/ui/` – `App.tsx`, `routes.tsx`, `ServicesProvider.tsx`, `layout/`, `i18n/he.ts`, `lib/errorMessages.ts`, `pages/About.tsx`, `pages/HealthCheck.tsx` (מסך בדיקת תקינות **זמני**: מצב המסד, מונה הפעלות להוכחת שמירה, בדיקת commit / rollback)
- `src/main.tsx` – composition root
- `src-tauri/` – `Cargo.toml`, `tauri.conf.json` (identifier `com.middatova.app`, productName `MiddaTova`, כותרת חלון "מידה טובה"), `src/lib.rs`, `src/main.rs`, `src/db.rs` – גשר SQLite: rusqlite `bundled`, חיבור יחיד, פקודות `db_execute` / `db_select` / `db_execute_batch` (D-40), plugin: log בלבד. plugins dialog / opener / fs מתווספים בשלב שבו נדרשים (7 / 9).
- הגדרות מכשיר (`device-settings.json`: `workspaceRoot`, `backupDir`) – נדחות לשלב 7; בשלב 0 `AppSettingsService` הוא ממשק בלבד. הגדרות ניידות (`application_settings`) נגישות ל-use cases דרך `ApplicationSettingsRepository` בתוך `UnitOfWork`.

**תלויות:** אין. החלטות: D-29, D-40 – הוכרעו.

**בדיקות:**
- migrations על מסד ריק (node, דרך `SqlExecutor` של בדיקות) מגיעים לגרסה 1; הרצה שנייה אינה משנה; `foreign_keys = 1`; מסד עם `user_version` גבוה נדחה.
- `SqliteUnitOfWork`: חריגה בתוך `run` → rollback; שתי קריאות `run` מקבילות רצות בטור.
- בדיקת אינטגרציה ב-Tauri (ידנית או אוטומטית): transaction עם כמה פקודות רץ על אותו חיבור ו-rollback עובד (אימות D-40).
- `AppError` serializable; ESLint נכשל על import אסור (בדיקה עם קובץ דוגמה זמני או כלל מתועד).
- React: המעטפת מוצגת עם `dir="rtl"`; פריטי התפריט בעברית; מסך אודות עם use cases מדומים.

- שמירה: כתיבת הגדרה, סגירת החיבור ופתיחה מחדש של אותו קובץ – הערך נשמר (node); מונה ההפעלות במסך בדיקת התקינות עולה לאחר סגירה ופתיחה של התוכנה (ידני).

**תנאי סיום:** `npm run tauri dev` פותח חלון RTL בעברית; `app.db` נוצר ב-`%APPDATA%\com.middatova.app\data`; לוג נכתב; מסך בדיקת התקינות תקין ובדיקת rollback עוברת; lint, typecheck, בדיקות, `npm run build` ו-`cargo test` עוברים; אין ישויות עסקיות; אין import של `@tauri-apps/*` מחוץ ל-`infrastructure/local/tauri`.

## שלב 1 – לקוחות, עונות, דגמים בסיסיים

**מטרה:** לקוחה → עונה → דגם (מאפס, ללא מידות) נשמרים ומוצגים גם אחרי הפעלה מחדש. (= `prompts/02-first-vertical-slice.md`.)

**קבצים צפויים:**
- `migrations/0002_clients_seasons_models.sql` (כולל `model_types`, `model_categories` עם ערכים התחלתיים, ו-`models.archived_at`)
- `src/domain/{common,clients,seasons,models,lookups}/`
- `src/ports/repositories/{ClientRepository,SeasonRepository,ModelRepository,LookupRepository}.ts` (`ModelTypeRepository` / `ModelCategoryRepository` = `LookupRepository`)
- `src/application/{clients,seasons,models,lookups,dashboard}/` – `createClient`, `updateClient`, `listClients`, `getClient`, `createSeason`, … `createModel`, `getModel`, `listModels`, `archiveModel`, `unarchiveModel`, `deleteModel`, ניהול סוגי דגם וקטגוריות
- `src/infrastructure/local/sqlite/repositories/Sqlite{Client,Season,Model,Lookup}Repository.ts`
- `src/ui/features/{clients,seasons,models,settings}/`, `src/ui/pages/{Dashboard,Clients,ClientCard,Season,Models,ModelCard,Settings}.tsx` (בהגדרות – רשימות ערכים בלבד)

**תלויות:** שלב 0. החלטות: D-25, D-28, D-23, D-07 – הוכרעו.

**בדיקות:** use cases עם repositories בזיכרון (ולידציות, שגיאות); repositories מול SQLite (FK מורכב חוסם דגם עם עונה של לקוחה אחרת, UNIQUE שם עונה ללקוחה, מחיקת לקוחה עם עונות נחסמת, שם לקוחה כפול ללא תלות ברישיות נחסם, מספר דגם כפול בעונה נחסם, ארכיון ושחזור דגם, סוג דגם בשימוש אינו נמחק); ולידציית טפסים; AT-01, AT-02 (החלק הבסיסי).

**תנאי סיום:** המסכים: רשימת לקוחות, כרטיס לקוחה, עונות, רשימת דגמים, כרטיס דגם – לשונית כללי בלבד, הגדרות – רשימות ערכים; הנתונים שורדים סגירה ופתיחה.

## שלב 2 – מידות, סטים, מידות לדגם

**מטרה:** טבלת מידות כללית, סטים של מידות, רשימת מידות עצמאית לכל דגם ומידת בסיס.

**קבצים צפויים:**
- `migrations/0003_sizes.sql` (sizes, size_sets, size_set_items, model_sizes; `ALTER TABLE models ADD COLUMN` ל-`initial_size_set_id`, `base_size_id`). ללא ערכים התחלתיים – טבלת המידות מתחילה ריקה (הוחלט 2026-10-20).
- `src/domain/sizes/{Size,SizeSet,ModelSize}.ts` – ולידציות טהורות (מידות דגם ומידת בסיס, מיקום מידה חדשה לפי סדר כללי – BR-06).
- `src/ports/repositories/SizeRepository.ts` – `SizeRepository`, `SizeSetRepository`, `ModelSizeRepository`.
- `src/application/sizes/` – `sizes` (list/create/update/move/setActive/delete), `sizeSets` (list/get/create/update/setActive/delete), `modelSizes` (list/add/addFromSet/move/setActive/setBase/delete); `models.create` מקבל `sizeSetId`, `sizeIds`, `baseSizeId` ויוצר דגם + מידות ב-transaction אחד.
- `src/infrastructure/local/sqlite/repositories/Sqlite{Size,SizeSet,ModelSize}Repository.ts`.
- `src/ui/features/sizes/` – ניהול מידות וסטים בהגדרות, עורך רשימת מידות, לשונית מידות; אשף יצירת דגם: פרטים → מידות → סיכום (שלבי "מקור" ו"קבצים" – שלבים 6, 7).

"מחיקת" מידה / סט שבשימוש מושבתת אותם ומחזירה תוצאה `deactivated` (docs/02 §11). מחיקת מידה בדגם: בשלב 2 אין גרסאות, ולכן היא נמחקת (באישור) אלא אם היא מידת הבסיס; הבדיקה "הופיעה בגרסה → השבתה" מתווספת בשלב 5 (BR-07).

**תלויות:** שלב 1. החלטות: D-20, D-19 – הוכרעו. `base_size_id` מתווסף כ-nullable; דגמים שנוצרו בשלב 1 (נתוני פיתוח) נשארים עם NULL, ומשלב זה יצירת דגם מחייבת מידות ומידת בסיס (נאכף ב-use case).

**בדיקות:** יצירת דגם מסט יוצרת מידות לפי סדר הסט; יצירה בבחירה ידנית של מידות ללא סט; יצירה ללא מידת בסיס נדחית – D-20; שינוי הסט אינו משנה דגם קיים; הוספה, השבתה, הפעלה מחדש, שינוי סדר; מידת בסיס חייבת להיות פעילה; לא ניתן להשבית מידת בסיס לפני החלפתה – D-20; UNIQUE `(model_id, size_id)`; AT-05. (שמירת תאי טבלת עבודה מוסתרים – D-19 – נבדקת בשלב 4, כשטבלת העבודה קיימת.)

**תנאי סיום:** ניהול מידות מלא בדגם ובהגדרות.

## שלב 3 – פרמטרים, מידת בסיס, חוקי דירוג

**מטרה:** פרמטרים לדגם, ספריית פרמטרים, ערכי בסיס, שיטות וחוקים – הזנה ושמירה, ללא חישוב.

**קבצים צפויים:**
- `migrations/0004_parameters_grading.sql` (parameter_dictionary, model_parameters, range_grading_rules, manual_grading_rules). ללא ערכים התחלתיים בספרייה. עמודות `source_*_parameter_id` – שלב 6.
- `src/domain/parameters/{ParameterDictionary,ModelParameter}.ts`; `src/domain/grading/rules.ts` (ולידציה, מעברים, פתרון טווחים – D-15, ניתוח ידני – D-19), `integrity.ts` (BR-08d), `precision.ts` (עיגול לתצוגה – D-16). טהור.
- `src/ports/repositories/ParameterRepository.ts` (`ParameterRepository`, `ParameterDictionaryRepository`), `GradingRuleRepository.ts`.
- `src/application/parameters/` – `parameterDictionary`, `parameters` (כולל `saveBaseValues`, `checkIntegrity`), `gradingRules` (`overview`, `save` – כל חוקי הפרמטר נשמרים יחד; רק חוקי השיטה שנבחרה נשמרים).
- `src/ui/features/parameters/` – ספריית פרמטרים בהגדרות; לשוניות פרמטרים, מידת בסיס, חוקי דירוג; בדיקת שלמות.

אות כפולה – `VALIDATION_FAILED` עם `reason = duplicate_letter` ושמירה חוזרת עם `confirmDuplicateLetter` [BP §38.10]. מחיקת פרמטר בשלב 3 – מחיקה (עם חוקיו); מחיקה רכה לפרמטר שבגרסה – שלב 5.

**תלויות:** שלב 2. החלטות: D-15, D-16 – הוכרעו.

**בדיקות:** ולידציות domain (from לפני to, חפיפות, מעברים ידניים חסרים) ללא מסד; CRUD פרמטרים; אישור אות כפולה; בדיקת שלמות מחזירה רשימת חוסרים נכונה.

**תנאי סיום:** כל נתוני הקלט לחישוב ניתנים להזנה ולבדיקה.

## שלב 4 – מנוע חישוב וטבלת עבודה

**מטרה:** מנוע דירוג טהור ב-TypeScript, חישוב טבלת עבודה, כללי דריסה, עריכה ידנית.

**קבצים צפויים:** `src/domain/grading/engine.ts`, `src/domain/workingTable/{WorkingTableCell,overrideRules}.ts` (+ בדיקות יחידה); `0005_working_table.sql`; `WorkingTableRepository` + `SqliteWorkingTableRepository`; `src/application/workingTable/workingTableUseCases.ts` (`get`, `calculate` במצב `calculate` / `reset`, `calculateParameter`, `editCell`, `revertCell`); לשונית טבלת עבודה; כפתור "חישוב מחדש לפרמטר" בלשונית חוקי דירוג.

ערך ידני בתא – מספר, לא שלילי (כמו ערך בסיס). "הטבלה אינה מעודכנת" – כשיש פרמטר × מידה פעילים ללא תא. סימון "נערך ידנית" – אייקון וגופן נטוי, לא צבע (אפור / צהוב שמורים לתיקונים).

**תלויות:** שלב 3. החלטות: D-15, D-16, D-26 – הוכרעו. שדות התיקון בטבלת העבודה (`correction_type`, `correction_note`) ו-`last_version_id` מתווספים בשלב 5 יחד עם התיקונים והגרסאות (D-05).

**בדיקות:** כל בדיקות המנוע ב-`.claude/rules/testing.md` (Vitest, ללא מסד, בסביבת node ובסביבת דפדפן); כללי דריסה; שגיאה בפרמטר אחד אינה עוצרת אחרים; ה-use case רץ ב-UnitOfWork; AT-06 עד AT-13.

**תנאי סיום:** ערכי הדוגמאות מהמקור מתקבלים; עריכה ידנית נשמרת בחישוב רגיל ונדרסת באיפוס.

## שלב 5 – גרסאות ותיקונים

**מטרה:** יצירת Snapshot, צפייה, שינוי סטטוס; סימון תיקונים אפורים / צהובים.

**קבצים צפויים:** `0006_versions_corrections.sql` (עמודות תיקון בטבלת העבודה, `measurement_versions`, `version_values`, triggers); `src/domain/versions/{Version,buildSnapshot}.ts`, `src/domain/corrections/Correction.ts`, `src/domain/export/` (טבלת ייצוא, כתיבת `.xlsx` ו-PDF ב-TypeScript טהור, ללא חבילות); `VersionRepository` + מימוש SQLite (אין `CorrectionRepository` – D-04); use cases `versions.{list,get,create,update,export}`, `workingTable.{markCorrection,clearCorrection}`; `TauriExportService` (plugin dialog + פקודת `export_write_file`); לשוניות גרסאות ותיקונים; סימון תיקון בטבלת העבודה.

**תלויות:** שלב 4. החלטות (הוכרעו): D-04, D-05, D-11, D-14, D-24 (לא ב-MVP), D-27. חבילות: `@tauri-apps/plugin-dialog` ו-`tauri-plugin-dialog` 2.8.3.

**בדיקות:** `buildSnapshot` טהור; מספור; העתקה מלאה; טבלה חלקית נחסמת (D-27); ניקוי סימוני תיקון אחרי יצירת גרסה ושמירתם ב"אפס וחשב" (D-05); trigger חוסם עדכון ומחיקה; rollback בכשל; שינוי בדגם לא משנה גרסה; מחיקה קשה של פרמטר/מידה שבשימוש נחסמת; ייצוא – מבנה הקובץ, מידת בסיס בלבד לסמפל, צבעי תיקון; AT-14 עד AT-17.

**תנאי סיום:** גרסה קפואה מוכחת בבדיקות; תיקונים מוצגים בלשונית ומועתקים לגרסה הבאה.

## שלב 6 – דגמי אב ושכפולים

**מטרה:** ספריית דגמי אב, יצירה מדגם אב, שמירה כדגם אב, גרסת דגם אב, שכפול דגם, גלריה לבחירה.

**קבצים צפויים:** `0007_master_models.sql` (טבלאות דגמי אב; `models.source_master_model_id`, `source_model_id` עם triggers להתאמה ל-`source_type`; `model_parameters.source_*_parameter_id`); `src/domain/masterModels/MasterModel.ts`, `src/domain/models/copyStructure.ts` (העתקת פרמטרים וחוקים – טהור); `MasterModelRepository` + מימוש; use cases `models.create` עם מקור (`scratch` / `master` / `duplicate`), `models.describeSource`, `masterModels.{list,get,update,saveFromModel}` ("שמירה כדגם אב" – חדש או גרסה חדשה במשפחה); מסך ספריית דגמי אב וכרטיס דגם אב (קריאה בלבד – D-17), דיאלוג שמירה כדגם אב, שלב "מקור" באשף, גלריית דגמים (מציין מקום לתמונות עד שלב 7). העתקת קובץ Illustrator בשכפול – שלב 7.

**תלויות:** שלבים 3–5. החלטות (הוכרעו): D-17, D-18, D-30.

**בדיקות:** העתקה מלאה בכל כיוון; עצמאות; מזהים חדשים; UnitOfWork; משפחת גרסאות דגם אב; AT-03, AT-04.

**תנאי סיום:** שלושת מסלולי היצירה עובדים מהאשף.

## שלב 6ב – ייבוא טבלאות בסיס מ-Excel

**מטרה:** העלאת טבלת בסיס מ-Excel ופירוקה לפרמטרים ולחוקי דירוג, עם שמות פרמטר ברירת מחדל שניתנים לשינוי (D-02, יכולת שאינה במקור).

**היקף:** קריאת `.xlsx`; מסך תצוגה מקדימה – בחירת מידת בסיס, השיטה שזוהתה לכל פרמטר, סימון חריגות (מידה / אות כפולה, תא ריק, קפיצה שלילית או חריגה) ותיקון לפני שמירה; שמירה כדגם או כדגם אב. אין ייבוא שקט. ממצאי הדוגמאות – `07-open-decisions.md` D-02.

**החלטות (2026-11-10, בעלת המוצר):** הצעד הראשון בייבוא הוא בחירת היעד – דגם אב או דגם רגיל – וההמשך לפיו. פרמטרים מקבלים שם ברירת מחדל "פרמטר A"; מידת הבסיס נבחרת בתצוגה המקדימה; הנתונים נשמרים כפרמטרים, ערכי בסיס וחוקים (לא כגרסה). פירוט הכללים – BR-23.

**קבצים צפויים:** `src/domain/import/` (`unzip.ts` – קריאת ZIP ופענוח deflate ב-TypeScript טהור; `xlsxRead.ts` – תאי הגיליון הראשון; `baseTable.ts` – זיהוי מידות, אותיות, ערכים וחריגות; `deriveGrading.ts` – גזירת שיטת דירוג מהקפיצות); port `ImportService` + `TauriImportService` (plugin dialog `open` + פקודת `import_read_file`, `.xlsx` בלבד); capability `canImportFile`; use cases `baseTableImport.{readFile,save}`; מסך ייבוא (`/import`) – יעד, קובץ, תצוגה מקדימה, פרטי יעד; כניסה מהאשף ומספריית דגמי האב. אין migration – `source_type = 'historical_import'` קיים מ-0002/0004.

**תלויות:** שלב 6. החלטות: D-02 (חלקי – Excel), D-03 (לא נדרש: ללא AI). חבילות: אין.

**בדיקות:** פענוח deflate (stored, fixed, dynamic) ו-xlsx (shared strings, inline, מספרים, נוסחאות עם ערך שמור); זיהוי הטבלה בכל מבני הנתונים הפגומים מהדוגמאות; גזירה – קבוע, טווחים, ידני, ערך חסר; שחזור מדויק – חישוב מחדש נותן את ערכי הקובץ; שמירה כדגם וכדגם אב ב-transaction אחד, כולל rollback; מידות חדשות; ממשק.

**תנאי סיום:** קובץ Excel בתבנית הלקוחה נקלט לדגם או לדגם אב, וחישוב טבלת העבודה מחזיר את ערכי הקובץ.

## שלב 7 – קבצים, Illustrator, תמונות, PDF

**מטרה:** `FileReference`, תיקיית עבודה, תיקיית דגם, הוספת קבצים, פתיחת Illustrator ותיקייה דרך `ExternalApplicationService`, תמונת שער בגלריה.

**קבצים צפויים:** `0008_file_references.sql` (file_references, model_files; `models.folder_file_reference_id`); `src/domain/files/` (`FileReference`, ולידציית `storageKey`, סוג קובץ לפי סיומת); `FileReferenceRepository` + מימוש; `src/infrastructure/local/tauri/{TauriFileService,TauriExternalApplicationService,TauriDialogService,TauriAppSettingsService}.ts`; `src-tauri/src/workspace.rs` (פקודות דיסק מוגבלות לתיקיית העבודה) ו-`device_settings.rs`; use cases `files.{list,prepareNewModel,linkModelFolder,attach,open,openFolder,relink,unlink,setCover,coverImage}` (ללא יצירת תיקיות – D-09), `settings.{getDevice,chooseWorkspace}`; העתקת קובצי AI בשכפול (D-18); לשונית קבצים; הגדרות – תיקיית עבודה; תמונת שער בגלריה ובכרטיס. אשף הפעלה ראשונה – שלב 9 (יחד עם תיקיית הגיבויים והשחזור).

**תלויות:** שלב 6. החלטות (הוכרעו): D-09, D-18, D-38. חבילות: `tauri-plugin-opener` 2.7.2 (Rust בלבד).

**בדיקות:** ולידציית `storageKey` (דוחה נתיב מוחלט, אות כונן, `\`, `..`); slug בטוח ל-Windows; use cases עם `FileService` מדומה; קובץ חסר → `FILE_NOT_FOUND`; כפתור Illustrator מוצג רק כש-capability זמינה; הקובץ בדיסק לא נמחק בהסרת קישור; AT-18.

**תנאי סיום:** קובץ Illustrator נפתח מהתוכנה; תמונות שער מוצגות בגלריה; אין נתיב מוחלט בטבלה עסקית.

## שלב 8 – תשלומים, דיווחי זמן, תיקי מוצר

**מטרה:** חיובים, טיימר ודיווחי זמן, תיקי מוצר, Dashboard מלא. מחולק לשלושה חלקים (הוכרע 2026-11-15), כל אחד נבדק ונשמר בנפרד:

- **8א – תשלומים:** `0009_payments.sql`; `src/domain/payments/Payment.ts` (שלבים, סטטוסים, מטבע ש"ח / דולר, סכום באגורות / סנטים, "באיחור" מחושב – D-22); `PaymentRepository` + מימוש; use cases `payments.{list,get,create,update,markPaid,cancel,delete,attachDocument,openDocument,removeDocument}`; `ExternalApplicationService.openUrl` (פקודת `open_url`, http/https בלבד); `Clock.today()` – התאריך המקומי; מסך תשלומים, לשונית תשלומים, ספירות וסכומים ב-Dashboard.
- **8ב – דיווחי זמן:** `0010_time_entries.sql`; `src/domain/timeEntries/TimeEntry.ts`; `TimeEntryRepository` + מימוש; use cases `timeEntries.{list,active,start,stop,create,update,delete}`; טיימר יחיד (D-21), עריכה ידנית, סוגי עבודה (D-25); לשונית דיווחי זמן, כפתור טיימר בכותרת הדגם, טיימר פעיל וממתינים ב-Dashboard.
- **8ג – תיקי מוצר:** `0011_product_files.sql` (product_files, product_file_models, product_file_files); `src/domain/productFiles/ProductFile.ts`; `ProductFileRepository` + מימוש; use cases `productFiles.{list,get,create,update,delete,forModel,addModel,removeModel,moveModel,linkFolder,openFolder,attachFile,openFile,unlinkFile}`; תיק מוצר, דגמים בתיק (D-06), תיקייה וקובצי PDF מקושרים (D-09); מסך תיקי מוצר (פריט בתפריט), כרטיס תיק, לשונית תיק מוצר.

**תוספת (2026-11-30, D-43 – העתקת טבלה לתיק המוצר, משלים את שלב 5):** `src/domain/export/clipboard.ts` (SVG + HTML במבנה הייצוא); `ClipboardService` + `WebViewClipboardService` (ללא חבילה); capability `canCopyToClipboard`; use cases `versions.copyTable`, `workingTable.copyTable`; כפתורי "העתק לסמפל" / "העתק לייצור" ו-Ctrl+C בטבלת הגרסה ובטבלת העבודה.

**תוספת 8ב (2026-11-30, D-44 – שעות עבודה):** `TimeEntryRepository.totalsByModel` (סכום דיווחים שהסתיימו בטווח, לפי דגם ולקוחה); use case `timeEntries.totals`; בחירת תקופה ועמודת "שעות" ברשימת הלקוחות וברשימת הדגמים.

**תוספת 8א (2026-11-30, D-42 – חיוב חודשי):** `0013_monthly_billing.sql` (`clients.billing_type`, `payments.billing_month`); סוג חיוב בטופס הלקוחה; תשלומים בכרטיס הלקוחה; שדה ועמודת חודש בחיוב; הפניה ללקוחה בלשונית התשלומים של דגם של לקוחה חודשית.

**תלויות:** שלבים 1, 7. החלטות (הוכרעו): D-06, D-12, D-21, D-22, D-25, D-42. חבילות: אין.

**בדיקות:** FK מורכבים לחיוב; שולם מחייב תאריך; טיימר פעיל יחיד (לפי D-21) ושרידות לאחר הפעלה מחדש; חישוב משך עם `Clock` מדומה; קישור דגם לתיק; AT-19.

**תנאי סיום:** כל מסכי ה-MVP קיימים.

## שלב 9 – גיבוי, שחזור, מתקין, בדיקות מסירה

**מטרה:** גיבוי ושחזור מלאים, מתקין Windows, הרצת כל תרחישי הקבלה.

**חלוקה (2026-11-16):** 9א – גיבוי, שחזור, גיבוי לפני migration, אשף הפעלה ראשונה; 9ב – מתקין (NSIS, ללא חתימה – D-13), מסמך התקנה, מעבר על תרחישי הקבלה ורשימת בדיקה ידנית. החלטות (הוכרעו): D-08, D-10, D-13. חבילות: אין (SHA-256 בקוד שלנו; גיבוי ב-`VACUUM INTO`).

**9ב (בוצע 2026-11-16):** `bundle.targets = ["nsis"]`, `installMode = currentUser`, מתקין בעברית עם קובץ תרגום להודעות של Tauri (`src-tauri/installer/Hebrew.nsh`); NSIS 3.13 ו-`nsis_tauri_utils` הורדו בבנייה הראשונה מהמאגר הרשמי של Tauri (באישור – D-13). מסמך התקנה: `docs/08-installation.md`. AT-21: סיכום השחזור כולל ספירת לקוחות / דגמים / גרסאות. `06-acceptance-tests.md`: מיפוי תרחישים לבדיקות ורשימת בדיקה ידנית. נותר: בדיקה ידנית במחשב נקי.

**קבצים צפויים:** `0012_backup_history.sql` (המספור זז – שלב 8 הוסיף 0009–0011); `src-tauri/src/backup.rs`; `src/application/backup/` (use cases); `src/infrastructure/local/tauri/{TauriBackupService,TauriRestoreService}.ts`; פקודות Rust `create_backup`, `verify_backup`, `restore_backup`; מסך גיבוי ושחזור; גיבוי לפני migration; אשף הפעלה ראשונה – "שחזר מגיבוי"; הגדרות bundler; מסמך התקנה.

**תלויות:** כל השלבים. החלטות: D-08 (חוסמת), D-13, D-10.

**בדיקות:** use cases עם שירותים מדומים; בדיקות הגיבוי ב-`.claude/rules/testing.md`; שחזור עם `workspaceRoot` שונה; התקנה במכונה נקייה; AT-20 עד AT-22; מעבר מלא על `06-acceptance-tests.md`.

**תנאי סיום:** מתקין עובד במחשב נקי; גיבוי ממחשב אחד משוחזר במחשב אחר; כל תרחישי הקבלה שאינם תלויים בהחלטה פתוחה עוברים.

> הערה: אם השימוש בנתונים אמיתיים יתחיל לפני שלב 9, מומלץ להקדים את הגיבוי הידני של המסד – באישור בעלת המוצר.

## עתיד – מחוץ לתוכנית (לא לממש)

גרסת Web: הוספת `src/infrastructure/remote/http/` ו-`createRemoteServices()` ב-composition root, Backend ו-API נפרדים. תלוי ב-D-32 עד D-39 ו-D-41. לא נכלל בשלבים 0–9.
