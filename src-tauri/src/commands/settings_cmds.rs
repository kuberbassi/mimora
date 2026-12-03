use crate::backup::{BackupInfo, RestoreSummary};
use crate::db::AppSettings;
use crate::ffmpeg::FfmpegStatus;
use crate::{backup, ffmpeg, providers, register_shortcut, AppState};
use std::path::Path;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.db.get_settings()
}

#[tauri::command]
pub fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<(), String> {
    let prev = state.db.get_settings().unwrap_or_default();
    if let Err(err) = register_shortcut(&app, &settings.shortcut, state.last_target.clone()) {
        let _ = register_shortcut(&app, &prev.shortcut, state.last_target.clone());
        return Err(err);
    }
    state.db.save_settings(&settings)?;
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    let _ = app.emit("settings-changed", settings);
    Ok(())
}

#[tauri::command]
pub async fn test_klipy_key(state: State<'_, AppState>, api_key: String) -> Result<bool, String> {
    let res = providers::search_klipy(&state.http, &api_key, "", 1, 1).await?;
    Ok(!res.results.is_empty())
}

#[tauri::command]
pub fn get_backup_info(state: State<'_, AppState>) -> Result<BackupInfo, String> {
    backup::get_backup_info(&state.db, &state.app_data_dir)
}

#[tauri::command]
pub fn export_backup(state: State<'_, AppState>, dest_path: String) -> Result<usize, String> {
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    backup::export_zip_backup(&state.db, Path::new(&dest_path))
}

#[tauri::command]
pub fn restore_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    src_path: String,
) -> Result<RestoreSummary, String> {
    let summary = backup::restore_backup(&state.db, Path::new(&src_path))?;
    if let Ok(settings) = state.db.get_settings() {
        let _ = register_shortcut(&app, &settings.shortcut, state.last_target.clone());
        let _ = app.emit("settings-changed", settings);
    }
    state.media_notify.notify_one();
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    Ok(summary)
}

#[tauri::command]
pub fn factory_reset(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    backup::factory_reset(&state.db)?;
    let bin_dir = state.app_data_dir.join("bin");
    if bin_dir.exists() {
        let _ = std::fs::remove_dir_all(&bin_dir);
    }
    let defaults = AppSettings::default();
    let _ = register_shortcut(&app, &defaults.shortcut, state.last_target.clone());
    let _ = app.emit("settings-changed", defaults);
    Ok(())
}

#[tauri::command]
pub fn get_ffmpeg_status(state: State<'_, AppState>) -> FfmpegStatus {
    ffmpeg::status(&state.app_data_dir)
}

#[tauri::command]
pub async fn install_ffmpeg(app: AppHandle, state: State<'_, AppState>) -> Result<FfmpegStatus, String> {
    ffmpeg::install_sidecar(&app, &state.app_data_dir).await?;
    state.media_notify.notify_one();
    Ok(ffmpeg::status(&state.app_data_dir))
}
