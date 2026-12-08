use crate::backup::{BackupExportSummary, BackupInfo, RestoreSummary};
use crate::db::AppSettings;
use crate::ffmpeg::FfmpegStatus;
use crate::gdrive::{CloudSyncResult, GoogleDriveStatus};
use crate::updater::UpdateInfo;
use crate::{backup, ffmpeg, gdrive, logger, register_shortcut, startup, updater, AppState};
use std::path::Path;
use tauri::{AppHandle, Emitter, Manager, State};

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
    let shortcut = settings.shortcut.trim().to_string();
    if shortcut.is_empty() {
        return Err("Global shortcut cannot be empty".into());
    }
    if !matches!(settings.paste_mode.as_str(), "smart" | "link" | "mp4" | "file") {
        return Err(format!("Unsupported paste mode: {}", settings.paste_mode));
    }
    let clean = AppSettings {
        shortcut,
        ..settings
    };

    let prev = state.db.get_settings().unwrap_or_default();
    if let Err(err) = register_shortcut(&app, &clean.shortcut, state.last_target.clone()) {
        let _ = register_shortcut(&app, &prev.shortcut, state.last_target.clone());
        return Err(err);
    }
    if prev.launch_at_startup != clean.launch_at_startup || !cfg!(debug_assertions) {
        if let Err(err) = startup::set_enabled(clean.launch_at_startup) {
            let _ = register_shortcut(&app, &prev.shortcut, state.last_target.clone());
            return Err(err);
        }
    }
    if let Err(err) = state.db.save_settings(&clean) {
        let _ = register_shortcut(&app, &prev.shortcut, state.last_target.clone());
        if prev.launch_at_startup != clean.launch_at_startup {
            let _ = startup::set_enabled(prev.launch_at_startup);
        }
        return Err(err);
    }
    crate::update_tray_shortcut(&app, &clean.shortcut);
    crate::update_tray_startup(&app, clean.launch_at_startup);
    crate::update_tray_auto_update(&app, clean.auto_update_check);
    state.schedule_auto_backup();
    let turned_on_auto_update = !prev.auto_update_check && clean.auto_update_check;
    let _ = app.emit("settings-changed", clean);
    if turned_on_auto_update {
        crate::trigger_auto_update_background(app);
    }
    Ok(())
}

#[tauri::command]
pub fn get_backup_info(state: State<'_, AppState>) -> Result<BackupInfo, String> {
    backup::get_backup_info(&state.db, &state.app_data_dir)
}

#[tauri::command]
pub fn export_backup(
    state: State<'_, AppState>,
    dest_path: String,
) -> Result<BackupExportSummary, String> {
    if let Err(err) = backup::write_auto_backup(&state.db, &state.app_data_dir) {
        logger::warn(&format!("Automatic snapshot before export failed: {err}"));
    }
    backup::export_zip_backup(&state.db, Path::new(&dest_path))
}

#[tauri::command]
pub fn restore_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    src_path: String,
) -> Result<RestoreSummary, String> {
    let summary = backup::restore_backup(&state.db, Path::new(&src_path))?;
    for dir in state.db.unique_media_dirs() {
        let _ = app.asset_protocol_scope().allow_directory(&dir, false);
    }
    if let Ok(settings) = state.db.get_settings() {
        let _ = register_shortcut(&app, &settings.shortcut, state.last_target.clone());
        let _ = startup::set_enabled(settings.launch_at_startup);
        crate::update_tray_shortcut(&app, &settings.shortcut);
        crate::update_tray_startup(&app, settings.launch_at_startup);
        crate::update_tray_auto_update(&app, settings.auto_update_check);
        let _ = app.emit("settings-changed", settings);
    }
    state.media_notify.notify_one();
    state.schedule_auto_backup();
    Ok(summary)
}

#[tauri::command]
pub fn factory_reset(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    backup::factory_reset(&state.db)?;
    let bin_dir = state.app_data_dir.join("bin");
    if bin_dir.exists() {
        let _ = std::fs::remove_dir_all(&bin_dir);
    }
    updater::cleanup_updates_dir(&state.app_data_dir);
    let defaults = AppSettings::default();
    let _ = startup::set_enabled(defaults.launch_at_startup);
    let _ = register_shortcut(&app, &defaults.shortcut, state.last_target.clone());
    crate::update_tray_shortcut(&app, &defaults.shortcut);
    crate::update_tray_startup(&app, defaults.launch_at_startup);
    crate::update_tray_auto_update(&app, defaults.auto_update_check);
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

#[tauri::command]
pub fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    updater::open_external_url(&url)
}

#[tauri::command]
pub fn open_logs_dir(state: State<'_, AppState>) -> Result<(), String> {
    logger::open_folder(&logger::logs_dir(&state.app_data_dir))
}

#[tauri::command]
pub fn get_cached_update(state: State<'_, AppState>) -> Option<UpdateInfo> {
    state.latest_update.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
pub async fn check_for_update(app: AppHandle) -> Result<UpdateInfo, String> {
    crate::check_update_with_lock(&app).await
}

#[tauri::command]
pub async fn download_and_install_update(app: AppHandle, info: UpdateInfo) -> Result<(), String> {
    crate::install_update_with_lock(&app, &info).await
}

#[tauri::command]
pub fn get_gdrive_status(state: State<'_, AppState>) -> GoogleDriveStatus {
    gdrive::get_status(&state.app_data_dir)
}

#[tauri::command]
pub fn save_gdrive_oauth_client(
    state: State<'_, AppState>,
    client_id: Option<String>,
    client_secret: Option<String>,
) -> Result<GoogleDriveStatus, String> {
    gdrive::save_custom_oauth_client(
        &state.app_data_dir,
        client_id.as_deref(),
        client_secret.as_deref(),
    )
}

#[tauri::command]
pub async fn connect_gdrive(state: State<'_, AppState>) -> Result<GoogleDriveStatus, String> {
    gdrive::connect_google_drive(&state.app_data_dir, &state.http).await
}

#[tauri::command]
pub fn disconnect_gdrive(state: State<'_, AppState>) -> Result<GoogleDriveStatus, String> {
    gdrive::disconnect(&state.app_data_dir)
}

#[tauri::command]
pub fn set_gdrive_auto_sync(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<GoogleDriveStatus, String> {
    let status = gdrive::set_cloud_sync_enabled(&state.app_data_dir, enabled)?;
    if enabled {
        state.schedule_auto_backup();
    }
    Ok(status)
}

#[tauri::command]
pub async fn sync_gdrive_now(state: State<'_, AppState>) -> Result<CloudSyncResult, String> {
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    gdrive::sync_to_drive(&state.db, &state.app_data_dir, &state.http, false).await
}

#[tauri::command]
pub async fn restore_gdrive_backup(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<RestoreSummary, String> {
    let summary = gdrive::restore_from_drive(&state.db, &state.app_data_dir, &state.http).await?;
    for dir in state.db.unique_media_dirs() {
        let _ = app.asset_protocol_scope().allow_directory(&dir, false);
    }
    if let Ok(settings) = state.db.get_settings() {
        let _ = register_shortcut(&app, &settings.shortcut, state.last_target.clone());
        let _ = startup::set_enabled(settings.launch_at_startup);
        crate::update_tray_shortcut(&app, &settings.shortcut);
        crate::update_tray_startup(&app, settings.launch_at_startup);
        crate::update_tray_auto_update(&app, settings.auto_update_check);
        let _ = app.emit("settings-changed", settings);
    }
    state.media_notify.notify_one();
    state.schedule_auto_backup();
    Ok(summary)
}
