//! Tauri host: window, plugins and infrastructure commands only. No business logic (CLAUDE.md).

mod backup;
mod db;
mod device_settings;
mod export;
mod import;
mod workspace;

use backup::{BackupError, Manifest};
use db::{Database, DbError, ExecuteResult, Row};
use export::ExportError;
use device_settings::{DeviceSettings, SettingsError};
use import::ImportError;
use workspace::{ImportedFile, WorkspaceError};
use serde_json::Value as Json;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

// `async` runs the commands off the main thread so database work never blocks the window.

#[tauri::command(async)]
fn db_execute(db: State<'_, Database>, sql: String, params: Vec<Json>) -> Result<ExecuteResult, DbError> {
    db.execute(&sql, &params)
}

#[tauri::command(async)]
fn db_select(db: State<'_, Database>, sql: String, params: Vec<Json>) -> Result<Vec<Row>, DbError> {
    db.select(&sql, &params)
}

#[tauri::command(async)]
fn db_execute_batch(db: State<'_, Database>, sql: String) -> Result<(), DbError> {
    db.execute_batch(&sql)
}

/// D-11: writes an export built in TypeScript to the path chosen in the save dialog (.pdf / .xlsx only).
#[tauri::command(async)]
fn export_write_file(path: String, content: Vec<u8>) -> Result<(), ExportError> {
    export::write_export(std::path::Path::new(&path), &content)
}

/// BR-23: reads the Excel file chosen in the open dialog (.xlsx only, read only).
#[tauri::command(async)]
fn import_read_file(path: String) -> Result<Vec<u8>, ImportError> {
    import::read_import(std::path::Path::new(&path))
}

fn device_settings_path(app: &AppHandle) -> Result<std::path::PathBuf, SettingsError> {
    let dir = app.path().app_data_dir().map_err(|e| SettingsError::Io(std::io::Error::other(e.to_string())))?;
    Ok(dir.join("device-settings.json"))
}

/// docs/00-architecture.md §10: workspace and backup folders of this computer.
#[tauri::command(async)]
fn device_settings_read(app: AppHandle) -> Result<DeviceSettings, SettingsError> {
    device_settings::read(&device_settings_path(&app)?)
}

#[tauri::command(async)]
fn device_settings_write(app: AppHandle, settings: DeviceSettings) -> Result<(), SettingsError> {
    device_settings::write(&device_settings_path(&app)?, &settings)
}

// D-09: disk operations limited to the workspace folder (src-tauri/src/workspace.rs).

#[tauri::command(async)]
fn workspace_exists(root: String, key: String) -> Result<bool, WorkspaceError> {
    workspace::exists(&root, &key)
}

#[tauri::command(async)]
fn workspace_key_of(root: String, path: String) -> Result<Option<String>, WorkspaceError> {
    workspace::key_of(&root, &path)
}

#[tauri::command(async)]
fn workspace_import_file(root: String, source: String, folder_key: String) -> Result<ImportedFile, WorkspaceError> {
    workspace::import_file(&root, &source, &folder_key)
}

#[tauri::command(async)]
fn workspace_copy_file(root: String, key: String, folder_key: String) -> Result<ImportedFile, WorkspaceError> {
    workspace::copy_file(&root, &key, &folder_key)
}

#[tauri::command(async)]
fn workspace_read_image(root: String, key: String) -> Result<Vec<u8>, WorkspaceError> {
    workspace::read_image(&root, &key)
}

/// D-38: opens a workspace file in its Windows application (Illustrator for .ai) or a folder in Explorer.
#[tauri::command(async)]
fn workspace_open(app: AppHandle, root: String, key: String) -> Result<(), WorkspaceError> {
    let path = workspace::existing_path(&root, &key)?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| WorkspaceError::Io(std::io::Error::other(e.to_string())))
}

/// D-12: opens an invoice link in the default browser. Only http / https – never a local path or program.
#[tauri::command(async)]
fn open_url(app: AppHandle, url: String) -> Result<(), WorkspaceError> {
    if !workspace::is_web_url(&url) {
        return Err(WorkspaceError::InvalidKey(url));
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| WorkspaceError::Io(std::io::Error::other(e.to_string())))
}

// Stage 9 – backup and restore (D-08, docs/00-architecture.md §11). Folder names and times come from TypeScript.

#[tauri::command(async)]
fn backup_create(
    db: State<'_, Database>,
    dir: String,
    folder_name: String,
    kind: String,
    app_version: String,
    created_at: String,
    create_dir: bool,
) -> Result<Manifest, BackupError> {
    let dir = std::path::PathBuf::from(dir);
    // Only the program's own backup folder is created; a missing external folder stays an error (D-08).
    if create_dir {
        std::fs::create_dir_all(&dir)?;
    }
    backup::create(&db, &dir, &folder_name, &kind, &app_version, &created_at)
}

#[tauri::command(async)]
fn backup_verify(path: String, supported_schema: i64, count_tables: Vec<String>) -> Result<backup::Verified, BackupError> {
    backup::verify_with_counts(&backup::folder_of(&path), supported_schema, &count_tables)
}

#[tauri::command(async)]
fn backup_restore(db: State<'_, Database>, path: String, supported_schema: i64) -> Result<Manifest, BackupError> {
    backup::restore(&db, &backup::folder_of(&path), supported_schema)
}

#[tauri::command(async)]
fn backup_prune(dir: String, keep: usize) -> Result<Vec<String>, BackupError> {
    backup::prune(std::path::Path::new(&dir), keep)
}

/// Whether the backup folder is there now (an external drive may be unplugged – D-08).
#[tauri::command(async)]
fn backup_dir_available(dir: String) -> bool {
    std::path::Path::new(&dir).is_dir()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            // Log file: %LOCALAPPDATA%\com.middatova.app\logs (docs/00-architecture.md §13).
            tauri_plugin_log::Builder::new()
                .level(if cfg!(debug_assertions) { log_level::DEBUG } else { log_level::INFO })
                .targets([Target::new(TargetKind::LogDir { file_name: None }), Target::new(TargetKind::Stdout)])
                .max_file_size(5_000_000)
                .rotation_strategy(RotationStrategy::KeepSome(5))
                .build(),
        )
        // "Save as" dialog for exports (D-11), "Open" dialog for the Excel import (BR-23).
        .plugin(tauri_plugin_dialog::init())
        // Opening workspace files and folders from Rust only (D-38); no opener permission for JavaScript.
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // %APPDATA%\com.middatova.app\data\app.db – never in a cloud-synced folder (docs/00-architecture.md §9).
            let path = app.path().app_data_dir()?.join("data").join("app.db");
            app.manage(Database::open(&path)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_execute,
            db_select,
            db_execute_batch,
            export_write_file,
            import_read_file,
            device_settings_read,
            device_settings_write,
            workspace_exists,
            workspace_key_of,
            workspace_import_file,
            workspace_copy_file,
            workspace_read_image,
            workspace_open,
            open_url,
            backup_create,
            backup_verify,
            backup_restore,
            backup_prune,
            backup_dir_available
        ])
        .run(tauri::generate_context!())
        .expect("error while running the application");
}

mod log_level {
    pub use tauri_plugin_log::log::LevelFilter;
    pub const DEBUG: LevelFilter = LevelFilter::Debug;
    pub const INFO: LevelFilter = LevelFilter::Info;
}
