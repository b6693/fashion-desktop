# מערכת לניהול דגמים, טבלאות מידה ותיקי מוצר – גרסת Windows מקומית

## תיאור המערכת

תוכנת Windows מקומית למעצבת טכנית בתחום האופנה, עבור משתמשת אחת. התוכנה מרכזת את תהליך העבודה על דגמים:
לקוחה → עונה → דגם → פרמטרים ומידת בסיס → חוקי דירוג → טבלת עבודה → גרסאות → תיקונים לאחר מדגם → תיק מוצר,
לצד ניהול תשלומים, דיווחי זמן וקבצי עבודה (כולל פתיחת קובץ Illustrator מתוך התוכנה).

האפיון המקורי נכתב עבור Airtable + Make. פרויקט זה מתאים אותו לתוכנה מקומית:

| במקור | בתוכנה המקומית |
|---|---|
| Airtable Base | מסד SQLite מקומי |
| Airtable Interfaces | מסכי React |
| תרחישי Make | use cases ב-TypeScript המופעלים מכפתורים |
| Attachments / קישורי Google Drive | מערכת קבצים מקומית; תיקיית עבודה שיכולה להיות מסונכרנת ל-Google Drive / OneDrive |
| Google Sheets | ייצוא קובץ – פורמט טרם הוחלט (`docs/07-open-decisions.md`) |

## סטטוס הפרויקט

**שלבים 0–9 הושלמו.** תשתית (Tauri 2 + React + TypeScript + SQLite, גשר Rust – D-40); לקוחות, עונות, דגמים ורשימות ערכים; מידות, סטים, מידות לדגם ומידת בסיס; פרמטרים, ספריית פרמטרים, ערכי בסיס וחוקי דירוג; מנוע הדירוג וטבלת העבודה (חישוב, איפוס, עריכה ידנית); גרסאות קפואות, סימוני תיקון אפור / צהוב וייצוא גרסה ל-PDF ול-Excel; ספריית דגמי אב (שמירת דגם כדגם אב, גרסאות במשפחה), יצירת דגם מדגם אב, שכפול דגם וגלריית דגמים; ייבוא טבלת בסיס מ-Excel לדגם או לדגם אב; תיקיית עבודה, תיקיית דגם, קבצים, פתיחת Illustrator ותמונת שער.
שלב 8: תשלומים (מסך, לשונית בדגם, ספירות וסכומים ב-Dashboard); דיווחי זמן (טיימר יחיד, לשונית בדגם, Dashboard); תיקי מוצר (מסך, כרטיס תיק, לשונית בדגם, תיקייה וקבצים מקושרים).
שלב 9א: גיבוי ושחזור (ידני, אוטומטי בסגירה, לפני עדכון מבנה המסד), אשף הפעלה ראשונה.
שלב 9ב: מתקין NSIS למשתמשת הנוכחית, בעברית, ללא חתימה (D-13); מסמך התקנה `docs/08-installation.md`; מיפוי תרחישי הקבלה לבדיקות ורשימת בדיקה ידנית (`docs/06-acceptance-tests.md`).
נותר: בדיקה ידנית במחשב נקי; החלטות פתוחות D-01, D-02/D-03, D-18 (קבצים נוספים בשכפול).

## דרישות פיתוח

- Node.js 24 LTS (נבדק על 24.20.0)
- Rust stable (`x86_64-pc-windows-msvc`) דרך rustup
- Visual Studio Build Tools – "Desktop development with C++" (MSVC + Windows SDK)
- Microsoft Edge WebView2 Runtime

## פקודות

```
npm install                                        התקנת תלויות
npm run tauri dev                                  הרצת התוכנה
npm run lint                                       ESLint, כולל כללי השכבות
npm run typecheck                                  בדיקת טיפוסים
npm test                                           Vitest (node + jsdom)
npm run build                                      בניית ה-frontend
cargo test --manifest-path src-tauri/Cargo.toml    בדיקות גשר ה-SQLite
npm run tauri build -- --no-bundle                 בניית release ללא מתקין
npm run tauri build                                בניית המתקין: src-tauri/target/release/bundle/nsis/
```

מסד הנתונים: `%APPDATA%\com.middatova.app\data\app.db`. הגדרות המחשב (תיקיית עבודה, תיקיית גיבויים): `%APPDATA%\com.middatova.app\device-settings.json`. גיבויים לפני עדכון מבנה המסד: `%APPDATA%\com.middatova.app\backups`. לוגים: `%LOCALAPPDATA%\com.middatova.app\logs`.

## טכנולוגיות

- Tauri 2 (מארח Windows, צד Rust מינימלי)
- React + TypeScript (ממשק ולוגיקה עסקית בשכבות נפרדות)
- SQLite
- יעד: Windows 10/11, התקנה מקומית, ללא שרת וללא חיבור אינטרנט נדרש
- הארכיטקטורה מאפשרת בעתיד גרסת Web מול API (לא ממומש) – `docs/00-architecture.md` §15

## מבנה התיקיות

מצב נוכחי:

```
.
├── CLAUDE.md                     הנחיות עבודה ל-Claude Code
├── README.md
├── .claude/rules/                כללים מחייבים לפי תחום
│   ├── architecture.md
│   ├── frontend.md
│   ├── database.md
│   └── testing.md
├── docs/
│   ├── source/                   מסמכי המקור (PDF) – לקריאה בלבד
│   ├── 00-architecture.md
│   ├── 01-product-and-mvp.md
│   ├── 02-ui-spec.md
│   ├── 03-data-model.md
│   ├── 04-business-rules.md
│   ├── 05-implementation-plan.md
│   ├── 06-acceptance-tests.md
│   ├── 07-open-decisions.md
│   └── 08-installation.md        התקנה, גיבוי ומעבר מחשב (למשתמשת)
└── prompts/
    ├── 00-review-and-plan.md
    ├── 01-bootstrap.md
    └── 02-first-vertical-slice.md
```

קוד: `src/` (שכבות לפי `docs/00-architecture.md` §3) ו-`src-tauri/` (מארח Tauri וגשר SQLite).

## הוראות עבודה כלליות

1. `CLAUDE.md` ו-`.claude/rules/` מחייבים בכל משימה.
2. כל משימה מממשת שלב אחד בלבד מתוך `docs/05-implementation-plan.md`.
3. שינוי ארכיטקטוני או שינוי במודל הנתונים – מעדכנים קודם את מסמכי האפיון.
4. נושא פתוח (`docs/07-open-decisions.md`) מוכרע על ידי בעלת המוצר, ורק אז ממומש. ההחלטה נרשמת בשדה "החלטה סופית".
5. `docs/source/` אינו נערך. אם האפיון המותאם סוטה ממנו, הסטייה מתועדת במסמך המותאם.
6. כל שלב מסתיים כשהבדיקות האוטומטיות עוברות ותנאי הסיום של השלב מתקיימים.

## סדר מומלץ להתחלת הפיתוח

1. להריץ את `prompts/00-review-and-plan.md` – בדיקת עקביות המסמכים, ללא קוד.
2. להכריע בהחלטות הפתוחות המסומנות כחוסמות לשלבים 0–1 (`docs/07-open-decisions.md`, טבלת עדיפויות).
3. להריץ את `prompts/01-bootstrap.md` – שלב 0: תשתית Tauri + React + TypeScript + SQLite בלבד.
4. להריץ את `prompts/02-first-vertical-slice.md` – שלב 1: לקוחה → עונה → דגם → שמירה → הצגה לאחר הפעלה מחדש.
5. להמשיך לפי `docs/05-implementation-plan.md`, שלב אחד בכל משימה, ולבדוק כל שלב מול `docs/06-acceptance-tests.md`.
