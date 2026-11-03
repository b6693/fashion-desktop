//! Writes a version export (D-11) to the path the user chose in the "Save as" dialog.
//! The bytes are built in TypeScript; this only writes them. Only .pdf and .xlsx are accepted.

use serde::{Serialize, Serializer};
use std::path::Path;

#[derive(Debug, thiserror::Error)]
pub enum ExportError {
    #[error("unsupported export file type: {0}")]
    UnsupportedType(String),
    #[error("{0}")]
    Io(#[from] std::io::Error),
}

// Same shape as the database errors: { message } (src/infrastructure/local/tauri).
impl Serialize for ExportError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("ExportError", 1)?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

const ALLOWED: [&str; 2] = ["pdf", "xlsx"];

pub fn write_export(path: &Path, content: &[u8]) -> Result<(), ExportError> {
    let extension = path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
    if !ALLOWED.contains(&extension.as_str()) {
        return Err(ExportError::UnsupportedType(extension));
    }
    std::fs::write(path, content)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_pdf_and_xlsx_case_insensitive() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["a.pdf", "b.XLSX"] {
            let path = dir.path().join(name);
            write_export(&path, b"content").unwrap();
            assert_eq!(std::fs::read(&path).unwrap(), b"content");
        }
    }

    #[test]
    fn rejects_other_types_without_writing() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["c.exe", "d", "e.pdf.bat"] {
            let path = dir.path().join(name);
            assert!(matches!(write_export(&path, b"x"), Err(ExportError::UnsupportedType(_))));
            assert!(!path.exists());
        }
    }

    #[test]
    fn serializes_as_message() {
        let json = serde_json::to_value(ExportError::UnsupportedType("exe".into())).unwrap();
        assert_eq!(json, serde_json::json!({ "message": "unsupported export file type: exe" }));
    }
}
