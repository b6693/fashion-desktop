//! Reads an Excel file chosen in the "Open" dialog for the base table import (BR-23).
//! Read only – the file is never changed. Only .xlsx, at most MAX_BYTES; parsing happens in TypeScript.

use serde::{Serialize, Serializer};
use std::path::Path;

/// A base table is a few kilobytes; anything far larger is not one.
pub const MAX_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum ImportError {
    #[error("unsupported import file type: {0}")]
    UnsupportedType(String),
    #[error("import file is too large: {0} bytes")]
    TooLarge(u64),
    #[error("{0}")]
    Io(#[from] std::io::Error),
}

// Same shape as the database errors: { message } (src/infrastructure/local/tauri).
impl Serialize for ImportError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("ImportError", 1)?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

pub fn read_import(path: &Path) -> Result<Vec<u8>, ImportError> {
    let extension = path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
    if extension != "xlsx" {
        return Err(ImportError::UnsupportedType(extension));
    }
    let size = std::fs::metadata(path)?.len();
    if size > MAX_BYTES {
        return Err(ImportError::TooLarge(size));
    }
    Ok(std::fs::read(path)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_xlsx_case_insensitive_and_leaves_it_unchanged() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("טבלה.XLSX");
        std::fs::write(&path, b"PK content").unwrap();
        assert_eq!(read_import(&path).unwrap(), b"PK content");
        assert_eq!(std::fs::read(&path).unwrap(), b"PK content");
    }

    #[test]
    fn rejects_other_types_and_missing_files() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["a.xls", "b.csv", "c", "d.xlsx.exe"] {
            let path = dir.path().join(name);
            std::fs::write(&path, b"x").unwrap();
            assert!(matches!(read_import(&path), Err(ImportError::UnsupportedType(_))));
        }
        assert!(matches!(read_import(&dir.path().join("missing.xlsx")), Err(ImportError::Io(_))));
    }

    #[test]
    fn rejects_a_huge_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("big.xlsx");
        let file = std::fs::File::create(&path).unwrap();
        file.set_len(MAX_BYTES + 1).unwrap();
        assert!(matches!(read_import(&path), Err(ImportError::TooLarge(_))));
    }

    #[test]
    fn serializes_as_message() {
        let json = serde_json::to_value(ImportError::UnsupportedType("csv".into())).unwrap();
        assert_eq!(json, serde_json::json!({ "message": "unsupported import file type: csv" }));
    }
}
