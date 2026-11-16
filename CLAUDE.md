# CLAUDE.md

## מטרת המערכת

תוכנת Windows מקומית למשתמשת אחת – מעצבת טכנית בתחום האופנה – לניהול לקוחות, עונות, דגמים, דגמי אב, מידות, פרמטרים, חוקי דירוג, טבלת עבודה, גרסאות, תיקונים, תיקי מוצר, תשלומים, דיווחי זמן וקבצי עבודה.
התוכנה מחליפה אפיון קודם שנכתב עבור Airtable + Make (ראו `docs/source/`). הלוגיקה העסקית נשמרת; התשתית מוחלפת.

ב-MVP: תוכנה מקומית בלבד. הארכיטקטורה מאפשרת בעתיד גרסת Web עם Backend ו-API, תוך שימוש חוזר בממשק React ובלוגיקה העסקית – בלי לממש זאת עכשיו.

## טכנולוגיות

- TypeScript – כל הלוגיקה העסקית (domain, application), כולל מנוע הדירוג.
- React – ממשק משתמש.
- Tauri 2 – מארח Windows, גישה למערכת הקבצים, פתיחת קבצים, דיאלוגים, גשר ל-SQLite. צד Rust מינימלי, ללא לוגיקה עסקית.
- SQLite – מקור האמת, קובץ מקומי.
- ללא שרת, ללא API, ללא דומיין, ללא התחברות, ללא מסד בענן, ללא ריבוי משתמשים, ללא Airtable / Make.
- אין אינטגרציה עם Google API, Paperless או שירות AI עד החלטה מפורשת.

## ארכיטקטורה (תקציר)

```
src/
  domain/                  ישויות וכללים עסקיים, מנוע דירוג (TypeScript טהור)
  application/             use cases (פעולות), UnitOfWork
  ports/                   ממשקים: repositories, שירותי מערכת, capabilities
  infrastructure/local/
    sqlite/                מימוש repositories + SQL + migrations
    tauri/                 adapters ל-Tauri (היחיד שמייבא @tauri-apps)
  ui/                      React: routes, מסכים, קומפוננטות
  shared/                  טיפוסים וכלים משותפים (Result, AppError, UUID, זמן)
  main.tsx                 composition root – בחירת מימוש במקום אחד
```

כללי תלות מחייבים: `.claude/rules/architecture.md`. פירוט מלא: `docs/00-architecture.md`.

## מסמכים

| קובץ | תוכן |
|---|---|
| `docs/source/*.pdf` | מסמכי המקור. **אסור לשנות.** |
| `docs/00-architecture.md` | ארכיטקטורה, שכבות, ports, מיקומי קבצים, גיבוי, שגיאות, לוגים, הכנה ל-Web |
| `docs/01-product-and-mvp.md` | מטרת המוצר, היקף MVP |
| `docs/02-ui-spec.md` | מסכים ולשוניות |
| `docs/03-data-model.md` | מודל נתונים SQLite |
| `docs/04-business-rules.md` | כללים עסקיים (BR-xx) |
| `docs/05-implementation-plan.md` | שלבי בנייה 0–9 |
| `docs/06-acceptance-tests.md` | תרחישי קבלה (AT-xx) |
| `docs/07-open-decisions.md` | החלטות פתוחות (D-xx) |
| `docs/08-installation.md` | התקנה, גיבוי ומעבר מחשב – למשתמשת |
| `prompts/` | פרומפטים לשלבי עבודה |

סימוני מקור במסמכים: `[SYS §n]` = system-spec, `[UX]` = ux-spec, `[BP §n]` = airtable-blueprint.

## כללי עבודה מחייבים

1. **שלב אחד בכל משימה.** לממש רק את השלב שהוגדר במשימה לפי `docs/05-implementation-plan.md`. לא להתחיל את השלב הבא.
2. לפני כתיבת קוד – לקרוא את סעיפי האפיון הרלוונטיים לשלב.
3. **אין שינוי ארכיטקטוני בלי לעדכן קודם את מסמכי האפיון** (`docs/00`–`docs/05`, `.claude/rules/architecture.md`) ולציין את השינוי בסיכום המשימה.
4. נושא שמופיע ב-`docs/07-open-decisions.md` ללא החלטה סופית – לא מחליטים לבד. עוצרים ושואלים.
5. לא לנחש מידע שחסר באפיון. חוסר – מוסיפים ל-`docs/07-open-decisions.md`.
6. לא לשנות את `docs/source/`.
7. לא להתקין חבילות שאינן נדרשות לשלב הנוכחי. כל חבילה חדשה – לציין בסיכום עם גרסה מדויקת.
8. כל שינוי קוד מלווה בבדיקות. משימה אינה מסתיימת כשבדיקות נכשלות.
9. בסיום כל משימה: רשימת קבצים שנוצרו/שונו, בדיקות שהורצו ותוצאתן, החלטות פתוחות שנתקלת בהן.

## כללי שכבות (תקציר – מחייב)

- `domain` ו-`application` – TypeScript טהור: לא מייבאים React, `@tauri-apps/*`, ספריית SQLite, `window`, Node.js APIs, ולא משתמשים בנתיבי Windows. רצים ונבדקים גם בדפדפן רגיל.
- `@tauri-apps/*` ו-`window.__TAURI__` – רק תחת `src/infrastructure/local/tauri/`.
- SQL – רק תחת `src/infrastructure/local/sqlite/`.
- `ui` מדבר רק עם `application` (use cases), `ports` (טיפוסים, capabilities) ו-`shared`. לא עם `infrastructure`.
- בחירת המימוש (מקומי / עתידי מרוחק) – רק ב-`src/main.tsx`.
- פעולות מקומיות (פתיחת Illustrator) מוצגות לפי capabilities של סביבת ההרצה.
- לא בונים עכשיו: API, Backend, התחברות, `tenant_id`, סנכרון ענן, `infrastructure/remote`.
- פירוט ואכיפה: `.claude/rules/architecture.md`.

## כללי שמירה על נתונים

- SQLite הוא מקור האמת היחיד לנתונים עסקיים.
- לא מוחקים נתוני משתמשת בלי אישור מפורש בממשק. ברירת המחדל היא ארכיון / השבתה (`docs/04-business-rules.md` BR-18).
- גרסאות (`measurement_versions`, `version_values`) הן Snapshot קפוא. לא מעדכנים ולא מוחקים ערכים שלהן.
- ערך שנערך ידנית אינו נדרס בחישוב רגיל (BR-10).
- התוכנה לא מוחקת, לא מעבירה ולא משנה קבצים בתיקיות העבודה של המשתמשת ללא פעולה מפורשת שלה.
- לפני migration ולפני שחזור – גיבוי אוטומטי של מסד הנתונים.
- UUID יציב לכל רשומה; זמנים ב-UTC (ISO-8601); אין הסתמכות על מזהה מספרי מקומי.
- קבצים מיוצגים כ-`FileReference` (`storageProvider`, `storageKey` יחסי). אין נתיב Windows מוחלט בלוגיקה העסקית או בטבלאות עסקיות.

## כללי SQLite

- שינוי מבנה רק באמצעות migration ממוספר. migration שכבר שוחרר אינו נערך.
- בכל חיבור: `PRAGMA foreign_keys = ON`, `journal_mode = WAL`, `busy_timeout`.
- פעולה שכותבת ליותר מטבלה אחת – בתוך transaction אחד (`UnitOfWork`).
- שאילתות עם פרמטרים בלבד. אין שרשור מחרוזות SQL.
- SQL רק ב-`src/infrastructure/local/sqlite/`.
- קובץ מסד הנתונים לא יישב בתיקייה מסונכרנת לענן.
- פירוט: `.claude/rules/database.md`.

## RTL ועברית

- `<html dir="rtl" lang="he">`. כל הממשק בעברית.
- CSS עם logical properties בלבד (`margin-inline-start` ולא `margin-left`).
- טקסטים לממשק מקובץ טקסטים מרכזי, לא מפוזרים בקומפוננטות.
- מספרים, אותיות פרמטר, שמות מידות ונתיבי קבצים – בבידוד כיווני (`<bdi>` / `dir="ltr"`).
- שמות קבצים, טבלאות, שדות, פונקציות ומשתנים – באנגלית.
- פירוט: `.claude/rules/frontend.md`.

## בדיקות

- מנוע הדירוג, יצירת גרסה, שכפול, כללי דריסה וגיבוי/שחזור – חובה בדיקות אוטומטיות.
- בדיקות domain ו-application רצות ב-Vitest ללא Tauri וללא SQLite (repositories מדומים).
- פירוט: `.claude/rules/testing.md`. תרחישי קבלה: `docs/06-acceptance-tests.md`.

## Future web compatibility

The application is initially a local single-user Tauri desktop application,
but its architecture must allow adding a hosted web version or remote API later.

Mandatory rules:

- React components must not access SQLite directly.
- React components must not call Tauri APIs directly.
- All database access must go through repository interfaces.
- All operating-system actions must go through platform service interfaces.
- Business logic must remain independent of Tauri, SQLite and React.
- Use dependency injection or adapter factories to select implementations.
- The local implementation will use SQLite and Tauri.
- A future web implementation may use HTTP API and a remote database.
- Do not place Tauri-specific code inside shared business logic.
