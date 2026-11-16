//! Device settings (docs/00-architecture.md §10): device-settings.json in the app data folder, outside
//! the database, so a restored backup on another computer never brings a wrong local path.

use serde::{Deserialize, Serialize, Serializer};
use std::path::Path;

#[derive(Debug, Default, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceSettings {
    #[serde(default)]
    pub workspace_root: Option<String>,
    #[serde(default)]
    pub backup_dir: Option<String>,
    /// The first-run wizard was completed or skipped (stage 9).
    #[serde(default)]
    pub setup_completed: bool,
    /// A restore whose history row is written into the restored database at the next start (stage 9).
    #[serde(default)]
    pub pending_restore: Option<serde_json::Value>,
}

#[derive(Debug, thiserror::Error)]
pub enum SettingsError {
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Json(#[from] serde_json::Error),
}

impl Serialize for SettingsError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("SettingsError", 1)?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

/// A missing file means "nothing chosen yet".
pub fn read(path: &Path) -> Result<DeviceSettings, SettingsError> {
    if !path.exists() {
        return Ok(DeviceSettings::default());
    }
    Ok(serde_json::from_slice(&std::fs::read(path)?)?)
}

/// Written to a temporary file first, then renamed – a crash never leaves half a file.
pub fn write(path: &Path, settings: &DeviceSettings) -> Result<(), SettingsError> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let temporary = path.with_extension("json.tmp");
    std::fs::write(&temporary, serde_json::to_vec_pretty(settings)?)?;
    std::fs::rename(&temporary, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_file_is_empty_and_writes_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sub").join("device-settings.json");
        assert_eq!(read(&path).unwrap(), DeviceSettings::default());
        let settings = DeviceSettings { workspace_root: Some("D:\\עבודה".into()), backup_dir: None, setup_completed: true, pending_restore: None };
        write(&path, &settings).unwrap();
        assert_eq!(read(&path).unwrap(), settings);
        let text = std::fs::read_to_string(&path).unwrap();
        assert!(text.contains("workspaceRoot"));
    }
}
