# 03 – מודל נתונים (SQLite)

מודל רלציוני המבוסס על הישויות ב-[SYS] וב-[BP §4–23A]. המבנה **אינו העתקה** של Airtable: שדות Formula / Lookup / Rollup / Count מחושבים בשאילתות; קישורים דו-כיווניים הופכים ל-FK בצד אחד; טבלאות מקבילות מאוחדות כשאין הבדל עסקי.
כללים עסקיים: `04-business-rules.md`. כללי עבודה: `.claude/rules/database.md`. שכבות: `.claude/rules/architecture.md`.

ה-SQL שמממש מודל זה נמצא רק ב-`src/infrastructure/local/sqlite/` (repositories ו-migrations). ה-domain וה-application מכירים ישויות TypeScript serializable בשמות camelCase של העמודות (`client_id` → `clientId`), לא שורות SQL.

המודל נבנה כך שיוכל לעבור בעתיד למסד מרוחק בלי שינוי לוגי: UUID יציב, זמנים ב-UTC, שמות באנגלית, ללא נתיבי Windows מוחלטים בטבלאות עסקיות, ללא תלות ב-`rowid`. **אין** בשלב זה `tenant_id`, `user_id` או עמודות סנכרון (D-32, D-33).

זהו **מבנה היעד**. ה-migrations יוצרים אותו בהדרגה לפי `05-implementation-plan.md`; עמודה שמפנה לטבלה שתיווצר בשלב מאוחר מתווספת באותו שלב (`ALTER TABLE ADD COLUMN` או table-rebuild).

## 0. מוסכמות

| נושא | מוסכמה |
|---|---|
| מזהה | `id TEXT PRIMARY KEY` – UUID שנוצר ב-TypeScript (`IdGenerator`). חריג: `application_settings.key`. אין הסתמכות על `rowid` או מספור מקומי. |
| זמנים | `created_at`, `updated_at` – `TEXT NOT NULL`, ISO-8601 UTC עם `Z` (`Clock`). |
| קבצים | הפניה ל-`file_references` בלבד. אין עמודת נתיב מוחלט בטבלה עסקית. |
| תאריך בלבד | `TEXT` בפורמט `YYYY-MM-DD`. |
| בוליאני | `INTEGER NOT NULL DEFAULT 0 CHECK (x IN (0,1))`. |
| enum | `TEXT` + `CHECK (x IN (...))`, קוד באנגלית; תווית עברית ב-UI. |
| מידות (ערכים) | `REAL`, בדיוק מלא; עיגול ל-`0.01` (ללא אפסים מיותרים) בתצוגה ובייצוא בלבד; ס"מ בלבד (D-16). |
| כסף | `INTEGER` ביחידות משנה (אגורות) – `amount_minor`. מטבע: D-22. |
| טבלאות | `STRICT`. |
| שמות | עמודות `name` (לקוחה, עונה, דגם, רשימות ערכים): `CHECK` על אורך ועל `name = trim(name)` – ה-service מנקה רווחים, והמסד חוסם ערך שלא נוקה. |
| מחיקה | ברירת מחדל `ON DELETE RESTRICT`. `CASCADE` רק לנתוני-בן תלויים. |
| עדכון מפתח | מזהים אינם משתנים; `ON UPDATE` אינו נדרש. |
| סימון "(המלצה)" | אינו מופיע במקור; החלטת מימוש. |

עמודות `created_at`, `updated_at` קיימות בכל הטבלאות ואינן חוזרות בטבלאות שלהלן.

## 1. תרשים קשרים (מקוצר)

```
clients 1─* seasons 1─* models *─1 clients        (models.season_id+client_id → seasons)
model_types 1─* models, master_models; model_categories 1─* models, master_models
models 1─* model_sizes *─1 sizes
size_sets 1─* size_set_items *─1 sizes
models 1─* model_parameters 1─* range_grading_rules / manual_grading_rules
models 1─* working_table_values *─1 model_parameters, *─1 model_sizes
models 1─* measurement_versions 1─* version_values
models 1─* corrections
models 1─* model_files *─1 file_references
models *─0..1 file_references (תיקיית דגם); measurement_versions / payments *─0..1 file_references
master_models 1─* master_model_parameters 1─* master_range_grading_rules / master_manual_grading_rules
product_files 1─* product_file_models *─1 models
clients 1─* payments (*─0..1 seasons, *─0..1 models)
models 1─* time_entries
parameter_dictionary 0..1─* model_parameters / master_model_parameters
application_settings, backup_history (עצמאיות)
```

---

## 2. clients

**מטרה:** לקוחות – חברות / מותגים / יצרניות אופנה [SYS §6, BP §5].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| name | TEXT | כן | שם לקוחה |
| contact_name | TEXT | לא | איש קשר |
| phone | TEXT | לא | |
| email | TEXT | לא | |
| notes | TEXT | לא | |
| status | TEXT | כן | `active` / `inactive`, ברירת מחדל `active` |
| billing_type | TEXT | כן | `per_model` / `monthly`, ברירת מחדל `per_model` – סוג החיוב של הלקוחה (D-42; migration 0013) |

- **FK:** אין.
- **Indexes:** `status`.
- **Unique:** `name COLLATE NOCASE` (D-28). ה-service מבצע trim לפני שמירה ומחזיר שגיאת ולידציה בעברית על שם כפול.
- **מחיקה:** RESTRICT מצד seasons, models, payments, product_files. בפועל – `status = inactive` (BR-18).
- **עדכון:** כל השדות ניתנים לעריכה.
- **לא נשמר (מחושב):** עונות, דגמים, תשלומים משויכים, סך תשלומים פתוחים, מספר דגמים פתוחים [BP §5].

## 3. seasons

**מטרה:** עונות לכל לקוחה [SYS §7, BP §6].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| client_id | TEXT | כן | FK → clients |
| name | TEXT | כן | "חורף 2027" |
| code | TEXT | לא | `FW-27` |
| year | INTEGER | לא | |
| status | TEXT | כן | `active` / `ended` / `archived` |
| start_date | TEXT | לא | |
| end_date | TEXT | לא | `CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)` |

- **FK:** `client_id → clients(id) ON DELETE RESTRICT`.
- **Indexes:** `client_id`, `status`.
- **Unique:** `(client_id, name)`; `(id, client_id)` – יעד ל-FK מורכב מ-models, product_files, payments.
- **מחיקה:** RESTRICT מצד models, product_files, payments. בפועל – `archived`.
- **עדכון:** `client_id` אינו ניתן לשינוי לאחר שיש דגמים (service).
- **לא נשמר:** שם מלא (לקוחה + עונה), מספר דגמים [BP §6].

## 4. models

**מטרה:** הישות המרכזית – דגם אחד; כל פריט הוא דגם נפרד [SYS §8, BP §7].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| client_id | TEXT | כן | FK → clients |
| season_id | TEXT | כן | FK מורכב → seasons |
| name | TEXT | כן | |
| model_number | TEXT | לא | |
| status | TEXT | כן | `draft` / `in_progress` / `awaiting_sample` / `awaiting_corrections` / `approved` / `sent_to_production` / `completed` [SYS §9] |
| model_type_id | TEXT | כן | FK → model_types (D-25) |
| category_id | TEXT | לא | FK → model_categories (D-25) |
| source_type | TEXT | כן | `scratch` / `master` / `duplicate` / `historical_import` (ייבוא טבלת בסיס מ-Excel – D-02, BR-23) |
| source_master_model_id | TEXT | לא | FK → master_models |
| source_model_id | TEXT | לא | FK → models (שכפול) |
| initial_size_set_id | TEXT | לא | FK → size_sets; תבנית התחלתית בלבד [BP §7] |
| base_size_id | TEXT | לא* | FK → sizes. *חובה ביצירה משלב 2 ואילך, נאכף ב-service (D-20); NULL רק לדגמי פיתוח שנוצרו בשלב 1 |
| folder_file_reference_id | TEXT | לא | FK → file_references (`file_type = folder`) – תיקיית הדגם |
| notes | TEXT | לא | |
| archived_at | TEXT | לא | ארכיון נפרד מהסטטוס; NULL = לא בארכיון (D-23) |

- **CHECK:** `(source_type = 'master') = (source_master_model_id IS NOT NULL)`; `(source_type = 'duplicate') = (source_model_id IS NOT NULL)`; `source_model_id <> id`. העמודות `source_master_model_id`, `source_model_id` נוספות ב-`0007` ב-`ALTER TABLE ADD COLUMN`, וההתאמה נאכפת ב-triggers (`BEFORE INSERT` / `BEFORE UPDATE`) – בלי בנייה מחדש של טבלה שיש בה נתונים ו-FK רבים.
- **FK:** `client_id → clients RESTRICT`; `(season_id, client_id) → seasons(id, client_id) RESTRICT` – מבטיח שהעונה שייכת ללקוחה; `source_master_model_id → master_models RESTRICT`; `source_model_id → models RESTRICT`; `model_type_id → model_types RESTRICT`; `category_id → model_categories RESTRICT`; `initial_size_set_id → size_sets RESTRICT`; `base_size_id → sizes RESTRICT`; `folder_file_reference_id → file_references ON DELETE SET NULL`.
- **Indexes:** `client_id`, `season_id`, `status`, `updated_at`, `archived_at`, `model_type_id`, `category_id`, `source_master_model_id`, `source_model_id`.
- **Unique:** `(id, client_id)` – יעד ל-FK מורכב מ-payments; `(season_id, model_number) WHERE model_number IS NOT NULL` (D-28).
- **מחיקה (D-23):** מותרת רק כשאין לדגם גרסאות, חיובים, דיווחי זמן ושכפולים, בדיאלוג אישור; RESTRICT מצד measurement_versions, corrections, payments, time_entries, models (שכפולים), master_models (`created_from_model_id`) אוכף זאת במסד. נתוני-בן (model_sizes, פרמטרים, חוקים, טבלת עבודה, model_files) נמחקים ב-CASCADE; קבצים בדיסק אינם נמחקים. אחרת – `archived_at`.
- **עדכון:** `client_id`, `source_type`, `source_*` אינם ניתנים לשינוי. `season_id` ניתן לשינוי לעונה של אותה לקוחה בלבד (D-28; נאכף ב-FK המורכב). `base_size_id` חייב להיות מידה פעילה בדגם (service – BR-07, D-20).
- **לא נשמר:** סוג "תיק מוצר" (ראו product_file_models), שדות תפעול Make (`פעולה לביצוע`, `סטטוס פעולה`, `שגיאה אחרונה`), גרסה אחרונה, מספר פרמטרים, סך זמן עבודה – מחושבים. קישורי Drive ו-Attachments – ב-model_files.

## 4א. model_types, model_categories

**מטרה:** רשימות ערכים שהמשתמשת מנהלת בהגדרות – סוג דגם (סרפן / גולף / חצאית…) וקטגוריה (בייבי / ילדות / נערות…) [BP §7]; D-25. שתי טבלאות במבנה זהה.

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| name | TEXT | כן | שם לתצוגה |
| sort_order | INTEGER | כן | סדר ברשימה |
| is_active | INTEGER | כן | ברירת מחדל 1; ערך מושבת אינו מוצע בטופס אך נשאר מוצג בדגמים קיימים |

- **Unique:** `name COLLATE NOCASE` (אחרי trim ב-service).
- **Indexes:** `sort_order`.
- **מחיקה:** RESTRICT מצד models, master_models. ערך שבשימוש – `is_active = 0` בלבד; ערך שאינו בשימוש – מחיקה באישור.
- **עדכון:** שינוי שם חל על כל הדגמים המשויכים.
- **ערכים התחלתיים (migration):** model_types – סרפן, גולף, חצאית; model_categories – בייבי, ילדות, נערות. UUID קבועים ב-migration.

## 5. file_references

**מטרה:** ייצוג אחיד של קובץ או תיקייה, ללא תלות במיקום פיזי (`FileReference`, `00-architecture.md` §7.1). קבצים אינם נשמרים כ-BLOB. מחליף את שדות ה-URL וה-Attachment של [BP §7] ו-[SYS §12].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| storage_provider | TEXT | כן | `CHECK (storage_provider IN ('local'))` ב-MVP; `remote` יתווסף בעתיד ב-migration |
| storage_key | TEXT | כן | MVP: נתיב יחסי לתיקיית העבודה, מפריד `/`, ללא אות כונן וללא `..`. עתיד: מזהה באחסון מרוחק |
| display_name | TEXT | כן | שם לתצוגה |
| file_type | TEXT | כן | `illustrator` / `image` / `pdf` / `spreadsheet` / `folder` / `other` |
| mime_type | TEXT | לא | |
| size_bytes | INTEGER | לא | בעת הקישור |

- **CHECK:** `storage_key NOT LIKE '%:%'`, `storage_key NOT LIKE '/%'`, `storage_key NOT LIKE '%\%'` (אין נתיב מוחלט / מפריד Windows). ולידציה מלאה (`..`) ב-`FileService`.
- **Indexes:** `storage_key`.
- **Unique:** `(storage_provider, storage_key)`.
- **מחיקה:** רשומה שאין אליה הפניות ניתנת למחיקה; הקובץ הפיזי אינו נמחק.
- **עדכון:** `storage_key` מתעדכן ב"קשר מחדש" (בחירת קובץ שהועתק / הועבר בתוך תיקיית העבודה).

## 5א. model_files

**מטרה:** שיוך קבצים לדגם לפי תפקיד [SYS §12].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| model_id | TEXT | כן | FK → models |
| file_reference_id | TEXT | כן | FK → file_references |
| role | TEXT | כן | `illustrator_main` / `cover` / `pdf` / `inspiration` / `attachment` / `import_source`. שלב 7: נקבע לפי סוג הקובץ – `illustrator_main` לקובץ AI הראשון, `attachment` לשאר; `cover` בבחירת "תמונת שער" |
| notes | TEXT | לא | הערות לקבצים [SYS §12] |

- **FK:** `model_id → models ON DELETE CASCADE`; `file_reference_id → file_references RESTRICT`.
- **Indexes:** `model_id`, `(model_id, role)`.
- **Unique:** `(model_id, file_reference_id)`; חלקי: `(model_id) WHERE role = 'cover'` – תמונת שער אחת [SYS §12]; `(model_id) WHERE role = 'illustrator_main'` – קובץ ראשי אחד.
- **מחיקה:** "הסר קישור" מוחק את השיוך; הקובץ בדיסק נשאר.

## 6. sizes

**מטרה:** כל המידות האפשריות במערכת [BP §13].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| label | TEXT | כן | `3`, `10`, `XS` |
| sort_order | REAL | כן | סדר כללי; משמש לסידור ולהשוואת טווחים (D-15) |
| size_type | TEXT | כן | `numeric` / `letter` / `age` / `other`, ברירת מחדל `other` |
| is_active | INTEGER | כן | ברירת מחדל 1 |

- **CHECK:** `label` באורך 1–20 ו-`label = trim(label)`.
- **Indexes:** `sort_order`.
- **Unique:** `(size_type, label COLLATE NOCASE)` – `XS` ו-`xs` מאותו סוג הם אותה מידה (כמו D-28).
- **סדר:** ה-service ממספר מחדש `1..n` בכל הוספה / הזזה (מיקום נבחר בהוספה, חצים להזזה). הערך נשמר כ-`REAL` כדי לאפשר בעתיד הכנסה בין מידות בלי מספור מחדש.
- **מחיקה:** RESTRICT מצד size_set_items, model_sizes, חוקי דירוג, version_values, corrections, models, master_models. בפועל – `is_active = 0` [BP §15A]: "מחיקה" של מידה שבשימוש מושבתת אותה ומחזירה הודעה "המידה בשימוש ולכן הושבתה ולא נמחקה"; מידה שאינה בשימוש נמחקת.
- **השבתה:** מידה מושבתת אינה מוצעת להוספה לסט או לדגם; היא נשארת בסטים ובדגמים שכבר כוללים אותה.
- **עדכון:** `label` – אזהרה אם המידה מופיעה בגרסאות (הגרסאות שומרות עותק, אינן משתנות).

## 7. size_sets

**מטרה:** קבוצות מידות לשימוש כתבנית, כי לא כל המידות בטווח קיימות [BP §14].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| name | TEXT | כן | "בנות 3-12" |
| default_base_size_id | TEXT | לא | FK → sizes; חייבת להיות בסט (service) |
| notes | TEXT | לא | |
| is_active | INTEGER | כן | ברירת מחדל 1 (המלצה) |

- **CHECK:** `name` באורך 1–100 ו-`name = trim(name)`.
- **FK:** `default_base_size_id → sizes RESTRICT`.
- **Unique:** `name COLLATE NOCASE`.
- **מידת בסיס ברירת מחדל:** חייבת להיות אחת המידות בסט (service). לא ניתן להסיר אותה מהסט לפני שמחליפים או מנקים אותה (כמו D-20 בדגם).
- **מחיקה:** RESTRICT מצד models.initial_size_set_id, master_models. בפועל – `is_active = 0`: "מחיקה" של סט שבשימוש מושבתת אותו; סט שאינו בשימוש נמחק (פריטיו ב-CASCADE).
- **השבתה:** סט מושבת אינו מוצע באשף יצירת דגם.
- **עדכון:** שינוי הסט אינו משפיע על דגמים קיימים [BP §7, §15A].

## 8. size_set_items

**מטרה:** המידות בתוך סט וסדרן [BP §15].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| size_set_id | TEXT | כן | FK → size_sets |
| size_id | TEXT | כן | FK → sizes |
| sort_order | INTEGER | כן | סדר בסט |
| is_active | INTEGER | כן | ברירת מחדל 1 |

- **FK:** `size_set_id → size_sets ON DELETE CASCADE`; `size_id → sizes RESTRICT`.
- **Unique:** `(size_set_id, size_id)`, `(size_set_id, sort_order)`.
- **Indexes:** `size_id`.
- **מחיקה / עדכון:** חופשיים; אינם משפיעים על דגמים קיימים. הפריטים נשמרים יחד עם הסט: שמירת סט מחליפה את כל הפריטים שלו באותה transaction (אין הפניות לפריט בודד). מידה מושבתת שכבר בסט נשארת; מידה מושבתת חדשה אינה נוספת.
- **`is_active`:** קיים לפי [BP §15]; ב-MVP אינו מוצג בממשק (הסרת מידה מסט = מחיקת הפריט). יצירת דגם מסט לוקחת פריטים פעילים של מידות פעילות בלבד.

## 9. model_sizes

**מטרה:** רשימת המידות העצמאית של כל דגם [SYS §8, BP §15A].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| model_id | TEXT | כן | FK → models |
| size_id | TEXT | כן | FK → sizes |
| sort_order | INTEGER | כן | סדר בדגם; קובע את סדר החישוב [BP §34.1] |
| is_active | INTEGER | כן | ברירת מחדל 1 |
| source | TEXT | לא | `size_set` / `manual` / `historical_import` [BP §15A] |

- **CHECK:** `source IS NULL OR source IN ('size_set', 'manual', 'historical_import')`.
- **FK:** `model_id → models ON DELETE CASCADE`; `size_id → sizes RESTRICT`.
- **Indexes:** `(model_id, sort_order)`, `size_id`.
- **Unique:** `(model_id, size_id)`; `(id, model_id)` – יעד ל-FK מורכב מ-working_table_values.
- **מחיקה:** רק אם המידה לא הופיעה ב-version_values של הדגם; אחרת `is_active = 0` (BR-07). מחיקה מוחקת בשרשור את תאי טבלת העבודה של המידה.
- **עדכון:** `sort_order`, `is_active`. סדר רציף נשמר על ידי ה-service. מידת הבסיס של הדגם אינה ניתנת להשבתה לפני החלפתה (D-20).
- **השבתה (D-19):** `is_active = 0` אינו מוחק את תאי טבלת העבודה של המידה; הם נשמרים מוסתרים, אינם נכנסים לחישוב ולגרסה, וחוזרים עם ערכיהם (כולל ערכים ידניים) בהפעלה מחדש. חוקים ידניים של מעברים שבוטלו נשמרים ואינם משפיעים.

## 10. parameter_dictionary

**מטרה:** ספריית שמות פרמטרים נפוצים לאחידות; שימוש אופציונלי [SYS §14, BP §10].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| name | TEXT | כן | |
| description | TEXT | לא | |
| unit | TEXT | לא | ברירת מחדל `cm` (ס"מ) |
| category | TEXT | לא | אורך / רוחב / עומק… |
| is_active | INTEGER | כן | ברירת מחדל 1 |

- **Unique:** `name`.
- **מחיקה:** RESTRICT אם בשימוש; בפועל – `is_active = 0`.
- **עדכון:** שינוי שם אינו משנה שמות פרמטרים קיימים (השם מועתק לפרמטר).

## 11. model_parameters

**מטרה:** נקודות המדידה של דגם, כולל ערך בסיס ושיטת דירוג [SYS §13, §15–16; BP §12]. האות היא תווית בלבד; זהות הפרמטר היא הרשומה [SYS §13].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| model_id | TEXT | כן | FK → models |
| letter | TEXT | כן | `A`, `B`… |
| name | TEXT | כן | מועתק מהספרייה או חופשי (מחליף שם-מילון/שם-חופשי/שם-להצגה של BP) |
| dictionary_id | TEXT | לא | FK → parameter_dictionary |
| sort_order | INTEGER | כן | |
| source | TEXT | כן | `master` / `duplicate` / `manual` [BP §12]; `historical_import` – ייבוא מ-Excel (D-02, BR-23) |
| source_master_parameter_id | TEXT | לא | FK → master_model_parameters |
| source_model_parameter_id | TEXT | לא | FK → model_parameters |
| base_value | REAL | לא* | *נדרש לחישוב |
| grading_method | TEXT | לא* | `fixed` / `range` / `manual`; *נדרש לחישוב |
| fixed_increment | REAL | לא | בשימוש רק כש-`grading_method = fixed` |
| notes | TEXT | לא | |
| removed_at | TEXT | לא | מחיקה רכה לפרמטר שמופיע בגרסה (BR-19) |

- **FK:** `model_id → models ON DELETE CASCADE`; `dictionary_id → parameter_dictionary RESTRICT`; `source_master_parameter_id → master_model_parameters ON DELETE SET NULL`; `source_model_parameter_id → model_parameters ON DELETE SET NULL`.
- **Indexes:** `(model_id, sort_order)`.
- **Unique:** `(id, model_id)` – יעד ל-FK מורכב. **אין** UNIQUE על `(model_id, letter)`: אות כפולה מותרת באישור מפורש [BP §38.10].
- **מחיקה:** מחיקה קשה רק אם לא מופיע ב-version_values וב-corrections; אחרת `removed_at` (BR-19).
- **עדכון:** כל השדות פרט ל-`model_id` ו-`source*`.
- **לא נשמר:** "חסר ערך בסיס", "חסר חוק דרוג" – מחושבים בבדיקת תקינות.

## 12. master_models

**מטרה:** דגמי אב לשימוש חוזר. כל גרסה של דגם אב היא רשומה עצמאית; אין טבלת גרסאות נפרדת [BP §9].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| family_id | TEXT | כן | מזהה משותף לכל גרסאות אותו דגם אב (המלצה – במקור אין שדה מקשר) |
| previous_version_id | TEXT | לא | FK → master_models (המלצה) |
| name | TEXT | כן | |
| model_type_id | TEXT | כן | FK → model_types (D-25) |
| category_id | TEXT | לא | FK → model_categories (D-25) |
| version_number | INTEGER | כן | `CHECK (version_number >= 1)` |
| status | TEXT | כן | `draft` / `active` / `archived` |
| size_set_id | TEXT | כן | FK → size_sets [BP §9] |
| base_size_id | TEXT | כן | FK → sizes [BP §9] |
| created_from_model_id | TEXT | לא | FK → models – "נוצר מתוך דגם" |
| notes | TEXT | לא | |

- **FK:** כולם RESTRICT.
- **Indexes:** `family_id`, `status`, `model_type_id`.
- **Unique:** `(family_id, version_number)`.
- **מחיקה:** RESTRICT מצד models.source_master_model_id. בפועל – `archived`.
- **עדכון (D-17):** רק `name`, `status`, `notes`, `updated_at`. שאר השדות והפרמטרים קבועים; שינוי מבנה = רשומה חדשה באותה משפחה.

## 13. master_model_parameters

**מטרה:** פרמטרים של דגם אב; מועתקים ל-model_parameters ביצירת דגם [BP §11].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| master_model_id | TEXT | כן | FK → master_models |
| letter | TEXT | כן | |
| name | TEXT | כן | |
| dictionary_id | TEXT | לא | FK → parameter_dictionary |
| sort_order | INTEGER | כן | |
| base_value | REAL | לא | ברירת מחדל לדגם [BP §11] |
| grading_method | TEXT | לא* | `fixed` / `range` / `manual`; [BP §11] מגדיר חובה – נאכף ב-service בסטטוס `active` |
| fixed_increment | REAL | לא | |
| notes | TEXT | לא | |

- **FK:** `master_model_id → master_models ON DELETE CASCADE`; `dictionary_id → parameter_dictionary RESTRICT`.
- **Indexes:** `(master_model_id, sort_order)`.
- **מחיקה / עדכון (D-17):** אין – נכתבים רק ביצירת הרשומה של דגם האב.

## 14. range_grading_rules

**מטרה:** חוקי דירוג לפי טווח לפרמטר של דגם [SYS §16.2, BP §18].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| model_parameter_id | TEXT | כן | FK → model_parameters |
| from_size_id | TEXT | כן | FK → sizes – "ממידה" |
| to_size_id | TEXT | כן | FK → sizes – "עד מידה" |
| increment | REAL | כן | "שינוי" |
| sort_order | INTEGER | לא | |
| notes | TEXT | לא | |

- **CHECK:** `from_size_id <> to_size_id`. סדר `from < to` (לפי `sizes.sort_order`) וזיהוי חפיפות (אזהרה, לא חסימה) – service (D-15); גבול משותף אינו חפיפה.
- **FK:** `model_parameter_id → model_parameters ON DELETE CASCADE`; `from_size_id`, `to_size_id → sizes RESTRICT`.
- **Indexes:** `model_parameter_id`.
- **Unique:** `(model_parameter_id, from_size_id, to_size_id)`.
- **מחיקה / עדכון:** חופשיים (נתוני עבודה; גרסאות שומרות ערכים, לא חוקים).

## 15. manual_grading_rules

**מטרה:** קפיצה מוגדרת לכל מעבר בין מידות לפרמטר של דגם [SYS §16.3, BP §19].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| model_parameter_id | TEXT | כן | FK → model_parameters |
| from_size_id | TEXT | כן | FK → sizes – "ממידה" |
| to_size_id | TEXT | כן | FK → sizes – "למידה" |
| increment | REAL | כן | |
| sort_order | INTEGER | לא | |
| notes | TEXT | לא | |

- **CHECK / FK / Indexes / Unique / מחיקה:** כמו range_grading_rules.

## 16. master_range_grading_rules, master_manual_grading_rules

**מטרה:** אותם חוקים עבור פרמטרים של דגם אב [BP §16–17].
מבנה זהה לטבלאות 14–15, כאשר `model_parameter_id` מוחלף ב-`master_model_parameter_id → master_model_parameters ON DELETE CASCADE`.
(טבלאות נפרדות ולא FK פולימורפי – כך כל FK נאכף ומחיקה בשרשור פשוטה.)

## 17. working_table_values

**מטרה:** טבלת המידות הפעילה של הדגם; תא אחד לכל פרמטר × מידה [SYS §17, BP §20].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| model_id | TEXT | כן | FK → models |
| model_parameter_id | TEXT | כן | FK מורכב → model_parameters |
| model_size_id | TEXT | כן | FK מורכב → model_sizes |
| computed_value | REAL | לא | פלט מנוע הדירוג |
| final_value | REAL | כן | הערך הקובע |
| is_manually_edited | INTEGER | כן | ברירת מחדל 0 |
| correction_type | TEXT | לא | `factory_deviation` (אפור) / `professional_change` (צהוב) |
| correction_note | TEXT | לא | |
| calculated_at | TEXT | לא | |

- **FK:** `model_id → models ON DELETE CASCADE`; `(model_parameter_id, model_id) → model_parameters(id, model_id) ON DELETE CASCADE`; `(model_size_id, model_id) → model_sizes(id, model_id) ON DELETE CASCADE`.
- **Indexes:** `model_id`.
- **Unique:** `(model_parameter_id, model_size_id)`.
- **שלבים:** `correction_type`, `correction_note` מתווספים בשלב 5 (migration 0006); שאר העמודות – שלב 4. `last_version_id` [BP §20] הושמט – אין בו שימוש (D-04).
- **סימון תיקון (D-04, D-05):** נשמר רק כאן. סימון אינו משנה ערך; "חשב" ו"אפס וחשב" אינם נוגעים בסימון; יצירת גרסה מעתיקה את הסימונים ל-`version_values` ומנקה אותם כאן באותו transaction.
- **מחיקה:** נמחק בשרשור עם הפרמטר / מידת הדגם (נתוני עבודה בלבד).
- **עדכון:** לפי BR-10 (חישוב), BR-12 (עריכה ידנית), BR-14/15 (תיקונים).
- **לא נשמר:** אות, שם פרמטר, שם מידה, סדר – JOIN. צבע תיקון – נגזר מ-`correction_type`.

## 18. measurement_versions

**מטרה:** Snapshot של טבלת העבודה בנקודת זמן [SYS §18, BP §21].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| model_id | TEXT | כן | FK → models |
| version_number | INTEGER | כן | `>= 1`; קביעה: D-14 |
| status | TEXT | כן | `draft` / `sent_for_sample` / `awaiting_corrections` / `approved` / `sent_to_production` |
| notes | TEXT | לא | |
| base_size_id | TEXT | כן | FK → sizes; מידת הבסיס בעת היצירה |
| base_size_label | TEXT | כן | עותק |
| model_name_snapshot | TEXT | כן | עותק שם הדגם (המלצה; לייצוא) |

- **FK:** `model_id → models RESTRICT`; `base_size_id → sizes RESTRICT`.
- **ייצוא (D-11):** בשלב 5 הייצוא יוצר קובץ במיקום שהמשתמשת בוחרת ואינו נשמר במסד. קישור לקובץ המיוצא (`sample_export_file_id`, `production_export_file_id`, `last_exported_at`) – אפשרות לשלב 7, יחד עם `file_references`, ב-migration חדש.
- **מספר גרסה (D-14):** אוטומטי – המקסימום הקיים + 1.
- **Indexes:** `model_id`, `status`.
- **Unique:** `(model_id, version_number)`.
- **מחיקה:** לעולם לא (D-23). trigger `BEFORE DELETE` חוסם.
- **עדכון:** רק `status`, `notes`, `updated_at`; trigger `BEFORE UPDATE OF` על שאר העמודות חוסם.
- **הושמט מהמקור:** "נוצרה על ידי פעולה (ידני / Make)" – לא רלוונטי; "נוצרה מטבלת עבודה" – כל גרסה נוצרת מטבלת העבודה (ייבוא מ-Excel יוצר פרמטרים וחוקים, לא גרסה – D-02).

## 19. version_values

**מטרה:** ערכים קפואים של גרסה; תא אחד לכל פרמטר × מידה. עותק ולא הפניה, כדי שהגרסה תישאר היסטורית [BP §22].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| version_id | TEXT | כן | FK → measurement_versions |
| source_model_parameter_id | TEXT | כן | FK → model_parameters (קישור עזר) |
| letter_snapshot | TEXT | כן | אות בזמן יצירת הגרסה |
| parameter_name_snapshot | TEXT | כן | |
| parameter_sort_order | INTEGER | כן | |
| size_id | TEXT | כן | FK → sizes |
| size_label_snapshot | TEXT | כן | |
| size_sort_order | INTEGER | כן | |
| value | REAL | כן | הערך הסופי שהועתק |
| correction_type | TEXT | לא | עותק |
| correction_note | TEXT | לא | עותק |

- **FK:** `version_id → measurement_versions ON DELETE CASCADE`; `source_model_parameter_id → model_parameters RESTRICT` (חוסם מחיקה קשה של פרמטר שבשימוש – BR-19); `size_id → sizes RESTRICT`.
- **Indexes:** `version_id`, `source_model_parameter_id`, `size_id`.
- **Unique:** `(version_id, source_model_parameter_id, size_id)`.
- **מחיקה:** אין (הגרסה אינה נמחקת); trigger `BEFORE DELETE` חוסם.
- **עדכון:** אסור. trigger `BEFORE UPDATE ON version_values BEGIN SELECT RAISE(ABORT, 'version_values is immutable'); END`.
- **הושמט מהמקור:** `דגם` – נגזר דרך הגרסה; `צבע תיקון` – נגזר.

## 20. corrections – הושמט (D-04)

לפי D-04 אין טבלת תיקונים. סימון התיקון (`correction_type`, `correction_note`) נשמר בתא של `working_table_values` (§17) ומועתק ל-`version_values` (§19). ערך קודם וערך חדש אינם נשמרים; התיעוד הוא הגרסאות עצמן (השוואת גרסה לגרסה – D-24, שלב שני). המספור של הסעיפים הבאים נשמר.

## 21. product_files

**מטרה:** תיק מוצר – ישות מקשרת בלבד ב-MVP [SYS §21, BP §8].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| client_id | TEXT | כן | FK → clients |
| season_id | TEXT | כן | FK מורכב → seasons |
| name | TEXT | כן | |
| status | TEXT | כן | `draft` / `active` / `completed` / `archived` [BP §8] |
| notes | TEXT | לא | |
| folder_file_reference_id | TEXT | לא | FK → file_references (`file_type = folder`) – תיקייה קיימת מקושרת (D-06, D-09) |
| created_at, updated_at | TEXT | כן | |

- **FK:** `client_id → clients RESTRICT`; `(season_id, client_id) → seasons(id, client_id) RESTRICT`; `folder_file_reference_id → file_references ON DELETE SET NULL`.
- **Indexes:** `client_id`, `season_id`, `status`.
- **Unique:** `(season_id, name COLLATE NOCASE)`.
- **מחיקה:** מותרת כשאין דגמים מקושרים; אחרת `archived`.

## 22. product_file_models

**מטרה:** קישור דגמים לתיק מוצר.

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| product_file_id | TEXT | כן | FK → product_files |
| model_id | TEXT | כן | FK → models |
| sort_order | INTEGER | לא | סדר דגמים בתיק (הכנה ל-SYS §21 "סדר דגמים") |

- **FK:** `product_file_id → product_files ON DELETE CASCADE`; `model_id → models ON DELETE CASCADE`.
- **Indexes:** `model_id`.
- **Unique:** `(product_file_id, model_id)`; `UNIQUE(model_id)` – תיק אחד לדגם (D-06).

## 22א. product_file_files (שלב 8ג)

**מטרה:** קבצים (PDF) מקושרים לתיק מוצר (D-06, D-09).

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| product_file_id | TEXT | כן | FK → product_files ON DELETE CASCADE |
| file_reference_id | TEXT | כן | FK → file_references RESTRICT |
| created_at, updated_at | TEXT | כן | |

- **Unique:** `(product_file_id, file_reference_id)`. הסרת קישור – מחיקת השורה; הקובץ בדיסק נשאר.
- **מחיקה / עדכון:** הסרת קישור – מחיקה קשה. לקוחת הדגם = לקוחת התיק (service).

## 23. payments

**מטרה:** חיובים לפי לקוחה / עונה / דגם; מספר חיובים לדגם, כל חיוב רשומה עצמאית [SYS §22, BP §23]. חיוב חודשי של לקוחה – ללא דגם, עם `billing_month` (D-42).

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| client_id | TEXT | כן | FK → clients |
| season_id | TEXT | לא | FK מורכב → seasons |
| model_id | TEXT | לא | FK מורכב → models |
| billing_stage | TEXT | כן | `model_sample` / `corrections_done` / `final_delivery` / `other` (D-22) |
| billing_month | TEXT | לא | `YYYY-MM` – החודש שחיוב חודשי מכסה (D-42; migration 0013) |
| amount_minor | INTEGER | כן | אגורות / סנטים; `CHECK (amount_minor > 0)` |
| currency | TEXT | כן | `ILS` / `USD` (D-22), ברירת מחדל `ILS` |
| charge_date | TEXT | לא | |
| due_date | TEXT | לא | |
| paid_date | TEXT | לא | |
| status | TEXT | כן | `open` / `ready_to_bill` / `paid` / `overdue` / `cancelled` |
| accounting_doc_number | TEXT | לא | |
| accounting_doc_url | TEXT | לא | קישור חיצוני למסמך |
| accounting_doc_file_id | TEXT | לא | FK → file_references – קובץ מסמך בתיקיית העבודה |
| external_doc_id | TEXT | לא | הכנה ל-Paperless (D-12) |
| notes | TEXT | לא | |

- **CHECK:** `status <> 'paid' OR paid_date IS NOT NULL`; `due_date IS NULL OR charge_date IS NULL OR due_date >= charge_date`. `billing_month` – `NULL` או `YYYY-MM` עם חודש 01–12. "באיחור" מחושב בתצוגה (D-22) – אינו נשמר.
- **FK:** `client_id → clients RESTRICT`; `(season_id, client_id) → seasons(id, client_id) RESTRICT`; `(model_id, client_id) → models(id, client_id) RESTRICT` (FK מורכב אינו נאכף כשאחד הערכים NULL – מתאים לשדות האופציונליים); `accounting_doc_file_id → file_references ON DELETE SET NULL`.
- **Indexes:** `client_id`, `season_id`, `model_id`, `status`, `due_date`.
- **מחיקה:** מותרת באישור, או `cancelled` (המלצה: cancelled).
- **לא נשמר:** "שם תשלום" – מחושב.

## 24. time_entries

**מטרה:** דיווחי זמן עבודה לדגם [SYS §23, BP §23A].

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| model_id | TEXT | כן | FK → models |
| started_at | TEXT | כן | ISO-8601 UTC |
| ended_at | TEXT | לא | NULL = טיימר פעיל |
| duration_minutes | INTEGER | לא | נקבע בעצירה |
| work_type | TEXT | לא | `drafting` / `size_chart` / `grading` / `sample` / `corrections` / `product_file` / `other` (D-25) |
| note | TEXT | לא | |
| created_at, updated_at | TEXT | כן | |

- **CHECK:** `ended_at IS NULL OR ended_at >= started_at`; `(ended_at IS NULL) = (duration_minutes IS NULL)`.
- **FK:** `model_id → models RESTRICT`.
- **Indexes:** `model_id`, `started_at`.
- **Unique (חלקי, D-21 – גלובלי):** טיימר פעיל אחד במערכת – `CREATE UNIQUE INDEX ux_time_entries_active ON time_entries (ended_at IS NULL) WHERE ended_at IS NULL`.
- **הושמט מהמקור:** "סטטוס" (פעיל / הסתיים) – נגזר מ-`ended_at`; "תאריך" – נגזר מ-`started_at`.

## 25. application_settings

**מטרה:** הגדרות תוכנה **ניידות** – כאלה שנכונות גם אחרי שחזור במחשב אחר (דיוק תצוגה, גיבוי אוטומטי מופעל, תדירות התראת גיבוי).

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| key | TEXT | כן | PK, למשל `display.decimals`, `backup.auto_enabled` |
| value | TEXT | כן | JSON |

- **מחיקה / עדכון:** רק דרך `AppSettingsService`; מפתחות מוכרים מוגדרים בקוד.
- **לא נשמרים כאן:** הגדרות מכשיר – `workspaceRoot`, `backupDir` – נשמרות בקובץ `device-settings.json` בתיקיית נתוני האפליקציה (`00-architecture.md` §10), כי הן נתיבים מקומיים ושונות בין מחשבים. נתיב המסד – קבוע, נגזר מ-`app_data_dir`.

## 26. backup_history

**מטרה:** תיעוד גיבויים ושחזורים (`00-architecture.md` §10).

| שדה | סוג | חובה | הערות |
|---|---|---|---|
| id | TEXT | כן | PK |
| operation | TEXT | כן | `backup` / `restore` |
| kind | TEXT | כן | `manual` / `automatic` / `pre_restore` / `pre_migration` |
| status | TEXT | כן | `success` / `failed` |
| file_name | TEXT | לא | שם תיקיית הגיבוי בתוך `backupDir` (לא נתיב מוחלט) |
| includes_files | INTEGER | כן | תמיד 0 ב-MVP (D-08) |
| size_bytes | INTEGER | לא | |
| schema_version | INTEGER | כן | |
| app_version | TEXT | כן | |
| checksum_sha256 | TEXT | לא | |
| error_message | TEXT | לא | |
| started_at | TEXT | כן | |
| finished_at | TEXT | לא | |

- **Indexes:** `started_at`.
- **מחיקה:** אין (המלצה). רשומת שחזור נכתבת למסד המשוחזר לאחר השחזור.

---

## 27. טבלאות שאינן כלולות

- **היסטוריית שינויים (audit log)** – לא ב-MVP (D-07). ההיסטוריה: גרסאות, corrections, `created_at` / `updated_at`.
- **ייבוא** – טיוטת הייבוא מ-Excel נשמרת בזיכרון עד האישור, ללא טבלה; ייבוא מ-PDF אינו ב-MVP (D-02).
- **ייצוא** – D-11.
- **משתמשים, הרשאות, `tenant_id`, עמודות סנכרון** – לא ב-MVP; תלוי D-32, D-33, D-37.
