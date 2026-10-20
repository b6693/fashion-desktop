//! Tauri host: window, plugins and infrastructure commands only. No business logic (CLAUDE.md).

mod db;

use db::{Database, DbError, ExecuteResult, Row};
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
        .setup(|app| {
            // %APPDATA%\com.middatova.app\data\app.db – never in a cloud-synced folder (docs/00-architecture.md §9).
            let path = app.path().app_data_dir()?.join("data").join("app.db");
            app.manage(Database::open(&path)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![db_execute, db_select, db_execute_batch])
        .run(tauri::generate_context!())
        .expect("error while running the application");
}

mod log_level {
    pub use tauri_plugin_log::log::LevelFilter;
    pub const DEBUG: LevelFilter = LevelFilter::Debug;
    pub const INFO: LevelFilter = LevelFilter::Info;
}
