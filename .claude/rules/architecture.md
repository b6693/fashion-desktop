---
paths:
  - "src/**"
  - "src-tauri/**"
  - "docs/00-architecture.md"
---

# כללי ארכיטקטורה (מחייב)

המטרה: תוכנה מקומית ב-MVP (React + Tauri + SQLite), שבעתיד תוכל לעבוד מול Backend ו-API באותו ממשק React ובאותה לוגיקה עסקית, בלי לכתוב אותם מחדש. המעבר העתידי אינו אוטומטי ואינו ממומש עכשיו.
פירוט והסברים: `docs/00-architecture.md`.

## 1. שכבות

```
src/
  domain/                ישויות, value objects, כללים עסקיים, מנוע דירוג
  application/           use cases, UnitOfWork, DTOs של פעולות
  ports/                 ממשקים: repositories, שירותי מערכת, RuntimeCapabilities
  infrastructure/
    local/
      sqlite/            מימוש repositories ב-SQL, migrations, UnitOfWork מקומי
      tauri/             adapters ל-Tauri: SqlExecutor, FileService, Dialog, Backup...
  ui/                    React: routes, pages, components, hooks, i18n
  shared/                Result, AppError, Uuid, IsoDateTime, כלים טהורים
  main.tsx               composition root
src-tauri/               מארח Tauri: plugins ופקודות תשתית בלבד (אין לוגיקה עסקית)
```

בעתיד בלבד (לא ליצור עכשיו): `src/infrastructure/remote/http/`.

## 2. כללי תלות

| שכבה | מותר לייבא | אסור לייבא |
|---|---|---|
| `shared` | – | כל שכבה אחרת |
| `domain` | `shared` | `application`, `ports`, `infrastructure`, `ui`, React, `@tauri-apps/*`, ספריות SQLite |
| `ports` | `domain`, `shared` | `application`, `infrastructure`, `ui`, React, `@tauri-apps/*` |
| `application` | `domain`, `ports`, `shared` | `infrastructure`, `ui`, React, `@tauri-apps/*`, ספריות SQLite |
| `infrastructure/local/sqlite` | `domain`, `ports`, `application` (טיפוסי UnitOfWork), `shared` | `ui`, React, `@tauri-apps/*` |
| `infrastructure/local/tauri` | `@tauri-apps/*`, `ports`, `shared`, `infrastructure/local/sqlite`, `application` (רק `createLocalServices` – הרכבת `UseCases`) | `ui`, React |
| `ui` | `application`, `ports` (טיפוסים ו-capabilities בלבד), `domain` (טיפוסים ופונקציות תצוגה טהורות), `shared`, React | `infrastructure`, `@tauri-apps/*`, SQL |
| `main.tsx` | הכול | – |

- אכיפה: ESLint `no-restricted-imports` מוגדר לכל תיקייה + בדיקה ב-CI מקומי (`npm run lint`). הפרה = כישלון.
- אין מעגלי תלות בין שכבות.

## 3. לוגיקה עסקית ניידת

- כל הלוגיקה העסקית ב-TypeScript: מנוע הדירוג, כללי דריסה, יצירת גרסה, שכפול, ולידציות עסקיות.
- `domain` ו-`application` אינם משתמשים ב: React, `@tauri-apps/*`, ספריית / תוסף SQLite, `window`, `document`, `localStorage`, Node.js APIs (`fs`, `path`, `process`), נתיבי Windows, `\\`.
- זמן ו-UUID מוזרקים (`Clock`, `IdGenerator` ב-ports) – לבדיקות דטרמיניסטיות.
- domain ו-application ניתנים להרצה ולבדיקה ב-Vitest בסביבת `node` וגם בסביבת דפדפן (`jsdom`/browser), עם repositories מדומים בזיכרון.
- צד Rust (`src-tauri`) אינו מכיל לוגיקה עסקית ואינו מכיל SQL עסקי.

## 4. גישה לנתונים

- `ui` אינו מבצע שאילתות ואינו מכיר SQL. הוא קורא ל-use cases.
- repository interfaces ב-`src/ports/repositories/`: `ClientRepository`, `SeasonRepository`, `ModelRepository`, `ModelTypeRepository`, `ModelCategoryRepository`, `SizeRepository` (באותו קובץ: `SizeSetRepository`, `ModelSizeRepository`), `ParameterRepository` (באותו קובץ: `ParameterDictionaryRepository`), `GradingRuleRepository`, `WorkingTableRepository`, `VersionRepository`, `MasterModelRepository`, `ProductFileRepository`, `PaymentRepository`, `TimeEntryRepository`, `FileReferenceRepository`.
- `UnitOfWork` (ב-`ports`): `run(work: (repos) => Promise<T>): Promise<T>` – כל use case שכותב יותר מרשומה אחת רץ בתוכו.
- ב-MVP: מימוש ב-`infrastructure/local/sqlite`. בעתיד: מימוש ב-`infrastructure/remote/http`, ללא שינוי ב-`ui`, `application`, `domain`.
- repositories מקבלים ומחזירים ישויות domain / DTOs serializable – לא שורות SQL ולא אובייקטים של ספרייה.

## 5. שירותי מערכת

ממשקים ב-`src/ports/services/`:

| ממשק | אחריות | מימוש MVP |
|---|---|---|
| `FileService` | קיום קובץ, העתקה לתיקיית העבודה, יצירת תיקייה, תרגום `FileReference` למיקום פיזי | Tauri fs |
| `ExternalApplicationService` | פתיחת קובץ באפליקציה המשויכת (Illustrator), פתיחת תיקייה, פתיחת קישור http/https בדפדפן (חשבונית – D-12) | Tauri opener (צד Rust) |
| `BackupService` | יצירת גיבוי, אימות | Tauri + פקודת backup |
| `RestoreService` | אימות ושחזור | Tauri + פקודת restore |
| `ExportService` | שמירת קובץ ייצוא (D-11): חלון "שמירה בשם" וכתיבת הקובץ שנבחר | Tauri dialog + פקודת `export_write_file` |
| `ImportService` | בחירת קובץ Excel לייבוא וקריאת תוכנו (BR-23); הקובץ לא משתנה | Tauri dialog `open` + פקודת `import_read_file` |
| `ClipboardService` | העתקת טבלה ללוח של המערכת להדבקה בתיק המוצר (D-43): טקסט SVG (Illustrator) + HTML (Word / Excel) | לוח ה-WebView (`navigator.clipboard`), `WebViewClipboardService` |
| `DialogService` | בחירת קובץ / תיקייה, אישור מערכת | Tauri dialog |
| `AppSettingsService` | הגדרות מכשיר (תיקיית עבודה, תיקיית גיבויים) והגדרות תוכנה | קובץ הגדרות מקומי + SQLite |

- כל ממשק מצהיר אילו יכולות הוא מספק דרך `RuntimeCapabilities` (למשל `canOpenLocalFile`, `canPickLocalFolder`, `canBackupLocally`).
- מימוש עתידי לדפדפן יכול להחזיר יכולת `false`; ה-UI מסתיר את הפעולה.

## 6. הגבלת Tauri

- `import ... from '@tauri-apps/...'` – רק תחת `src/infrastructure/local/tauri/`.
- `invoke` – רק תחת `src/infrastructure/local/tauri/`. לעולם לא בקומפוננטות, hooks או use cases.
- `window.__TAURI__` / `__TAURI_INTERNALS__` – רק ב-adapter המקומי, ובמקום אחד לזיהוי סביבה.
- אין בדיקות "האם אני ב-Tauri" בתוך קומפוננטות. ה-UI שואל `RuntimeCapabilities`.
- בחירת מימוש – רק ב-`src/main.tsx` (composition root), שמזריק את התלויות ל-`ServicesProvider` של ה-UI.

## 7. הגבלת SQLite

- SQL – רק תחת `src/infrastructure/local/sqlite/` (repositories, migrations).
- אין SQL בקומפוננטות, ב-domain, ב-application, ב-ports.
- הגישה לדרייבר עוברת דרך ממשק `SqlExecutor` (מוגדר ב-`infrastructure/local/sqlite`, ממומש ב-`infrastructure/local/tauri`), כך שתיקיית sqlite לא מייבאת `@tauri-apps/*` וניתנת לבדיקה עם דרייבר SQLite אחר בסביבת node.
- שינוי מבנה – migrations בלבד. פעולות מורכבות – בתוך transaction. פירוט: `.claude/rules/database.md`.

## 8. תאימות נתונים עתידית

- UUID יציב לכל רשומה, נוצר ב-TypeScript (`IdGenerator`). אין הסתמכות על `rowid` או מספור מקומי.
- זמנים: ISO-8601 UTC עם `Z`. תאריכים בלבד: `YYYY-MM-DD`.
- כל מה שעובר בין שכבות – serializable (JSON): אין `Date`, `Map`, מחלקות עם מתודות, פונקציות או אובייקטי Tauri/SQLite בתוך ישויות ו-DTOs.
- שמות טבלאות ושדות באנגלית; שמות שדות ב-DTO הם camelCase של שם העמודה.
- שגיאות – `AppError { code, message, details? }` serializable, זהה בכל מימוש.

## 9. קבצים

- הלוגיקה העסקית מכירה רק `FileReference`:
  `id`, `storageProvider`, `storageKey`, `displayName`, `fileType`, `mimeType`, `sizeBytes?`, `createdAt`.
- MVP: `storageProvider = 'local'`; `storageKey` = נתיב יחסי לתיקיית העבודה עם `/` כמפריד. אין נתיב מוחלט, אין אות כונן.
- תרגום `storageKey` למיקום פיזי – רק ב-`FileService` המקומי, לפי תיקיית העבודה מ-`AppSettingsService`.
- עתיד: `storageProvider = 'remote'`, `storageKey` = מזהה באחסון ענן.
- פתיחת Illustrator – יכולת מקומית בלבד, דרך `ExternalApplicationService`.

## 10. מה לא לבצע עכשיו

- אין API, אין Backend, אין שרת HTTP פנימי.
- אין PostgreSQL / MySQL / מסד בענן.
- אין authentication, אין `tenant_id`, אין `user_id` בטבלאות.
- אין סנכרון ענן.
- אין `src/infrastructure/remote/` בפועל.
- אין הפשטות שאין להן שימוש ב-MVP מעבר למה שמוגדר כאן.
