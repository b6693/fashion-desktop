//! Backups of the database (D-08, docs/00-architecture.md §11). A backup is a folder in the backup folder:
//! `app.db` (a consistent copy – VACUUM INTO) and `manifest.json` (schema version, SHA-256…). Times and names
//! come from TypeScript; no business SQL here – only PRAGMAs on the copy (§5.3 exception for backup / restore).

use crate::db::{Database, DbError};
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize, Serializer};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

pub const DB_FILE: &str = "app.db";
pub const MANIFEST_FILE: &str = "manifest.json";
/// Only folders made by the program are ever pruned (D-08: keep the last N).
pub const FOLDER_PREFIX: &str = "MiddaTova-";

#[derive(Debug, thiserror::Error)]
pub enum BackupError {
    #[error("backup folder not found")]
    FolderNotFound,
    #[error("invalid backup name: {0}")]
    InvalidName(String),
    #[error("a backup with this name already exists: {0}")]
    AlreadyExists(String),
    #[error("not a backup of this program: {0}")]
    NotABackup(String),
    #[error("the backup is damaged: {0}")]
    Damaged(String),
    #[error("the backup was made by a newer version (schema {0}, supported {1})")]
    TooNew(i64, i64),
    #[error("{0}")]
    Db(#[from] DbError),
    #[error("{0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Json(#[from] serde_json::Error),
}

impl Serialize for BackupError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let code = match self {
            BackupError::FolderNotFound => "BACKUP_FOLDER_NOT_FOUND",
            BackupError::NotABackup(_) | BackupError::InvalidName(_) => "BACKUP_NOT_A_BACKUP",
            BackupError::Damaged(_) => "BACKUP_DAMAGED",
            BackupError::TooNew(_, _) => "BACKUP_TOO_NEW",
            _ => "BACKUP_FAILED",
        };
        let mut state = serializer.serialize_struct("BackupError", 2)?;
        state.serialize_field("code", code)?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

/// What a backup is – written next to the copy, returned to TypeScript.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub format: u32,
    pub folder_name: String,
    pub app_version: String,
    pub schema_version: i64,
    pub created_at: String,
    pub kind: String,
    pub size_bytes: u64,
    pub sha256: String,
}

fn check_name(name: &str) -> Result<(), BackupError> {
    let ok = name.starts_with(FOLDER_PREFIX)
        && name.len() <= 100
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok { Ok(()) } else { Err(BackupError::InvalidName(name.to_string())) }
}

fn integrity_and_schema(file: &Path) -> Result<i64, BackupError> {
    let connection = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let result: String = connection.query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
    if result != "ok" {
        return Err(BackupError::Damaged(result));
    }
    Ok(connection.query_row("PRAGMA user_version", [], |row| row.get(0))?)
}

/// Creates `<dir>/<folder_name>/{app.db, manifest.json}`; a failed backup leaves no folder behind.
pub fn create(db: &Database, dir: &Path, folder_name: &str, kind: &str, app_version: &str, created_at: &str) -> Result<Manifest, BackupError> {
    check_name(folder_name)?;
    if !dir.is_dir() {
        return Err(BackupError::FolderNotFound);
    }
    let folder = dir.join(folder_name);
    if folder.exists() {
        return Err(BackupError::AlreadyExists(folder_name.to_string()));
    }
    std::fs::create_dir(&folder)?;
    let result = (|| {
        let file = folder.join(DB_FILE);
        db.copy_into(&file)?;
        let schema_version = integrity_and_schema(&file)?;
        let bytes = std::fs::read(&file)?;
        let manifest = Manifest {
            format: 1,
            folder_name: folder_name.to_string(),
            app_version: app_version.to_string(),
            schema_version,
            created_at: created_at.to_string(),
            kind: kind.to_string(),
            size_bytes: bytes.len() as u64,
            sha256: sha256_hex(&bytes),
        };
        std::fs::write(folder.join(MANIFEST_FILE), serde_json::to_vec_pretty(&manifest)?)?;
        Ok(manifest)
    })();
    if result.is_err() {
        let _ = std::fs::remove_dir_all(&folder);
    }
    result
}

/// Checks a backup folder: manifest, checksum, integrity and a schema the program knows.
pub fn verify(folder: &Path, supported_schema: i64) -> Result<Manifest, BackupError> {
    let manifest_path = folder.join(MANIFEST_FILE);
    let file = folder.join(DB_FILE);
    if !manifest_path.is_file() || !file.is_file() {
        return Err(BackupError::NotABackup(folder.display().to_string()));
    }
    let manifest: Manifest = serde_json::from_slice(&std::fs::read(&manifest_path)?).map_err(|_| BackupError::NotABackup(folder.display().to_string()))?;
    let bytes = std::fs::read(&file)?;
    if sha256_hex(&bytes) != manifest.sha256 {
        return Err(BackupError::Damaged("checksum does not match".into()));
    }
    let schema = integrity_and_schema(&file)?;
    if schema != manifest.schema_version {
        return Err(BackupError::Damaged("schema version does not match the manifest".into()));
    }
    if schema > supported_schema {
        return Err(BackupError::TooNew(schema, supported_schema));
    }
    Ok(manifest)
}

/// A verified backup with row counts for the restore summary (AT-21).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Verified {
    #[serde(flatten)]
    pub manifest: Manifest,
    pub counts: BTreeMap<String, i64>,
}

/// Counts rows of the given tables in the backup copy (read-only). The table names come from TypeScript, so
/// Rust knows no schema; a name that is not a plain identifier is refused, a missing table counts 0.
pub fn count_rows(folder: &Path, tables: &[String]) -> Result<BTreeMap<String, i64>, BackupError> {
    let connection = Connection::open_with_flags(folder.join(DB_FILE), OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    let mut counts = BTreeMap::new();
    for table in tables {
        if table.is_empty() || !table.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            return Err(BackupError::InvalidName(table.clone()));
        }
        let exists: i64 = connection.query_row("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1", [table], |row| row.get(0))?;
        let count = if exists == 0 { 0 } else { connection.query_row(&format!("SELECT COUNT(*) FROM \"{table}\""), [], |row| row.get(0))? };
        counts.insert(table.clone(), count);
    }
    Ok(counts)
}

/// `verify` plus the row counts of `tables`.
pub fn verify_with_counts(folder: &Path, supported_schema: i64, tables: &[String]) -> Result<Verified, BackupError> {
    let manifest = verify(folder, supported_schema)?;
    Ok(Verified { manifest, counts: count_rows(folder, tables)? })
}

/// Verifies again, then replaces the live database with the backup copy.
pub fn restore(db: &Database, folder: &Path, supported_schema: i64) -> Result<Manifest, BackupError> {
    let manifest = verify(folder, supported_schema)?;
    db.replace_from(&folder.join(DB_FILE))?;
    Ok(manifest)
}

/// D-08: keeps the newest `keep` backups made by the program (names sort by time); returns the removed names.
pub fn prune(dir: &Path, keep: usize) -> Result<Vec<String>, BackupError> {
    if !dir.is_dir() {
        return Err(BackupError::FolderNotFound);
    }
    let mut names: Vec<String> = std::fs::read_dir(dir)?
        .filter_map(Result::ok)
        .filter(|e| e.path().is_dir() && e.path().join(MANIFEST_FILE).is_file())
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| check_name(n).is_ok())
        .collect();
    names.sort();
    let excess = names.len().saturating_sub(keep);
    let removed: Vec<String> = names.into_iter().take(excess).collect();
    for name in &removed {
        std::fs::remove_dir_all(dir.join(name))?;
    }
    Ok(removed)
}

pub fn folder_of(path: &str) -> PathBuf {
    let path = PathBuf::from(path);
    // A manifest or app.db picked in the dialog stands for its folder.
    if path.is_file() {
        path.parent().map(Path::to_path_buf).unwrap_or(path)
    } else {
        path
    }
}

// ---- SHA-256 (FIPS 180-4) – a few lines instead of a new crate. ----

const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

pub fn sha256_hex(data: &[u8]) -> String {
    let mut h: [u32; 8] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    let mut message = data.to_vec();
    let bit_len = (data.len() as u64).wrapping_mul(8);
    message.push(0x80);
    while message.len() % 64 != 56 {
        message.push(0);
    }
    message.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in message.chunks(64) {
        let mut w = [0u32; 64];
        for (i, word) in chunk.chunks(4).enumerate() {
            w[i] = u32::from_be_bytes([word[0], word[1], word[2], word[3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ (!e & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        for (slot, value) in h.iter_mut().zip([a, b, c, d, e, f, g, hh]) {
            *slot = slot.wrapping_add(value);
        }
    }
    h.iter().map(|word| format!("{word:08x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn live() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::open(&dir.path().join("data").join("app.db")).unwrap();
        db.select("PRAGMA journal_mode = WAL", &[]).unwrap();
        db.execute_batch("CREATE TABLE t (id TEXT PRIMARY KEY, v TEXT) STRICT; PRAGMA user_version = 12;").unwrap();
        db.execute("INSERT INTO t VALUES ('a', 'אחת')", &[]).unwrap();
        (dir, db)
    }

    fn count(db: &Database) -> i64 {
        db.select("SELECT COUNT(*) AS c FROM t", &[]).unwrap()[0]["c"].as_i64().unwrap()
    }

    #[test]
    fn sha256_known_vectors() {
        assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(
            sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn backup_while_open_has_committed_data_and_verifies() {
        let (dir, db) = live();
        let target = dir.path().join("backups");
        std::fs::create_dir(&target).unwrap();
        let manifest = create(&db, &target, "MiddaTova-2026-11-16_081500", "manual", "0.1.0", "2026-11-16T06:15:00.000Z").unwrap();
        assert_eq!(manifest.schema_version, 12);
        assert_eq!(verify(&target.join("MiddaTova-2026-11-16_081500"), 12).unwrap(), manifest);
        assert!(matches!(create(&db, &target, "MiddaTova-2026-11-16_081500", "manual", "0.1.0", "x"), Err(BackupError::AlreadyExists(_))));
        assert!(matches!(create(&db, &target, "../evil", "manual", "0.1.0", "x"), Err(BackupError::InvalidName(_))));
        assert!(matches!(create(&db, &dir.path().join("missing"), "MiddaTova-1", "manual", "0.1.0", "x"), Err(BackupError::FolderNotFound)));
    }

    #[test]
    fn damaged_or_newer_backups_are_refused() {
        let (dir, db) = live();
        let target = dir.path().join("b");
        std::fs::create_dir(&target).unwrap();
        create(&db, &target, "MiddaTova-1", "manual", "0.1.0", "x").unwrap();
        let folder = target.join("MiddaTova-1");
        assert!(matches!(verify(&folder, 11), Err(BackupError::TooNew(12, 11))));
        let mut bytes = std::fs::read(folder.join(DB_FILE)).unwrap();
        let last = bytes.len() - 1;
        bytes[last] ^= 0xff;
        std::fs::write(folder.join(DB_FILE), bytes).unwrap();
        assert!(matches!(verify(&folder, 12), Err(BackupError::Damaged(_))));
        assert!(matches!(verify(dir.path(), 12), Err(BackupError::NotABackup(_))));
    }

    #[test]
    fn verified_backup_reports_row_counts_and_refuses_odd_table_names() {
        let (dir, db) = live();
        let target = dir.path().join("b");
        std::fs::create_dir(&target).unwrap();
        create(&db, &target, "MiddaTova-1", "manual", "0.1.0", "x").unwrap();
        let folder = target.join("MiddaTova-1");
        let verified = verify_with_counts(&folder, 12, &["t".to_string(), "missing".to_string()]).unwrap();
        assert_eq!(verified.counts.get("t"), Some(&1));
        assert_eq!(verified.counts.get("missing"), Some(&0));
        assert_eq!(serde_json::to_value(&verified).unwrap()["schemaVersion"], 12);
        assert!(matches!(count_rows(&folder, &["t; DROP TABLE t".to_string()]), Err(BackupError::InvalidName(_))));
    }

    #[test]
    fn restore_replaces_the_data_and_a_refused_restore_changes_nothing() {
        let (dir, db) = live();
        let target = dir.path().join("b");
        std::fs::create_dir(&target).unwrap();
        create(&db, &target, "MiddaTova-1", "manual", "0.1.0", "x").unwrap();
        db.execute("INSERT INTO t VALUES ('b', 'שתיים')", &[]).unwrap();
        assert_eq!(count(&db), 2);
        assert!(restore(&db, &target.join("MiddaTova-1"), 11).is_err());
        assert_eq!(count(&db), 2);
        restore(&db, &target.join("MiddaTova-1"), 12).unwrap();
        assert_eq!(count(&db), 1);
        db.execute("INSERT INTO t VALUES ('c', 'שלוש')", &[]).unwrap();
        assert_eq!(count(&db), 2);
    }

    #[test]
    fn prune_keeps_the_newest_backups_of_the_program_only() {
        let (dir, db) = live();
        let target = dir.path().join("b");
        std::fs::create_dir(&target).unwrap();
        for name in ["MiddaTova-2026-11-14_0800", "MiddaTova-2026-11-15_0800", "MiddaTova-2026-11-16_0800"] {
            create(&db, &target, name, "automatic", "0.1.0", "x").unwrap();
        }
        std::fs::create_dir(target.join("my photos")).unwrap();
        std::fs::create_dir(target.join("MiddaTova-no-manifest")).unwrap();
        assert_eq!(prune(&target, 2).unwrap(), vec!["MiddaTova-2026-11-14_0800".to_string()]);
        assert!(target.join("my photos").exists());
        assert!(target.join("MiddaTova-no-manifest").exists());
        assert!(target.join("MiddaTova-2026-11-16_0800").exists());
    }
}
