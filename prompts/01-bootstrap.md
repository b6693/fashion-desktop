# פרומפט 01 – הקמת תשתית (שלב 0)

```
משימה: שלב 0 בלבד לפי docs/05-implementation-plan.md – תשתית Tauri 2 + React + TypeScript + SQLite
עם מבנה השכבות שמאפשר בעתיד גרסת Web. אין לממש ישות עסקית כלשהי.
אין ליצור API, Backend, התחברות, מסד בענן או src/infrastructure/remote.

לפני שמתחילים:
1. קרא: CLAUDE.md, .claude/rules/* (במיוחד architecture.md), docs/00-architecture.md,
   docs/03-data-model.md (§0, §25), docs/05 (שלב 0).
2. בדוק ב-docs/07-open-decisions.md את D-29 (שם ומזהה) ואת D-40 (מנגנון גשר SQLite).
   אם אין "החלטה סופית" – עצור ושאל. אל תמציא שם או מזהה.
3. בדוק את סביבת הפיתוח והצג דוח: Node.js, npm, Rust (rustup, cargo), MSVC Build Tools, WebView2.
   חסר רכיב – הצג הוראות ועצור. אל תתקין כלים גלובליים בלי אישור.
4. הצג רשימת חבילות מתוכננת עם גרסאות מדויקות (Tauri 2 CLI/API ו-plugins: log, dialog, opener, fs;
   React, TypeScript, Vite, Vitest, React Testing Library, ESLint; דרייבר SQLite לבדיקות node;
   בצד Rust – לפי D-40, למשל rusqlite עם bundled, serde, thiserror). המתן לאישור לפני התקנה.

מה לבנות:
א. מבנה התיקיות לפי docs/00-architecture.md §3:
   src/shared, src/domain, src/application, src/ports, src/infrastructure/local/sqlite,
   src/infrastructure/local/tauri, src/ui, src/main.tsx.
ב. אכיפת שכבות: eslint.config.js עם no-restricted-imports לכל תיקייה לפי .claude/rules/architecture.md §2:
   - @tauri-apps/* מותר רק ב-src/infrastructure/local/tauri.
   - src/ui אינו מייבא src/infrastructure.
   - domain/application/ports אינם מייבאים React, @tauri-apps/*, דרייבר SQLite.
   הוסף npm run lint.
ג. shared: Result, AppError { code, message, details? } (serializable), טיפוסי Uuid / IsoDateTime.
ד. ports (ממשקים בלבד): UnitOfWork, FileService, ExternalApplicationService, BackupService, RestoreService,
   ExportService, DialogService, AppSettingsService, Clock, IdGenerator, Logger, RuntimeCapabilities.
   מימוש בשלב 0 רק למה שנדרש: AppSettingsService (הגדרות מכשיר בקובץ device-settings.json),
   Logger, Clock, IdGenerator, RuntimeCapabilities. השאר – ממשקים בלבד.
ה. infrastructure/local/sqlite: ממשק SqlExecutor; connection.ts (PRAGMA foreign_keys, WAL, busy_timeout,
   synchronous); migrate.ts (user_version, migration ב-transaction, סירוב למסד חדש מהמוכר);
   SqliteUnitOfWork (mutex + BEGIN IMMEDIATE / COMMIT / ROLLBACK); migrations/0001_init.sql –
   application_settings בלבד (STRICT); testing/ – SqlExecutor לבדיקות node.
ו. infrastructure/local/tauri: TauriSqlExecutor (לפי D-40), TauriAppSettingsService, TauriLogger,
   capabilities.ts, createLocalServices() שמריץ migrations ומחזיר { useCases, capabilities }.
ז. src-tauri: הרכבת האפליקציה, plugins (log, dialog, opener, fs עם scope מוגבל), גשר SQLite לפי D-40.
   ללא לוגיקה עסקית וללא SQL עסקי.
ח. application: ממשק UseCases + use case getSystemInfo (גרסה, גרסת סכמה, נתיב מסד לתצוגה).
ט. ui: index.html עם <html dir="rtl" lang="he">; ServicesProvider; routes.tsx מרכזי;
   תפריט צד ימני עם פריטי הניווט מ-docs/02-ui-spec.md §0 (מסך "בקרוב" לכל פריט); i18n/he.ts;
   lib/errorMessages.ts; מסך "אודות" שמציג getSystemInfo. CSS עם logical properties בלבד.
י. main.tsx – composition root: createLocalServices() → ServicesProvider. המקום היחיד שבוחר מימוש.

בדיקות (חובה):
- Vitest (node): migrations מגיעים לגרסה 1; הרצה חוזרת אינה משנה; foreign_keys = 1;
  מסד עם user_version גבוה נדחה; SqliteUnitOfWork – rollback בחריגה, ריצה בטור של שתי קריאות מקבילות.
- אימות D-40 בסביבת Tauri: transaction עם כמה פקודות רץ על אותו חיבור, ו-ROLLBACK מבטל את כולן.
  תעד את התוצאה.
- Vitest (ui): המעטפת עם dir="rtl"; תפריט בעברית; מסך אודות עם UseCases מדומה.
- npm run lint עובר, ונכשל על import אסור לדוגמה (הדגם ותעד, ואל תשאיר את הקובץ).
- cargo test – אם נכתב קוד Rust שאינו טריוויאלי.

אסור:
- אין @tauri-apps/* מחוץ ל-src/infrastructure/local/tauri; אין invoke מחוץ לו.
- אין SQL מחוץ ל-src/infrastructure/local/sqlite (חריג מתועד: גיבוי/שחזור בשלב 9).
- אין טבלאות עסקיות, אין שינוי ב-docs/source, אין חבילות מעבר לרשימה שאושרה.
- אין API, Backend, authentication, tenant_id, סנכרון, infrastructure/remote.
- שינוי ארכיטקטורה – עדכן קודם את docs/00 ו-.claude/rules/architecture.md.

תנאי סיום:
- npm run tauri dev פותח חלון RTL בעברית; app.db נוצר; לוג נכתב; lint ובדיקות עוברים.

בסיום הצג: קבצים שנוצרו, חבילות וגרסאות, פקודות הרצה ובדיקה, תוצאות בדיקות (כולל אימות D-40),
החלטות פתוחות שנתקלת בהן. עצור. אל תתחיל את שלב 1.
```
