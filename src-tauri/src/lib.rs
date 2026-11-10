//! Tauri host: window, plugins and infrastructure commands only. No business logic (CLAUDE.md).

mod db;
mod export;
mod import;

use db::{Database, DbError, ExecuteResult, Row};
use export::ExportError;
use import::ImportError;
use serde_json::Value as Json;
use tauri::{Manager, State};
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
        .setup(|app| {
            // %APPDATA%\com.middatova.app\data\app.db – never in a cloud-synced folder (docs/00-architecture.md §9).
            let path = app.path().app_data_dir()?.join("data").join("app.db");
            app.manage(Database::open(&path)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![db_execute, db_select, db_execute_batch, export_write_file, import_read_file])
        .run(tauri::generate_context!())
        .expect("error while running the application");
}

mod log_level {
    pub use tauri_plugin_log::log::LevelFilter;
    pub const DEBUG: LevelFilter = LevelFilter::Debug;
    pub const INFO: LevelFilter = LevelFilter::Info;
}
