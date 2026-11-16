//! Thin, generic SQLite bridge (D-40, docs/00-architecture.md §5.1).
//!
//! One connection behind a mutex, so consecutive calls from TypeScript (BEGIN … COMMIT) run on the
//! same connection. No business SQL lives here: statements, PRAGMAs and migrations come from
//! `src/infrastructure/local/sqlite`.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use rusqlite::types::{Value, ValueRef};
use rusqlite::Connection;
use serde::{Serialize, Serializer};
use serde_json::{Map, Number, Value as Json};

#[derive(Debug, thiserror::Error)]
pub enum DbError {
    #[error("{0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("could not create the database folder: {0}")]
    Io(#[from] std::io::Error),
    #[error("unsupported parameter at index {0}: only null, boolean, number and string are allowed")]
    UnsupportedParameter(usize),
    #[error("unsupported column value in '{0}': BLOB values are not supported")]
    UnsupportedColumn(String),
    #[error("database connection is unavailable after an earlier failure")]
    Poisoned,
}

// Sent to TypeScript as { message } – TauriSqlExecutor turns it into an Error, then
// infrastructure/local/sqlite/errors.ts maps it to an AppError.
impl Serialize for DbError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("DbError", 1)?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteResult {
    pub rows_affected: usize,
}

pub type Row = Map<String, Json>;

pub struct Database {
    connection: Mutex<Connection>,
    path: PathBuf,
}

impl Database {
    /// Opens (or creates) the database file. PRAGMAs are applied by TypeScript (connection.ts).
    pub fn open(path: &Path) -> Result<Self, DbError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        Ok(Self { connection: Mutex::new(Connection::open(path)?), path: path.to_path_buf() })
    }

    fn lock(&self) -> Result<MutexGuard<'_, Connection>, DbError> {
        self.connection.lock().map_err(|_| DbError::Poisoned)
    }

    pub fn execute(&self, sql: &str, params: &[Json]) -> Result<ExecuteResult, DbError> {
        let values = to_sql_values(params)?;
        let connection = self.lock()?;
        let mut statement = connection.prepare(sql)?;
        let rows_affected = statement.execute(rusqlite::params_from_iter(values))?;
        Ok(ExecuteResult { rows_affected })
    }

    pub fn select(&self, sql: &str, params: &[Json]) -> Result<Vec<Row>, DbError> {
        let values = to_sql_values(params)?;
        let connection = self.lock()?;
        let mut statement = connection.prepare(sql)?;
        let columns: Vec<String> = statement.column_names().into_iter().map(String::from).collect();
        let mut rows = statement.query(rusqlite::params_from_iter(values))?;
        let mut result = Vec::new();
        while let Some(row) = rows.next()? {
            let mut object = Map::with_capacity(columns.len());
            for (index, name) in columns.iter().enumerate() {
                object.insert(name.clone(), to_json(row.get_ref(index)?, name)?);
            }
            result.push(object);
        }
        Ok(result)
    }

    /// Stage 9 (docs/00-architecture.md §11): a consistent copy of the live database, WAL included.
    pub fn copy_into(&self, target: &Path) -> Result<(), DbError> {
        let target = target.to_string_lossy().into_owned();
        self.lock()?.execute("VACUUM INTO ?1", [target])?;
        Ok(())
    }

    /// Stage 9 restore: closes the connection, puts `source` in place of the database file and reopens it.
    /// The file is copied next to the database first, so a failed copy leaves the current database as it was.
    pub fn replace_from(&self, source: &Path) -> Result<(), DbError> {
        let mut guard = self.lock()?;
        let staged = self.path.with_extension("db.restoring");
        std::fs::copy(source, &staged)?;
        let old = std::mem::replace(&mut *guard, Connection::open_in_memory()?);
        old.close().map_err(|(_, e)| DbError::Sqlite(e))?;
        for suffix in ["db-wal", "db-shm"] {
            let side = self.path.with_extension(suffix);
            if side.exists() {
                std::fs::remove_file(side)?;
            }
        }
        let replaced = std::fs::rename(&staged, &self.path);
        *guard = Connection::open(&self.path)?;
        replaced?;
        Ok(())
    }

    /// Several statements without parameters – used for migration files.
    pub fn execute_batch(&self, sql: &str) -> Result<(), DbError> {
        self.lock()?.execute_batch(sql)?;
        Ok(())
    }
}

fn to_sql_values(params: &[Json]) -> Result<Vec<Value>, DbError> {
    params
        .iter()
        .enumerate()
        .map(|(index, param)| match param {
            Json::Null => Ok(Value::Null),
            Json::Bool(flag) => Ok(Value::Integer(i64::from(*flag))),
            Json::Number(number) => number
                .as_i64()
                .map(Value::Integer)
                .or_else(|| number.as_f64().map(Value::Real))
                .ok_or(DbError::UnsupportedParameter(index)),
            Json::String(text) => Ok(Value::Text(text.clone())),
            Json::Array(_) | Json::Object(_) => Err(DbError::UnsupportedParameter(index)),
        })
        .collect()
}

fn to_json(value: ValueRef<'_>, column: &str) -> Result<Json, DbError> {
    Ok(match value {
        ValueRef::Null => Json::Null,
        ValueRef::Integer(integer) => Json::from(integer),
        ValueRef::Real(real) => Number::from_f64(real).map(Json::Number).unwrap_or(Json::Null),
        ValueRef::Text(bytes) => Json::String(String::from_utf8_lossy(bytes).into_owned()),
        ValueRef::Blob(_) => return Err(DbError::UnsupportedColumn(column.to_string())),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn open_temp() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().expect("temp dir");
        let db = Database::open(&dir.path().join("data").join("app.db")).expect("open");
        db.select("PRAGMA foreign_keys = ON", &[]).expect("pragma");
        db.execute_batch("CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER, r REAL, s TEXT) STRICT;")
            .expect("schema");
        (dir, db)
    }

    fn count(db: &Database) -> i64 {
        db.select("SELECT COUNT(*) AS c FROM t", &[]).unwrap()[0]["c"].as_i64().unwrap()
    }

    #[test]
    fn creates_parent_folder_and_round_trips_values() {
        let (_dir, db) = open_temp();
        let result = db
            .execute("INSERT INTO t (id, n, r, s) VALUES (?, ?, ?, ?)", &[json!("a"), json!(true), json!(1.5), json!("שלום")])
            .unwrap();
        assert_eq!(result, ExecuteResult { rows_affected: 1 });
        db.execute("INSERT INTO t (id, n, r, s) VALUES (?, ?, ?, ?)", &[json!("b"), json!(null), json!(null), json!(null)])
            .unwrap();

        let rows = db.select("SELECT id, n, r, s FROM t ORDER BY id", &[]).unwrap();
        assert_eq!(rows[0], json!({"id": "a", "n": 1, "r": 1.5, "s": "שלום"}).as_object().unwrap().clone());
        assert_eq!(rows[1]["n"], Json::Null);
    }

    #[test]
    fn transaction_spans_separate_calls_and_rolls_back() {
        let (_dir, db) = open_temp();
        db.execute("BEGIN IMMEDIATE", &[]).unwrap();
        db.execute("INSERT INTO t (id) VALUES (?)", &[json!("x")]).unwrap();
        db.execute("INSERT INTO t (id) VALUES (?)", &[json!("y")]).unwrap();
        assert_eq!(count(&db), 2, "uncommitted rows are visible on the same connection");
        db.execute("ROLLBACK", &[]).unwrap();
        assert_eq!(count(&db), 0);

        db.execute("BEGIN IMMEDIATE", &[]).unwrap();
        db.execute("INSERT INTO t (id) VALUES (?)", &[json!("z")]).unwrap();
        db.execute("COMMIT", &[]).unwrap();
        assert_eq!(count(&db), 1);
    }

    #[test]
    fn data_survives_reopening_the_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        {
            let db = Database::open(&path).unwrap();
            db.execute_batch("CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT) STRICT;").unwrap();
            db.execute("INSERT INTO kv VALUES (?, ?)", &[json!("key"), json!("kept")]).unwrap();
        }
        let reopened = Database::open(&path).unwrap();
        let rows = reopened.select("SELECT v FROM kv WHERE k = ?", &[json!("key")]).unwrap();
        assert_eq!(rows[0]["v"], json!("kept"));
    }

    #[test]
    fn reports_sqlite_errors_with_their_message() {
        let (_dir, db) = open_temp();
        db.execute("INSERT INTO t (id) VALUES (?)", &[json!("dup")]).unwrap();
        let error = db.execute("INSERT INTO t (id) VALUES (?)", &[json!("dup")]).unwrap_err();
        assert!(error.to_string().contains("UNIQUE constraint failed"), "{error}");
        assert_eq!(serde_json::to_value(&error).unwrap()["message"], json!(error.to_string()));
    }

    #[test]
    fn rejects_unsupported_parameters_and_blobs() {
        let (_dir, db) = open_temp();
        assert!(matches!(
            db.execute("INSERT INTO t (id) VALUES (?)", &[json!(["array"])]),
            Err(DbError::UnsupportedParameter(0))
        ));
        assert!(matches!(db.select("SELECT x'00' AS b", &[]), Err(DbError::UnsupportedColumn(_))));
    }

    #[test]
    fn pragmas_that_return_rows_work_through_select() {
        let (_dir, db) = open_temp();
        let mode = db.select("PRAGMA journal_mode = WAL", &[]).unwrap();
        assert_eq!(mode[0]["journal_mode"], json!("wal"));
        assert_eq!(db.select("PRAGMA foreign_keys", &[]).unwrap()[0]["foreign_keys"], json!(1));
    }
}
