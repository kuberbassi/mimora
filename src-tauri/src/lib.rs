mod backup;
mod clipboard_win;
mod db;
mod ffmpeg;
mod logic_engine;
mod media;
mod providers;

use backup::{BackupInfo, RestoreSummary};
use clipboard_win::ForegroundTarget;
use db::{
    AppSettings, CategoryCounts, Collection, Database, GifItem, GifQuery, ImportSummary, MediaJob,
    SearchResponse,
};
use ffmpeg::FfmpegStatus;
use media::TenorRef;
use providers::{ExternalGifResult, ExternalSearchResponse};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio::sync::Notify;

pub struct AppState {
    pub db: Arc<Database>,
    pub app_data_dir: PathBuf,
    pub media_notify: Arc<Notify>,
    pub last_target: Arc<Mutex<ForegroundTarget>>,
    pub http: reqwest::Client,
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn search_gifs(
    state: State<'_, AppState>,
    query: Option<String>,
    universe: Option<String>,
    vibe: Option<String>,
    source_type: Option<String>,
    favorites_only: Option<bool>,
    recent_only: Option<bool>,
    collection_id: Option<String>,
) -> Result<SearchResponse, String> {
    state.db.search_gifs(&GifQuery {
        query: query.as_deref(),
        universe: universe.as_deref(),
        vibe: vibe.as_deref(),
        source_type: source_type.as_deref(),
        favorites_only: favorites_only.unwrap_or(false),
        recent_only: recent_only.unwrap_or(false),
        collection_id: collection_id.as_deref(),
    })
}

#[tauri::command]
fn get_category_counts(
    state: State<'_, AppState>,
    universe: Option<String>,
    source_type: Option<String>,
) -> Result<CategoryCounts, String> {
    state
        .db
        .get_category_counts(universe.as_deref(), source_type.as_deref())
}

#[tauri::command]
fn toggle_favorite(state: State<'_, AppState>, gif_id: String) -> Result<bool, String> {
    let res = state.db.toggle_favorite(&gif_id)?;
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    Ok(res)
}

#[tauri::command]
fn update_gif_metadata(
    state: State<'_, AppState>,
    gif_id: String,
    title: String,
    universe: String,
    primary_vibe: String,
    tags: Vec<String>,
) -> Result<(), String> {
    state
        .db
        .update_gif_metadata(&gif_id, &title, &universe, &primary_vibe, &tags)?;
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    Ok(())
}

#[tauri::command]
fn delete_gif(state: State<'_, AppState>, gif_id: String) -> Result<(), String> {
    state.db.delete_gif(&gif_id)?;
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    Ok(())
}

#[tauri::command]
fn import_folder(
    state: State<'_, AppState>,
    folder_path: String,
    copy_to_library: Option<bool>,
) -> Result<ImportSummary, String> {
    let summary = state
        .db
        .import_folder(&PathBuf::from(folder_path), copy_to_library.unwrap_or(false))?;
    state.media_notify.notify_one();
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    Ok(summary)
}

#[tauri::command]
fn import_files(state: State<'_, AppState>, file_paths: Vec<String>) -> Result<ImportSummary, String> {
    let mut summary = ImportSummary {
        imported: 0,
        duplicates: 0,
        failed: 0,
    };
    for p in file_paths {
        match state
            .db
            .import_single_file(&PathBuf::from(p), true, None, None, None, &[])
        {
            Ok((_, true)) => summary.imported += 1,
            Ok((_, false)) => summary.duplicates += 1,
            Err(_) => summary.failed += 1,
        }
    }
    state.media_notify.notify_one();
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    Ok(summary)
}

#[tauri::command]
async fn copy_and_use_gif(
    app: AppHandle,
    state: State<'_, AppState>,
    gif_id: String,
    from_picker: Option<bool>,
    explicit_mode: Option<String>,
) -> Result<String, String> {
    let item = state.db.get_gif(&gif_id)?;
    let settings = state.db.get_settings().unwrap_or_default();
    let target = state
        .last_target
        .lock()
        .map(|t| t.clone())
        .unwrap_or_default();
    let is_picker = from_picker.unwrap_or(false);
    let mode = explicit_mode.as_deref().unwrap_or(settings.paste_mode.as_str());

    let outcome = if (mode == "link" && item.share_url.is_some())
        || (mode == "smart" && is_picker && target.is_discord() && item.share_url.is_some())
    {
        let link = item.share_url.clone().unwrap();
        clipboard_win::copy_text(&link)?;
        "link".to_string()
    } else if mode == "mp4" || (mode == "smart" && is_picker && target.is_whatsapp_or_telegram()) {
        // WhatsApp and Telegram require MP4 for looping GIFs (pasting .gif uploads as a static image)
        let mp4_file = ensure_mp4_file(&state.db, &state.http, &state.app_data_dir, &item).await?;
        if !Path::new(&mp4_file).is_file() {
            return Err("Clip file is missing on disk. Restore a backup or re-import.".into());
        }
        clipboard_win::copy_file(&mp4_file)?;
        "mp4".to_string()
    } else {
        let gif_file = ensure_gif_file(&state.db, &state.http, &state.app_data_dir, &item).await?;
        if !Path::new(&gif_file).is_file() {
            return Err("GIF file is missing on disk. Restore a backup or re-import.".into());
        }
        clipboard_win::copy_file(&gif_file)?;
        "file".to_string()
    };

    let _ = state.db.record_usage(&gif_id);

    if is_picker {
        dispatch_paste_to_target(&app, &target, settings.auto_paste);
    }

    Ok(outcome)
}

fn dispatch_paste_to_target(app: &AppHandle, target: &ForegroundTarget, auto_paste: bool) {
    if let Some(picker) = app.get_webview_window("picker") {
        let _ = picker.hide();
    }
    if auto_paste {
        let hwnd = target.hwnd;
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(75));
            clipboard_win::focus(hwnd);
            std::thread::sleep(std::time::Duration::from_millis(65));
            clipboard_win::send_ctrl_v();
        });
    }
}

fn cleanup_stale_temp(temp_dir: &Path) {
    let Ok(entries) = std::fs::read_dir(temp_dir) else {
        return;
    };
    let max_age = std::time::Duration::from_secs(7200);
    for entry in entries.flatten() {
        if let Ok(meta) = entry.metadata() {
            if let Ok(modified) = meta.modified() {
                if modified.elapsed().unwrap_or_default() > max_age {
                    let _ = std::fs::remove_file(entry.path());
                }
            }
        }
    }
}

async fn ensure_mp4_file(
    db: &Database,
    http: &reqwest::Client,
    app_data_dir: &Path,
    item: &GifItem,
) -> Result<String, String> {
    if item.mime_type == "video/mp4" && Path::new(&item.local_path).is_file() {
        return Ok(item.local_path.clone());
    }
    if let Some(existing) = &item.mp4_path {
        if Path::new(existing).is_file() {
            return Ok(existing.clone());
        }
    }
    let dest = db.media_dir.join("mp4s").join(format!("{}.mp4", item.id));
    if let Some(src) = &item.source_url {
        if let Some(tref) = TenorRef::parse(src) {
            if media::download(http, &tref.mp4(), &dest).await.is_ok() {
                let s = dest.to_string_lossy().to_string();
                let _ = db.set_mp4_path(&item.id, &s);
                return Ok(s);
            }
        }
    }
    if let Some((ff, _)) = ffmpeg::resolve_ffmpeg(app_data_dir) {
        let src_p = PathBuf::from(&item.local_path);
        let dest_c = dest.clone();
        if tokio::task::spawn_blocking(move || ffmpeg::convert_to_mp4(&ff, &src_p, &dest_c))
            .await
            .map(|r| r.is_ok())
            .unwrap_or(false)
        {
            let s = dest.to_string_lossy().to_string();
            let _ = db.set_mp4_path(&item.id, &s);
            return Ok(s);
        }
    }
    Ok(item.local_path.clone())
}

/// Ensures we have a real .gif file for clipboard CF_HDROP or native drag-and-drop.
async fn ensure_gif_file(
    db: &Database,
    http: &reqwest::Client,
    app_data_dir: &Path,
    item: &GifItem,
) -> Result<String, String> {
    if item.mime_type == "image/gif" && Path::new(&item.local_path).is_file() {
        return Ok(item.local_path.clone());
    }
    if let Some(existing) = &item.gif_path {
        if Path::new(existing).is_file() {
            return Ok(existing.clone());
        }
    }
    let dest = db.media_dir.join("gifs").join(format!("{}.gif", item.id));
    if let Some(src) = &item.source_url {
        if let Some(tref) = TenorRef::parse(src) {
            for url in [tref.medium_gif(), tref.tiny_gif(), tref.share_gif()] {
                if media::download(http, &url, &dest).await.is_ok() {
                    let s = dest.to_string_lossy().to_string();
                    let _ = db.set_gif_path(&item.id, &s);
                    return Ok(s);
                }
            }
        }
    }
    if let Some((ff, _)) = ffmpeg::resolve_ffmpeg(app_data_dir) {
        let src_p = PathBuf::from(&item.local_path);
        let dest_c = dest.clone();
        if tokio::task::spawn_blocking(move || ffmpeg::convert_to_gif(&ff, &src_p, &dest_c))
            .await
            .map(|r| r.is_ok())
            .unwrap_or(false)
        {
            let s = dest.to_string_lossy().to_string();
            let _ = db.set_gif_path(&item.id, &s);
            return Ok(s);
        }
    }
    Ok(item.local_path.clone())
}

#[tauri::command]
fn get_ffmpeg_status(state: State<'_, AppState>) -> FfmpegStatus {
    ffmpeg::status(&state.app_data_dir)
}

#[tauri::command]
async fn install_ffmpeg(app: AppHandle, state: State<'_, AppState>) -> Result<FfmpegStatus, String> {
    ffmpeg::install_sidecar(&app, &state.app_data_dir).await?;
    state.media_notify.notify_one();
    Ok(ffmpeg::status(&state.app_data_dir))
}

#[tauri::command]
async fn prepare_drag_file(state: State<'_, AppState>, gif_id: String) -> Result<String, String> {
    let item = state.db.get_gif(&gif_id)?;
    ensure_gif_file(&state.db, &state.http, &state.app_data_dir, &item).await
}

#[tauri::command]
async fn import_from_url(
    state: State<'_, AppState>,
    url: String,
    favorite: Option<bool>,
) -> Result<GifItem, String> {
    let temp_dir = state.db.media_dir.join("_tmp");
    let dl = media::download_from_url(&state.http, &url, &temp_dir).await?;
    let share = dl.is_gif.then_some(dl.resolved_url.as_str());
    let res = state.db.import_single_file(
        &dl.file_path,
        true,
        Some("url"),
        Some(&dl.resolved_url),
        share,
        &[],
    );
    let _ = std::fs::remove_file(&dl.file_path);
    let (gif_id, _) = res?;
    if favorite.unwrap_or(false) {
        state.db.set_favorite(&gif_id, true)?;
    }
    state.media_notify.notify_one();
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    state.db.get_gif(&gif_id)
}

#[tauri::command]
fn hide_picker(app: AppHandle) -> Result<(), String> {
    if let Some(picker) = app.get_webview_window("picker") {
        picker.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn show_picker(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    toggle_picker_window(&app, &state.last_target);
    Ok(())
}

#[tauri::command]
fn list_collections(state: State<'_, AppState>) -> Result<Vec<Collection>, String> {
    state.db.list_collections()
}

#[tauri::command]
fn create_collection(
    state: State<'_, AppState>,
    name: String,
    description: Option<String>,
) -> Result<Collection, String> {
    state
        .db
        .create_collection(&name, description.as_deref().unwrap_or(""))
}

#[tauri::command]
fn add_to_collection(
    state: State<'_, AppState>,
    collection_id: String,
    gif_id: String,
) -> Result<(), String> {
    state.db.add_to_collection(&collection_id, &gif_id)
}

#[tauri::command]
fn remove_from_collection(
    state: State<'_, AppState>,
    collection_id: String,
    gif_id: String,
) -> Result<(), String> {
    state.db.remove_from_collection(&collection_id, &gif_id)
}

#[tauri::command]
fn rename_collection(
    state: State<'_, AppState>,
    collection_id: String,
    name: String,
) -> Result<(), String> {
    state.db.rename_collection(&collection_id, &name)
}

#[tauri::command]
fn delete_collection(state: State<'_, AppState>, collection_id: String) -> Result<(), String> {
    state.db.delete_collection(&collection_id)
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.db.get_settings()
}

#[tauri::command]
fn save_settings(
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
fn clear_recent_history(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_recent_history()?;
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    Ok(())
}

#[tauri::command]
async fn test_klipy_key(state: State<'_, AppState>, api_key: String) -> Result<bool, String> {
    let res = providers::search_klipy(&state.http, &api_key, "", 1, 1).await?;
    Ok(!res.results.is_empty())
}

#[tauri::command]
fn match_owned_urls(
    state: State<'_, AppState>,
    urls: Vec<String>,
) -> Result<HashMap<String, String>, String> {
    state.db.match_owned_urls(&urls)
}

#[tauri::command]
fn get_backup_info(state: State<'_, AppState>) -> Result<BackupInfo, String> {
    backup::get_backup_info(&state.db, &state.app_data_dir)
}

#[tauri::command]
fn export_backup(state: State<'_, AppState>, dest_path: String) -> Result<usize, String> {
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    backup::export_zip_backup(&state.db, Path::new(&dest_path))
}

#[tauri::command]
fn restore_backup(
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
fn factory_reset(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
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
async fn search_klipy_gifs(
    state: State<'_, AppState>,
    query: String,
    page: Option<usize>,
) -> Result<ExternalSearchResponse, String> {
    let settings = state.db.get_settings()?;
    providers::search_klipy(&state.http, &settings.klipy_api_key, &query, page.unwrap_or(1), 36).await
}

#[tauri::command]
async fn star_klipy_gif(
    state: State<'_, AppState>,
    item: ExternalGifResult,
) -> Result<String, String> {
    let temp_dir = state.db.media_dir.join("_tmp");
    let downloaded = providers::download_to_temp(&state.http, &item.download_url, &item.title, &temp_dir).await?;
    let res = state.db.import_single_file(
        &downloaded,
        true,
        Some("klipy"),
        Some(&item.download_url),
        Some(&item.download_url),
        &item.tags,
    );
    let _ = std::fs::remove_file(&downloaded);
    let (gif_id, _) = res?;
    state.db.set_favorite(&gif_id, true)?;
    state.media_notify.notify_one();
    let _ = backup::write_auto_backup(&state.db, &state.app_data_dir);
    Ok(gif_id)
}

/// KLIPY-compliant direct use: copies the API-provided GIF URL (no local DB hoarding/re-hosting).
/// Only drops a transient temp file when WhatsApp/Telegram or File mode requires binary file upload.
#[tauri::command]
async fn use_klipy_gif(
    app: AppHandle,
    state: State<'_, AppState>,
    item: ExternalGifResult,
    from_picker: Option<bool>,
) -> Result<String, String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let from_p = from_picker.unwrap_or(true);
    let target = if from_p {
        state
            .last_target
            .lock()
            .map(|t| t.clone())
            .unwrap_or_default()
    } else {
        ForegroundTarget::default()
    };

    let mode = settings.paste_mode.as_str();
    let needs_file = (from_p && mode == "smart" && target.is_whatsapp_or_telegram())
        || mode == "mp4"
        || mode == "file";

    let outcome = if !needs_file {
        clipboard_win::copy_text(&item.download_url)?;
        "link".to_string()
    } else {
        let temp_dir = state.db.media_dir.join("_tmp");
        let transient = providers::download_to_temp(&state.http, &item.download_url, &item.title, &temp_dir).await?;
        let use_mp4 = mode == "mp4" || (mode == "smart" && target.is_whatsapp_or_telegram());
        if use_mp4 {
            if let Some((ff, _)) = ffmpeg::resolve_ffmpeg(&state.app_data_dir) {
                let mp4_tmp = temp_dir.join(format!("klipy-{}.mp4", uuid::Uuid::new_v4()));
                let src_c = transient.clone();
                let dst_c = mp4_tmp.clone();
                let conv = tokio::task::spawn_blocking(move || ffmpeg::convert_to_mp4(&ff, &src_c, &dst_c))
                    .await
                    .map(|r| r.is_ok())
                    .unwrap_or(false);
                if conv && mp4_tmp.is_file() {
                    clipboard_win::copy_file(&mp4_tmp.to_string_lossy())?;
                    "mp4".to_string()
                } else {
                    clipboard_win::copy_file(&transient.to_string_lossy())?;
                    "file".to_string()
                }
            } else {
                clipboard_win::copy_file(&transient.to_string_lossy())?;
                "file".to_string()
            }
        } else {
            clipboard_win::copy_file(&transient.to_string_lossy())?;
            "file".to_string()
        }
    };

    if from_p {
        dispatch_paste_to_target(&app, &target, settings.auto_paste);
    }
    Ok(outcome)
}

fn toggle_picker_window(app: &AppHandle, last_target: &Arc<Mutex<ForegroundTarget>>) {
    if let Some(picker) = app.get_webview_window("picker") {
        let is_visible = picker.is_visible().unwrap_or(false);
        if is_visible {
            let _ = picker.hide();
        } else {
            let fg = clipboard_win::capture_foreground();
            if let Ok(mut guard) = last_target.lock() {
                *guard = fg;
            }
            let _ = picker.center();
            let _ = picker.show();
            let _ = picker.set_focus();
            let _ = picker.emit("picker-opened", ());
        }
    }
}

fn register_shortcut(
    app: &AppHandle,
    shortcut_str: &str,
    last_target: Arc<Mutex<ForegroundTarget>>,
) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    gs.on_shortcut(shortcut_str, move |app_handle, _shortcut, event| {
        if event.state == ShortcutState::Pressed {
            toggle_picker_window(app_handle, &last_target);
        }
    })
    .map_err(|e| format!("Failed to register shortcut '{shortcut_str}': {e}"))
}

async fn process_job(db: &Database, http: &reqwest::Client, app_data_dir: &Path, job: MediaJob) {
    let poster_dest = db.media_dir.join("posters").join(format!("{}_hd.png", job.id));
    let gif_dest = db.media_dir.join("gifs").join(format!("{}.gif", job.id));

    let mut poster_out: Option<String> = poster_dest
        .is_file()
        .then(|| poster_dest.to_string_lossy().to_string());
    let mut gif_out: Option<String> = gif_dest
        .is_file()
        .then(|| gif_dest.to_string_lossy().to_string());

    if let Some(src) = &job.source_url {
        if let Some(tref) = TenorRef::parse(src) {
            if poster_out.is_none()
                && media::download(http, &tref.poster_hd(), &poster_dest)
                    .await
                    .is_ok()
            {
                poster_out = Some(poster_dest.to_string_lossy().to_string());
            }
            if gif_out.is_none() {
                for url in [tref.medium_gif(), tref.tiny_gif()] {
                    if media::download(http, &url, &gif_dest).await.is_ok() {
                        gif_out = Some(gif_dest.to_string_lossy().to_string());
                        break;
                    }
                }
            }
        }
    }

    if poster_out.is_none() && !job.mime_type.starts_with("video/") {
        let jpg_dest = db.media_dir.join("posters").join(format!("{}.jpg", job.id));
        if media::local_poster(Path::new(&job.local_path), &jpg_dest).is_ok() {
            poster_out = Some(jpg_dest.to_string_lossy().to_string());
        }
    }

    // Offline FFmpeg fallback for local-only videos without Tenor source
    if (poster_out.is_none() || gif_out.is_none()) && job.mime_type.starts_with("video/") {
        if let Some((ff, _)) = ffmpeg::resolve_ffmpeg(app_data_dir) {
            let src = PathBuf::from(&job.local_path);
            if poster_out.is_none() {
                let ff_c = ff.clone();
                let src_c = src.clone();
                let p_c = poster_dest.clone();
                if tokio::task::spawn_blocking(move || ffmpeg::make_video_poster(&ff_c, &src_c, &p_c))
                    .await
                    .map(|r| r.is_ok())
                    .unwrap_or(false)
                {
                    poster_out = Some(poster_dest.to_string_lossy().to_string());
                }
            }
            if gif_out.is_none() {
                let g_c = gif_dest.clone();
                if tokio::task::spawn_blocking(move || ffmpeg::convert_to_gif(&ff, &src, &g_c))
                    .await
                    .map(|r| r.is_ok())
                    .unwrap_or(false)
                {
                    gif_out = Some(gif_dest.to_string_lossy().to_string());
                }
            }
        }
    }

    if let Some(ref gpath) = gif_out {
        let _ = db.set_gif_path(&job.id, gpath);
    }

    let state = if poster_out.is_some() || gif_out.is_some() {
        1
    } else {
        2
    };
    let phash = poster_out
        .as_deref()
        .and_then(|p| media::compute_dhash(Path::new(p)));
    let _ = db.set_media(
        &job.id,
        poster_out.as_deref(),
        gif_out.as_deref(),
        phash.as_deref(),
        state,
    );
}

fn spawn_media_worker(
    app: AppHandle,
    db: Arc<Database>,
    http: reqwest::Client,
    app_data_dir: PathBuf,
    notify: Arc<Notify>,
) {
    tauri::async_runtime::spawn(async move {
        let sem = Arc::new(tokio::sync::Semaphore::new(10));
        loop {
            let jobs = db.pending_media(16).unwrap_or_default();
            if jobs.is_empty() {
                notify.notified().await;
                continue;
            }
            let mut handles = Vec::with_capacity(jobs.len());
            for job in jobs {
                let permit = sem.clone().acquire_owned().await;
                let db_c = db.clone();
                let http_c = http.clone();
                let dir_c = app_data_dir.clone();
                handles.push(tokio::spawn(async move {
                    let _p = permit;
                    process_job(&db_c, &http_c, &dir_c, job).await;
                }));
            }
            for h in handles {
                let _ = h.await;
            }
            let _ = app.emit("media-batch-ready", ());
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_drag::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            let db = Arc::new(Database::init(&data_dir).expect("failed to init sqlite"));
            cleanup_stale_temp(&db.media_dir.join("_tmp"));
            let media_notify = Arc::new(Notify::new());
            let last_target = Arc::new(Mutex::new(ForegroundTarget::default()));
            let http = media::http_client();

            if db.total_count().unwrap_or(0) == 0 {
                if let Ok(cwd) = std::env::current_dir() {
                    let candidates = [
                        cwd.join("exported-gifs"),
                        cwd.parent()
                            .map(|p| p.join("exported-gifs"))
                            .unwrap_or_default(),
                    ];
                    for dir in candidates {
                        if dir.is_dir() {
                            let _ = db.import_folder(&dir, false);
                            break;
                        }
                    }
                }
            }

            spawn_media_worker(
                app.handle().clone(),
                db.clone(),
                http.clone(),
                data_dir.clone(),
                media_notify.clone(),
            );

            let settings = db.get_settings().unwrap_or_default();
            let _ = register_shortcut(app.handle(), &settings.shortcut, last_target.clone());

            // Main window and picker both stay pure transparent WebView2 so only the squircle glass shape renders

            let open_main = MenuItem::with_id(app, "open_main", "Open Mimora", true, None::<&str>)?;
            let open_picker = MenuItem::with_id(
                app,
                "open_picker",
                format!("Quick Picker ({})", settings.shortcut.replace("CommandOrControl", "Ctrl")),
                true,
                None::<&str>,
            )?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Mimora", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_main, &open_picker, &sep, &quit])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let target_c = last_target.clone();
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .menu(&menu)
                    .show_menu_on_left_click(false)
                    .tooltip("Mimora | Universal GIF Library")
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            if let Some(w) = tray.app_handle().get_webview_window("main") {
                                let _ = w.show();
                                let _ = w.unminimize();
                                let _ = w.set_focus();
                            }
                        }
                    })
                    .on_menu_event(move |app, event| match event.id.as_ref() {
                        "open_main" => {
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.show();
                                let _ = w.unminimize();
                                let _ = w.set_focus();
                            }
                        }
                        "open_picker" => toggle_picker_window(app, &target_c),
                        "quit" => {
                            if let Some(st) = app.try_state::<AppState>() {
                                let _ = backup::write_auto_backup(&st.db, &st.app_data_dir);
                            }
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .build(app);
            }

            let _ = backup::write_auto_backup(&db, &data_dir);

            app.manage(AppState {
                db,
                app_data_dir: data_dir,
                media_notify,
                last_target,
                http,
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let close_to_tray = window
                        .app_handle()
                        .try_state::<AppState>()
                        .and_then(|s| s.db.get_settings().ok())
                        .map(|s| s.close_to_tray)
                        .unwrap_or(true);
                    if close_to_tray {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            search_gifs,
            get_category_counts,
            toggle_favorite,
            update_gif_metadata,
            delete_gif,
            import_folder,
            import_files,
            copy_and_use_gif,
            hide_picker,
            show_picker,
            list_collections,
            create_collection,
            add_to_collection,
            remove_from_collection,
            rename_collection,
            delete_collection,
            get_settings,
            save_settings,
            clear_recent_history,
            test_klipy_key,
            match_owned_urls,
            get_backup_info,
            export_backup,
            restore_backup,
            factory_reset,
            get_ffmpeg_status,
            install_ffmpeg,
            prepare_drag_file,
            import_from_url,
            search_klipy_gifs,
            star_klipy_gif,
            use_klipy_gif,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mimora");
}
