# פרומפט 02 – התהליך הראשון (שלב 1)

```
משימה: שלב 1 בלבד לפי docs/05-implementation-plan.md – התהליך הראשון מקצה לקצה:
לקוחה → עונה → דגם → שמירה ב-SQLite → הצגה מחדש אחרי הפעלה מחדש של התוכנה.
אין לממש מידות, פרמטרים, חוקי דירוג, טבלת עבודה, קבצים, דגמי אב, שכפול או תשלומים.
אין ליצור API, Backend, התחברות או infrastructure/remote.

לפני שמתחילים:
1. ודא ששלב 0 הושלם: npm run lint ו-npm test עוברים.
2. קרא: CLAUDE.md, .claude/rules/* (במיוחד architecture.md), docs/02-ui-spec.md (מסכים 2, 3, 4, 5, 8.1),
   docs/03-data-model.md (§2–4), docs/04-business-rules.md (עקרונות יסוד, BR-01, BR-18),
   docs/06-acceptance-tests.md (AT-01, AT-02).
3. ההחלטות D-25, D-28, D-23, D-07 הוכרעו (docs/07-open-decisions.md):
   - D-25 → טבלאות model_types, model_categories (docs/03 §4א) עם ערכים התחלתיים; ניהול בהגדרות
     ו"הוסף חדש" מתוך טופס הדגם.
   - D-28 → UNIQUE שם לקוחה (NOCASE, אחרי trim); UNIQUE (season_id, model_number) כשמוזן;
     שינוי עונה בדגם – רק לעונה של אותה לקוחה.
   - D-23 → archived_at בדגם (ארכיון ושחזור); מחיקת דגם באישור – בשלב זה אין לו תלויים, והבדיקות
     לגרסאות / חיובים / דיווחי זמן יתווספו בשלבים 5 ו-8 באמצעות FK RESTRICT.
   - D-07 → אין audit log.

מה לבנות (לפי השכבות):
א. src/domain/{clients,seasons,models}/ – טיפוסי ישויות serializable (camelCase, UUID, IsoDateTime),
   ערכי enum, פונקציות ולידציה טהורות (שדות חובה, אורכים, end_date ≥ start_date).
ב. src/ports/repositories/ – ClientRepository, SeasonRepository, ModelRepository (ממשקים).
   הוסף אותם לטיפוס Repositories של UnitOfWork.
ג. src/application/{clients,seasons,models}/ – use cases: createClient, updateClient, setClientStatus,
   getClient, listClients (חיפוש וסינון), createSeason, updateSeason, listSeasonsByClient, createModel
   (מקור 'scratch' בלבד), updateModel, getModel, listModels (סינון לפי לקוחה / עונה / סטטוס / ארכיון),
   archiveModel, unarchiveModel, deleteModel, deleteClient / deleteSeason (רק ללא תלויים, אחרת
   CONFLICT – BR-18), ניהול model_types / model_categories (list, create, rename, reorder,
   setActive, delete כשאינו בשימוש). הוסף אותם לממשק UseCases.
   כל use case מחזיר Result<T, AppError>; זמן ו-UUID מ-Clock / IdGenerator.
ד. src/infrastructure/local/sqlite/:
   - migrations/0002_clients_seasons_models.sql: clients, seasons, model_types, model_categories
     (+ ערכים התחלתיים), models לפי docs/03, כולל CHECK, UNIQUE name COLLATE NOCASE בלקוחות,
     UNIQUE (client_id, name) בעונות, UNIQUE (id, client_id) בעונות ובדגמים,
     UNIQUE (season_id, model_number) WHERE model_number IS NOT NULL,
     FK מורכב (season_id, client_id) → seasons(id, client_id).
     ב-models בשלב זה בלבד: id, client_id, season_id, name, model_number, status, model_type_id,
     category_id, source_type (CHECK על הרשימה המלאה; ה-use case מאפשר רק 'scratch'), notes,
     archived_at, created_at, updated_at.
     עמודות שמפנות לטבלאות עתידיות (base_size_id, initial_size_set_id, source_*, folder_file_reference_id)
     לא נוספות עכשיו; תעד בראש הקובץ שהן יתווספו בשלבים 2, 6, 7. CHECK הזיווג source_type ↔ source_*
     יתווסף בשלב 6 ב-table-rebuild.
   - repositories/SqliteClientRepository.ts, SqliteSeasonRepository.ts, SqliteModelRepository.ts:
     SQL עם פרמטרים בלבד, מיפוי snake_case ↔ camelCase, המרת שגיאות SQLite (UNIQUE, FK) ל-AppError.
ה. src/infrastructure/local/tauri/createLocalServices.ts – חיבור ה-repositories וה-use cases החדשים.
   אין שינוי אחר בשכבת tauri.
ו. src/ui/:
   - routes.tsx: נתיבים ללקוחות, כרטיס לקוחה, עונה, רשימת דגמים, כרטיס דגם (לשונית כללי).
   - features/{clients,seasons,models}/ עם hooks שקוראים ל-useUseCases() בלבד.
   - מסכים: רשימת לקוחות + דיאלוג לקוחה חדשה; כרטיס לקוחה עם עונות; דיאלוג עונה; רשימת דגמים לעונה;
     טופס דגם חדש (מאפס, ללא שלבי מידות וקבצים; סוג וקטגוריה מרשימה + "הוסף חדש");
     כרטיס דגם – לשונית כללי, ארכיון / שחזור / מחיקה באישור; הגדרות – רשימות ערכים.
   - פירורי לחם: לקוחה › עונה › דגם. מצבי טעינה, ריק ושגיאה; הודעות בעברית לפי docs/02; RTL מלא.
   - Dashboard: ספירת לקוחות ודגמים פתוחים בלבד.

בדיקות (חובה):
- domain: ולידציות (שדה חובה, אורך, תאריכים) – ללא מסד.
- application: use cases מול repositories בזיכרון – יצירה, עדכון, CONFLICT במחיקה, עונה של לקוחה אחרת נדחית.
- infrastructure/local/sqlite (Vitest בסביבת node עם SqlExecutor של בדיקות):
  יצירה וקריאה; FK מורכב חוסם דגם עם עונה של לקוחה אחרת; UNIQUE שם עונה ללקוחה ושם זהה ללקוחה אחרת מתקבל;
  end_date < start_date נדחה; מחיקת לקוחה עם עונה נחסמת; נתונים נשמרים אחרי סגירת חיבור ופתיחתו
  על אותו קובץ; שם לקוחה כפול (כולל רישיות שונה) נחסם – D-28; מספר דגם כפול באותה עונה נחסם
  ובעונה אחרת מתקבל – D-28; העברת דגם לעונה של לקוחה אחרת נחסמת – D-28; ארכיון ושחזור – D-23;
  סוג דגם בשימוש אינו נמחק – D-25.
- ui: טופס לקוחה – שדה חובה והודעת שגיאה; כפתור שמירה מנוטרל בזמן שליחה; מצב ריק; מצב שגיאה
  (עם UseCases מדומה).
- npm run lint: אין import של infrastructure מ-ui, אין @tauri-apps מחוץ ל-tauri, אין SQL מחוץ ל-sqlite.
- בדיקה ידנית מתועדת: יצירת לקוחה, עונה ודגם → סגירת התוכנה → פתיחה → הנתונים מוצגים (AT-01, AT-02 בסיסי).

אסור:
- אין SQL ב-ui, domain, application, ports.
- אין import של @tauri-apps/* ואין invoke מחוץ ל-src/infrastructure/local/tauri.
- אין עריכת 0001_init.sql.
- אין מימוש של שלבים 2 ואילך, גם לא "הכנה".
- אין שינוי ב-docs/source. שינוי במודל הנתונים – עדכן קודם את docs/03 והסבר.

תנאי סיום:
- התהליך לקוחה → עונה → דגם עובד מהממשק ושורד הפעלה מחדש.
- lint וכל הבדיקות עוברים.

בסיום הצג: קבצים שנוצרו / שונו לפי שכבה, migration שנוסף, תוצאות בדיקות, תיעוד הבדיקה הידנית,
החלטות פתוחות שנתקלת בהן. עצור. אל תתחיל את שלב 2.
```
