use crate::clipboard_win::ForegroundTarget;
use crate::db::{Database, GifItem, ImportSummary};
use crate::media::TenorRef;
use crate::providers::{ExternalGifResult, ExternalSearchResponse};
use crate::{clipboard_win, dispatch_paste_to_target, ffmpeg, logger, media, providers, toggle_picker_window, AppState};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportProgressPayload {
    scanned: usize,
    file: String,
}

#[tauri::command]
pub async fn import_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    folder_path: String,
    copy_to_library: Option<bool>,
) -> Result<ImportSummary, String> {
    let trimmed = folder_path.trim();
    if trimmed.is_empty() {
        return Err("Folder path cannot be empty".into());
    }
    let dir = PathBuf::from(trimmed);
    if !dir.is_dir() {
        return Err("Selected folder does not exist".into());
    }
    if !copy_to_library.unwrap_or(false) {
        let _ = app.asset_protocol_scope().allow_directory(&dir, true);
    }
    let db = state.db.clone();
    let copy_flag = copy_to_library.unwrap_or(false);
    let app_c = app.clone();
    let summary = tokio::task::spawn_blocking(move || {
        db.import_folder_with_progress(&dir, copy_flag, |scanned, name| {
            let _ = app_c.emit(
                "import-progress",
                ImportProgressPayload {
                    scanned,
                    file: name.to_string(),
                },
            );
        })
    })
    .await
    .map_err(|e| format!("Import task interrupted: {e}"))??;

    logger::info(&format!(
        "Imported folder '{}': {} new, {} duplicates, {} failed",
        folder_path, summary.imported, summary.duplicates, summary.failed
    ));
    state.media_notify.notify_one();
    state.schedule_auto_backup();
    Ok(summary)
}

#[tauri::command]
pub fn import_files(state: State<'_, AppState>, file_paths: Vec<String>) -> Result<ImportSummary, String> {
    let mut summary = ImportSummary {
        imported: 0,
        duplicates: 0,
        failed: 0,
    };
    for p in file_paths {
        match state
            .db
            .import_single_file(&PathBuf::from(&p), true, None, None, None, &[])
        {
            Ok((_, true)) => summary.imported += 1,
            Ok((_, false)) => summary.duplicates += 1,
            Err(err) => {
                logger::warn(&format!("Failed to import file '{p}': {err}"));
                summary.failed += 1;
            }
        }
    }
    state.media_notify.notify_one();
    state.schedule_auto_backup();
    Ok(summary)
}

#[tauri::command]
pub async fn import_from_url(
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
    state.schedule_auto_backup();
    state.db.get_gif(&gif_id)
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
pub async fn copy_and_use_gif(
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

#[tauri::command]
pub async fn prepare_drag_file(state: State<'_, AppState>, gif_id: String) -> Result<String, String> {
    let item = state.db.get_gif(&gif_id)?;
    ensure_gif_file(&state.db, &state.http, &state.app_data_dir, &item).await
}

#[tauri::command]
pub fn hide_picker(app: AppHandle) -> Result<(), String> {
    crate::hide_picker_window(&app);
    Ok(())
}

#[tauri::command]
pub async fn show_picker(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    toggle_picker_window(&app, &state.last_target);
    Ok(())
}

#[tauri::command]
pub fn picker_ready(app: AppHandle) -> Result<bool, String> {
    Ok(crate::mark_picker_ready(&app))
}

#[tauri::command]
pub fn match_owned_urls(
    state: State<'_, AppState>,
    urls: Vec<String>,
) -> Result<HashMap<String, String>, String> {
    state.db.match_owned_urls(&urls)
}

#[tauri::command]
pub async fn search_klipy_gifs(
    state: State<'_, AppState>,
    query: String,
    page: Option<usize>,
) -> Result<ExternalSearchResponse, String> {
    let settings = state.db.get_settings()?;
    let customer_id = state.db.get_or_create_klipy_customer_id().ok();
    providers::search_klipy(
        &state.http,
        &settings.klipy_api_key,
        &query,
        page.unwrap_or(1),
        36,
        customer_id.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn star_klipy_gif(
    app: AppHandle,
    state: State<'_, AppState>,
    item: ExternalGifResult,
) -> Result<String, String> {
    if let Some(existing_id) = state.db.find_id_by_source_url(&item.download_url)? {
        state.db.set_favorite(&existing_id, true)?;
        state.schedule_auto_backup();
        let _ = app.emit("library-changed", ());
        return Ok(existing_id);
    }

    let temp_dir = state.db.media_dir.join("_tmp");
    let downloaded = providers::download_to_temp(&state.http, &item.download_url, &item.title, &temp_dir).await?;
    let res = state.db.import_single_file_with_title(
        &downloaded,
        true,
        Some("klipy"),
        Some(&item.download_url),
        Some(&item.download_url),
        Some(&item.title),
        &item.tags,
    );
    let _ = std::fs::remove_file(&downloaded);
    let (gif_id, _) = res?;
    state.db.set_favorite(&gif_id, true)?;
    state.media_notify.notify_one();
    state.schedule_auto_backup();
    let _ = app.emit("library-changed", ());
    Ok(gif_id)
}

#[tauri::command]
pub async fn use_klipy_gif(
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
        let url_hash = &hex::encode(Sha256::digest(item.download_url.as_bytes()))[..12];
        let use_mp4 = mode == "mp4" || (mode == "smart" && target.is_whatsapp_or_telegram());
        if use_mp4 {
            let cached_mp4 = temp_dir.join(format!("klipy-{url_hash}.mp4"));
            if cached_mp4.is_file() {
                clipboard_win::copy_file(&cached_mp4.to_string_lossy())?;
                "mp4".to_string()
            } else {
                let transient =
                    providers::download_to_temp(&state.http, &item.download_url, &item.title, &temp_dir)
                        .await?;
                if let Some((ff, _)) = ffmpeg::resolve_ffmpeg(&state.app_data_dir) {
                    let src_c = transient.clone();
                    let dst_c = cached_mp4.clone();
                    let conv = tokio::task::spawn_blocking(move || ffmpeg::convert_to_mp4(&ff, &src_c, &dst_c))
                        .await
                        .map(|r| r.is_ok())
                        .unwrap_or(false);
                    if conv && cached_mp4.is_file() {
                        let _ = std::fs::remove_file(&transient);
                        clipboard_win::copy_file(&cached_mp4.to_string_lossy())?;
                        "mp4".to_string()
                    } else {
                        clipboard_win::copy_file(&transient.to_string_lossy())?;
                        "file".to_string()
                    }
                } else {
                    clipboard_win::copy_file(&transient.to_string_lossy())?;
                    "file".to_string()
                }
            }
        } else {
            let transient =
                providers::download_to_temp(&state.http, &item.download_url, &item.title, &temp_dir)
                    .await?;
            clipboard_win::copy_file(&transient.to_string_lossy())?;
            "file".to_string()
        }
    };

    if from_p {
        dispatch_paste_to_target(&app, &target, settings.auto_paste);
    }
    Ok(outcome)
}
