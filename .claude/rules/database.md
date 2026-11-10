---
paths:
  - "src/infrastructure/local/sqlite/**"
  - "src-tauri/**/*.rs"
  - "docs/03-data-model.md"
---

# כללי מסד נתונים (SQLite)

מודל הנתונים המלא: `docs/03-data-model.md`. כללים עסקיים: `docs/04-business-rules.md`.

## SQLite כמקור האמת

- כל הנתונים העסקיים נשמרים ב-SQLite. אין מקור נתונים מקביל (קובצי JSON, localStorage) לנתונים עסקיים.
- קבצים (Illustrator, תמונות, PDF) אינם נשמרים כ-BLOB. במסד נשמר `file_references.storage_key` – נתיב יחסי לתיקיית העבודה, לעולם לא נתיב מוחלט.
- SQL רק תחת `src/infrastructure/local/sqlite/` (repositories, migrations). אין SQL ב-ui, domain, application, ports, וב-Rust (חריג: גיבוי/שחזור – `docs/00-architecture.md` §5.3).
- הגישה לדרייבר דרך `SqlExecutor`; repositories מחזירים ישויות serializable, לא שורות גולמיות.

## migrations בלבד לשינוי מבנה

- כל שינוי מבנה – קובץ SQL חדש ב-`src/infrastructure/local/sqlite/migrations/` במספור רציף: `0001_init.sql`, `0002_clients_seasons_models.sql` וכו'.
- גרסת הסכמה נשמרת ב-`PRAGMA user_version`.
- migration שכבר שוחרר אינו נערך. תיקון = migration חדש.
- כל migration רץ בתוך transaction. כישלון → rollback ועצירת הפעלת התוכנה עם הודעה ברורה.
- לפני הרצת migration על מסד קיים – גיבוי אוטומטי (`backup_history.kind = 'pre_migration'`).
- שינוי שאינו נתמך ב-`ALTER TABLE` (הוספת CHECK, שינוי FK) – בתבנית table-rebuild של SQLite: יצירת טבלה חדשה, העתקה, מחיקה, שינוי שם, `PRAGMA foreign_key_check`.
  - חריג מתועד: כלל התאמה בין עמודות שנוספו ב-`ADD COLUMN` לעמודה קיימת (`models.source_*` ↔ `source_type`, migration 0007) נאכף ב-triggers `BEFORE INSERT` / `BEFORE UPDATE` במקום CHECK, כדי לא לבנות מחדש טבלה מרכזית שיש בה נתונים ו-FK רבים (`docs/03-data-model.md` §4).
- תוכנה לא תפתח מסד שגרסת הסכמה שלו גבוהה מזו שהיא מכירה.

## foreign keys

- `PRAGMA foreign_keys = ON` בכל פתיחת חיבור. בדיקה אוטומטית מוודאת זאת.
- ברירת מחדל: `ON DELETE RESTRICT`.
- `ON DELETE CASCADE` רק לנתוני-בן שאין להם משמעות בלי ההורה (פריטי סט מידות, חוקי דירוג של פרמטר, ערכי טבלת עבודה, ערכי גרסה של גרסה).
- כאשר ישות-בן חייבת להתאים להורה משותף (דגם ועונה של אותה לקוחה) – FK מורכב (`FOREIGN KEY (season_id, client_id) REFERENCES seasons(id, client_id)`).

## transactions לפעולות מורכבות

- transaction = `UnitOfWork.run(...)` ב-use case; המימוש המקומי (`SqliteUnitOfWork`) מחזיק mutex ושולח `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` על חיבור יחיד (D-40).
- חובה transaction לכל פעולה שכותבת יותר מרשומה אחת: יצירת דגם מדגם אב, שכפול, שמירה כדגם אב, חישוב טבלת עבודה, יצירת גרסה, סימון תיקון, שחזור.
- יצירת גרסה: `BEGIN IMMEDIATE`, חישוב מספר גרסה, יצירת `measurement_versions`, העתקת כל `version_values`, `COMMIT`. כל כישלון → `ROLLBACK` מלא.
- פעולות מערכת קבצים אינן חלק מה-transaction. סדר: commit למסד ואז פעולת קבצים; כישלון בקבצים מדווח כאזהרה ואינו משאיר את המסד במצב חלקי.

## מזהה יציב לכל רשומה

- `id TEXT PRIMARY KEY` עם UUID שנוצר ב-TypeScript (`IdGenerator`).
- חריג: `application_settings` – מפתח טקסטואלי (`key`).
- אין שימוש ב-`rowid` כמזהה עסקי. אין חשיפת מזהה לפי סדר הכנסה.

## created_at ו-updated_at

- בכל טבלה: `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL`, ISO-8601 ב-UTC (`2026-10-18T09:30:00.000Z`).
- ה-repository מעדכן `updated_at` בכל עדכון. בטבלאות קפואות (`version_values`) – זהה ל-`created_at`.
- תאריכים ללא שעה (תאריך יעד לתשלום, תחילת עונה): `TEXT` בפורמט `YYYY-MM-DD`.

## אין למחוק מידע היסטורי שנמצא בשימוש בגרסה

- מידה שמופיעה ב-`version_values` אינה נמחקת – מסמנים `is_active = 0` [BP §15A].
- פרמטר שמופיע בגרסה אינו נמחק – מסמנים `removed_at` (מחיקה רכה).
- גרסה אינה נמחקת לעולם (D-23); trigger `BEFORE DELETE` חוסם.
- ה-FK מגרסה לישויות מקור הם `RESTRICT`, כך שהמסד עצמו חוסם מחיקה שגויה.

## גרסאות הן snapshots קפואים

- `version_values` שומרת עותק של הערכים (אות, שם פרמטר, שם מידה, סדר, ערך, סוג תיקון, הערת תיקון), לא הפניה בלבד [BP §22].
- trigger `BEFORE UPDATE` על `version_values` חוסם כל עדכון.
- ב-`measurement_versions` מותר לעדכן רק `status`, `notes` ושדות ייצוא.

## הגנה מפני כפילויות

- `UNIQUE` על צירופים שאסור שיחזרו: `name COLLATE NOCASE` בלקוחות ובטבלאות רשימות הערכים, `(season_id, model_number) WHERE model_number IS NOT NULL` בדגמים (D-28), `(client_id, name)` בעונות, `(size_type, label COLLATE NOCASE)` במידות, `name COLLATE NOCASE` בסטים של מידות, `(size_set_id, size_id)` ו-`(size_set_id, sort_order)` בפריטי סט, `(model_id, size_id)` במידות לדגם, `(model_parameter_id, model_size_id)` בטבלת העבודה, `(model_id, version_number)` בגרסאות, `(product_file_id, model_id)` בתיקי מוצר.
- אות פרמטר כפולה באותו דגם אינה נחסמת ב-DB: מותרת רק באישור מפורש של המשתמשת [BP §38.10]. הבדיקה ב-service.
- פעולות יצירה מהממשק מוגנות מלחיצה כפולה (כפתור מנוטרל + בדיקת UNIQUE).

## כללים נוספים

- שאילתות עם פרמטרים בלבד.
- סוגי enum נשמרים כקוד באנגלית עם `CHECK (... IN (...))`. התווית בעברית – ב-UI.
- טבלאות `STRICT`.
- קובץ המסד נמצא בתיקיית נתוני האפליקציה (`%APPDATA%`), לא בתיקייה מסונכרנת לענן.
