//! Disk operations on the workspace folder (D-09, docs/00-architecture.md §7). Every command gets the
//! workspace root and a relative storage key, and refuses any path outside the root (`..`, absolute path,
//! drive letter, `\`). Nothing here deletes or moves a file; files are only copied in (D-09: no folders are made).

use serde::{Serialize, Serializer};
use std::path::{Component, Path, PathBuf};

/// Images shown as a cover are read whole; larger files are not shown.
pub const MAX_READ_BYTES: u64 = 25 * 1024 * 1024;
const READABLE: [&str; 5] = ["png", "jpg", "jpeg", "gif", "webp"];

#[derive(Debug, thiserror::Error)]
pub enum WorkspaceError {
    #[error("workspace folder not found")]
    RootNotFound,
    #[error("invalid storage key: {0}")]
    InvalidKey(String),
    #[error("file not found: {0}")]
    NotFound(String),
    #[error("not a readable image: {0}")]
    NotReadable(String),
    #[error("{0}")]
    Io(#[from] std::io::Error),
}

// Same shape as the other errors, plus a code the TypeScript side maps (FILE_NOT_FOUND...).
impl Serialize for WorkspaceError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let code = match self {
            WorkspaceError::RootNotFound => "WORKSPACE_NOT_FOUND",
            WorkspaceError::NotFound(_) => "FILE_NOT_FOUND",
            WorkspaceError::InvalidKey(_) => "FILE_INVALID_KEY",
            WorkspaceError::NotReadable(_) => "FILE_NOT_READABLE",
            WorkspaceError::Io(_) => "FILE_IO",
        };
        let mut state = serializer.serialize_struct("WorkspaceError", 2)?;
        state.serialize_field("code", code)?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

/// A file brought into the workspace: copied from outside, or linked in place when already inside.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImportedFile {
    pub storage_key: String,
    pub display_name: String,
    pub copied: bool,
    pub size_bytes: u64,
}

fn root_dir(root: &str) -> Result<PathBuf, WorkspaceError> {
    let path = PathBuf::from(root);
    if !path.is_absolute() || !path.is_dir() {
        return Err(WorkspaceError::RootNotFound);
    }
    Ok(path)
}

/// `a/b/c.ai` → `<root>\a\b\c.ai`. Only plain names separated by `/`.
pub fn resolve(root: &Path, key: &str) -> Result<PathBuf, WorkspaceError> {
    let invalid = || WorkspaceError::InvalidKey(key.to_string());
    if key.is_empty() || key.contains('\\') || key.contains(':') || key.starts_with('/') {
        return Err(invalid());
    }
    let mut path = root.to_path_buf();
    for part in key.split('/') {
        if part.is_empty() || part == "." || part == ".." {
            return Err(invalid());
        }
        let mut components = Path::new(part).components();
        match (components.next(), components.next()) {
            (Some(Component::Normal(_)), None) => path.push(part),
            _ => return Err(invalid()),
        }
    }
    Ok(path)
}

/// The storage key of a path inside the root, or None when it is outside.
pub fn relative_key(root: &Path, path: &Path) -> Option<String> {
    let root = std::fs::canonicalize(root).ok()?;
    let path = std::fs::canonicalize(path).ok()?;
    let rest = path.strip_prefix(&root).ok()?;
    let parts: Vec<String> = rest.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    if parts.is_empty() {
        return None;
    }
    Some(parts.join("/"))
}

/// `name.ai`, `name (2).ai`, `name (3).ai`… – the first one that does not exist in `folder`.
fn free_name(folder: &Path, file_name: &str) -> String {
    if !folder.join(file_name).exists() {
        return file_name.to_string();
    }
    let (stem, extension) = match file_name.rfind('.') {
        Some(dot) if dot > 0 => (&file_name[..dot], &file_name[dot..]),
        _ => (file_name, ""),
    };
    (2..)
        .map(|n| format!("{stem} ({n}){extension}"))
        .find(|candidate| !folder.join(candidate).exists())
        .unwrap_or_else(|| file_name.to_string())
}

pub fn exists(root: &str, key: &str) -> Result<bool, WorkspaceError> {
    Ok(resolve(&root_dir(root)?, key)?.exists())
}

/// The key of a folder or file chosen in a dialog, when it is inside the workspace.
pub fn key_of(root: &str, path: &str) -> Result<Option<String>, WorkspaceError> {
    Ok(relative_key(&root_dir(root)?, Path::new(path)))
}

/// D-09: a file inside the workspace is linked in place; a file outside is copied into `folder_key`.
pub fn import_file(root: &str, source: &str, folder_key: &str) -> Result<ImportedFile, WorkspaceError> {
    let root = root_dir(root)?;
    let source = Path::new(source);
    if !source.is_file() {
        return Err(WorkspaceError::NotFound(source.display().to_string()));
    }
    let size_bytes = std::fs::metadata(source)?.len();
    let display_name = source.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    if let Some(storage_key) = relative_key(&root, source) {
        return Ok(ImportedFile { storage_key, display_name, copied: false, size_bytes });
    }
    let folder = resolve(&root, folder_key)?;
    std::fs::create_dir_all(&folder)?;
    let name = free_name(&folder, &display_name);
    std::fs::copy(source, folder.join(&name))?;
    Ok(ImportedFile { storage_key: format!("{folder_key}/{name}"), display_name: name, copied: true, size_bytes })
}

/// D-18: copies a workspace file into another workspace folder; returns the new key.
pub fn copy_file(root: &str, key: &str, folder_key: &str) -> Result<ImportedFile, WorkspaceError> {
    let root = root_dir(root)?;
    let source = resolve(&root, key)?;
    if !source.is_file() {
        return Err(WorkspaceError::NotFound(key.to_string()));
    }
    let folder = resolve(&root, folder_key)?;
    std::fs::create_dir_all(&folder)?;
    let display_name = source.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let name = free_name(&folder, &display_name);
    let size_bytes = std::fs::copy(&source, folder.join(&name))?;
    Ok(ImportedFile { storage_key: format!("{folder_key}/{name}"), display_name: name, copied: true, size_bytes })
}

/// Cover images only.
pub fn read_image(root: &str, key: &str) -> Result<Vec<u8>, WorkspaceError> {
    let path = resolve(&root_dir(root)?, key)?;
    let extension = path.extension().and_then(|e| e.to_str()).map(str::to_ascii_lowercase).unwrap_or_default();
    if !READABLE.contains(&extension.as_str()) {
        return Err(WorkspaceError::NotReadable(key.to_string()));
    }
    if !path.is_file() {
        return Err(WorkspaceError::NotFound(key.to_string()));
    }
    if std::fs::metadata(&path)?.len() > MAX_READ_BYTES {
        return Err(WorkspaceError::NotReadable(key.to_string()));
    }
    Ok(std::fs::read(path)?)
}

/// D-12: only web links are opened – no file:, no programs.
pub fn is_web_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    (lower.starts_with("https://") || lower.starts_with("http://")) && !url.chars().any(char::is_whitespace) && url.len() <= 2000
}

/// The path to hand to the opener after checking it exists.
pub fn existing_path(root: &str, key: &str) -> Result<PathBuf, WorkspaceError> {
    let path = resolve(&root_dir(root)?, key)?;
    if !path.exists() {
        return Err(WorkspaceError::NotFound(key.to_string()));
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn root() -> (tempfile::TempDir, String) {
        let dir = tempfile::tempdir().unwrap();
        let text = dir.path().to_string_lossy().into_owned();
        (dir, text)
    }

    #[test]
    fn rejects_keys_that_leave_the_workspace() {
        let (_dir, root) = root();
        for key in ["", "../x", "a/../../x", "/a", "C:/x", "c:x", "a\\b", "a//b", "./a", "a/."] {
            assert!(matches!(exists(&root, key), Err(WorkspaceError::InvalidKey(_))), "{key}");
        }
        assert!(matches!(exists("relative", "a"), Err(WorkspaceError::RootNotFound)));
    }

    #[test]
    fn finds_nested_hebrew_paths() {
        let (dir, root) = root();
        std::fs::create_dir_all(dir.path().join("ארנסטר").join("קיץ 27 רוזס")).unwrap();
        assert!(exists(&root, "ארנסטר/קיץ 27 רוזס").unwrap());
        assert!(!exists(&root, "ארנסטר/חורף").unwrap());
    }

    #[test]
    fn copies_an_outside_file_and_keeps_the_original() {
        let (dir, root) = root();
        let outside = tempfile::tempdir().unwrap();
        let source = outside.path().join("main.ai");
        std::fs::write(&source, b"ai").unwrap();
        let first = import_file(&root, &source.to_string_lossy(), "m").unwrap();
        let second = import_file(&root, &source.to_string_lossy(), "m").unwrap();
        assert_eq!(first, ImportedFile { storage_key: "m/main.ai".into(), display_name: "main.ai".into(), copied: true, size_bytes: 2 });
        assert_eq!(second.storage_key, "m/main (2).ai");
        assert!(source.exists());
        assert_eq!(std::fs::read(dir.path().join("m").join("main.ai")).unwrap(), b"ai");
    }

    #[test]
    fn links_a_file_already_inside_in_place() {
        let (dir, root) = root();
        std::fs::create_dir_all(dir.path().join("a")).unwrap();
        let inside = dir.path().join("a").join("x.pdf");
        std::fs::write(&inside, b"pdf").unwrap();
        let file = import_file(&root, &inside.to_string_lossy(), "m").unwrap();
        assert_eq!(file.storage_key, "a/x.pdf");
        assert!(!file.copied);
        assert!(!dir.path().join("m").exists());
        assert_eq!(key_of(&root, &dir.path().join("a").to_string_lossy()).unwrap(), Some("a".into()));
        assert_eq!(key_of(&root, &std::env::temp_dir().to_string_lossy()).unwrap(), None);
    }

    #[test]
    fn copies_inside_the_workspace_and_reads_images_only() {
        let (dir, root) = root();
        std::fs::create_dir_all(dir.path().join("src")).unwrap();
        std::fs::write(dir.path().join("src").join("a.ai"), b"x").unwrap();
        std::fs::write(dir.path().join("src").join("c.png"), b"png").unwrap();
        assert_eq!(copy_file(&root, "src/a.ai", "dst").unwrap().storage_key, "dst/a.ai");
        assert!(dir.path().join("src").join("a.ai").exists());
        assert_eq!(read_image(&root, "src/c.png").unwrap(), b"png");
        assert!(matches!(read_image(&root, "src/a.ai"), Err(WorkspaceError::NotReadable(_))));
        assert!(matches!(read_image(&root, "src/missing.png"), Err(WorkspaceError::NotFound(_))));
        assert!(matches!(existing_path(&root, "nope"), Err(WorkspaceError::NotFound(_))));
    }

    #[test]
    fn opens_web_links_only() {
        assert!(is_web_url("https://example.com/invoice/12"));
        assert!(is_web_url("HTTP://a.b"));
        for url in ["file:///C:/x.exe", "C:\\x.exe", "javascript:alert(1)", "https://a b", "ftp://a"] {
            assert!(!is_web_url(url), "{url}");
        }
    }

    #[test]
    fn serializes_with_a_code() {
        let json = serde_json::to_value(WorkspaceError::NotFound("a/b.ai".into())).unwrap();
        assert_eq!(json, serde_json::json!({ "code": "FILE_NOT_FOUND", "message": "file not found: a/b.ai" }));
    }
}
