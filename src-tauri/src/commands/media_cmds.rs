use crate::clipboard_win::ForegroundTarget;
use crate::db::{Database, GifItem, ImportSummary};
use crate::media::TenorRef;
use crate::providers::{ExternalGifResult, ExternalSearchResponse};
use crate::{clipboard_win, dispatch_paste_to_target, ffmpeg, logger, media, providers, toggle_picker_window, AppState};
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
    if !copy_to_library.unwrap_or(true) {
        let _ = app.asset_protocol_scope().allow_directory(&dir, true);
    }
    let db = state.db.clone();
    let copy_flag = copy_to_library.unwrap_or(true);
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
    import_custom_files(state, file_paths, None, None, None, None, Some(false))
}

#[tauri::command]
pub fn import_custom_files(
    state: State<'_, AppState>,
    file_paths: Vec<String>,
    title: Option<String>,
    universe: Option<String>,
    primary_vibe: Option<String>,
    extra_tags: Option<Vec<String>>,
    favorite: Option<bool>,
) -> Result<ImportSummary, String> {
    let mut summary = ImportSummary {
        imported: 0,
        duplicates: 0,
        failed: 0,
    };
    let clean_title = title.as_deref().map(str::trim).filter(|t| !t.is_empty());
    let single_file = file_paths.len() == 1;
    let tags = extra_tags.unwrap_or_default();
    let fav = favorite.unwrap_or(false);

    for p in file_paths {
        let path = PathBuf::from(&p);
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        if !matches!(
            ext.as_str(),
            "gif" | "mp4" | "webm" | "webp" | "apng" | "png" | "jpg" | "jpeg"
        ) {
            summary.failed += 1;
            continue;
        }
        match state.db.import_custom_file(
            &path,
            true,
            None,
            None,
            None,
            if single_file { clean_title } else { None },
            universe.as_deref(),
            primary_vibe.as_deref(),
            &tags,
        ) {
            Ok((gif_id, inserted)) => {
                if inserted {
                    summary.imported += 1;
                } else {
                    summary.duplicates += 1;
                }
                if fav {
                    let _ = state.db.set_favorite(&gif_id, true);
                }
            }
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

fn is_klipy_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.contains("://klipy.com/")
        || lower.contains(".klipy.com/")
        || lower.contains("://klipy.co/")
        || lower.contains(".klipy.co/")
}

#[tauri::command]
pub async fn import_from_url(
    state: State<'_, AppState>,
    url: String,
    favorite: Option<bool>,
    title: Option<String>,
    universe: Option<String>,
    primary_vibe: Option<String>,
    extra_tags: Option<Vec<String>>,
) -> Result<GifItem, String> {
    let tags = extra_tags.unwrap_or_default();
    let clean_title = title.as_deref().map(str::trim).filter(|t| !t.is_empty());

    // Keep KLIPY links strictly as bookmark references rather than downloading KLIPY bytes.
    if is_klipy_url(&url) {
        let trimmed = url.trim();
        let raw_slug = trimmed
            .split('?')
            .next()
            .unwrap_or(trimmed)
            .rsplit('/')
            .next()
            .unwrap_or("klipy-gif");
        let fallback_title = crate::logic_engine::make_clean_title(raw_slug);
        let gif_id = state.db.save_klipy_bookmark(
            raw_slug,
            clean_title.unwrap_or(&fallback_title),
            trimmed,
            trimmed,
            &tags,
            favorite.unwrap_or(false),
        )?;
        if let Some(u) = universe.as_deref().filter(|s| matches!(*s, "anime_cartoon" | "live_meme")) {
            let cur = state.db.get_gif(&gif_id)?;
            let _ = state.db.update_gif_metadata(
                &gif_id,
                &cur.title,
                u,
                primary_vibe.as_deref().unwrap_or(&cur.primary_vibe),
                &cur.tags,
            );
        } else if let Some(v) = primary_vibe.as_deref().filter(|s| !s.trim().is_empty()) {
            let cur = state.db.get_gif(&gif_id)?;
            let _ = state.db.update_gif_metadata(&gif_id, &cur.title, &cur.universe, v, &cur.tags);
        }
        if !favorite.unwrap_or(false) {
            let _ = state.db.set_favorite(&gif_id, false);
        }
        state.schedule_auto_backup();
        return state.db.get_gif(&gif_id);
    }

    let temp_dir = state.db.media_dir.join("_tmp");
    let dl = media::download_from_url(&state.http, &url, &temp_dir).await?;
    let share = dl.is_gif.then_some(dl.resolved_url.as_str());
    let res = state.db.import_custom_file(
        &dl.file_path,
        true,
        Some("url"),
        Some(&dl.resolved_url),
        share,
        clean_title,
        universe.as_deref(),
        primary_vibe.as_deref(),
        &tags,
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

// Keep the attachment alive long enough for the target app to read the clipboard.
async fn copy_klipy_attachment(state: &AppState, url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url).map_err(|_| "Invalid KLIPY media URL")?;
    let host = parsed.host_str().unwrap_or_default();
    if parsed.scheme() != "https" || !(host == "klipy.com" || host.ends_with(".klipy.com") || host == "klipy.co" || host.ends_with(".klipy.co")) {
        return Err("Untrusted KLIPY media URL".into());
    }
    let (ffmpeg_path, _) = ffmpeg::resolve_ffmpeg(&state.app_data_dir)
        .ok_or("FFmpeg is required to prepare this attachment")?;
    let temp_dir = state.db.media_dir.join("_tmp");
    let id = uuid::Uuid::new_v4();
    let source = temp_dir.join(format!("klipy-{id}.gif"));
    let output = temp_dir.join(format!("klipy-{id}.mp4"));
    let result = async {
        media::download(&state.http, url, &source).await?;
        let input = source.clone();
        let dest = output.clone();
        tokio::task::spawn_blocking(move || ffmpeg::convert_to_mp4(&ffmpeg_path, &input, &dest))
            .await.map_err(|e| e.to_string())??;
        clipboard_win::copy_file(&output.to_string_lossy())?;
        Ok::<(), String>(())
    }.await;
    let _ = std::fs::remove_file(&source);
    if result.is_err() {
        let _ = std::fs::remove_file(&output);
    } else {
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(600)).await;
            let _ = std::fs::remove_file(output);
        });
    }
    result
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
    let has_local_file = !item.local_path.trim().is_empty() && Path::new(&item.local_path).is_file();
    let remote_bookmark = item.source_provider.as_deref() == Some("klipy") && !has_local_file;

    let outcome = if remote_bookmark {
        let link = item
            .share_url
            .as_deref()
            .or(item.source_url.as_deref())
            .filter(|u| !u.trim().is_empty())
            .ok_or_else(|| "KLIPY bookmark reference has no valid URL".to_string())?;
        if is_picker && target.is_whatsapp_or_telegram() && mode != "link"
            && copy_klipy_attachment(&state, link).await.is_ok() {
            "mp4".to_string()
        } else {
            clipboard_win::copy_text(link)?;
            "link".to_string()
        }
    } else if (mode == "link" && item.share_url.is_some())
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

    if let Err(err) = state.db.record_usage(&gif_id) {
        logger::warn(&format!("Failed to record reaction usage: {err}"));
    } else {
        state.schedule_auto_backup();
        let _ = app.emit("library-changed", ());
    }
    if is_picker {
        dispatch_paste_to_target(&app, &target, settings.auto_paste);
    }
    Ok(outcome)
}

#[tauri::command]
pub async fn prepare_drag_file(state: State<'_, AppState>, gif_id: String) -> Result<String, String> {
    let item = state.db.get_gif(&gif_id)?;
    if item.local_path.trim().is_empty() {
        return Err("Remote KLIPY bookmarks share directly via URL without local file downloads.".into());
    }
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
    let customer_id = state.db.get_or_create_klipy_customer_id().ok();
    providers::search_klipy(
        &state.http,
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
    let gif_id = state.db.save_klipy_bookmark(
        &item.id,
        &item.title,
        &item.preview_url,
        &item.download_url,
        &item.tags,
        true,
    )?;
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

    let outcome = if from_p && target.is_whatsapp_or_telegram() && settings.paste_mode != "link"
        && copy_klipy_attachment(&state, &item.download_url).await.is_ok() {
        "mp4"
    } else {
        clipboard_win::copy_text(&item.download_url)?;
        "link"
    };

    let history = state.db.save_klipy_bookmark(
        &item.id,
        &item.title,
        &item.preview_url,
        &item.download_url,
        &item.tags,
        false,
    ).and_then(|gif_id| state.db.record_usage(&gif_id));
    if let Err(err) = history {
        logger::warn(&format!("Failed to record KLIPY usage: {err}"));
    } else {
        state.schedule_auto_backup();
        let _ = app.emit("library-changed", ());
    }

    if from_p {
        dispatch_paste_to_target(&app, &target, settings.auto_paste);
    }
    Ok(outcome.to_string())
}
