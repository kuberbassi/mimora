mod clipboard_win;
mod db;
mod logic_engine;
mod media;
mod providers;

use clipboard_win::ForegroundTarget;
use db::{AppSettings, CategoryCounts, Collection, Database, GifItem, ImportSummary, MediaJob, SearchResponse};
use media::TenorRef;
use providers::{ExternalGifResult, ExternalSearchResponse};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio::sync::Notify;

pub struct AppState {
    pub db: Arc<Database>,
    pub media_notify: Arc<Notify>,
    pub last_target: Arc<Mutex<ForegroundTarget>>,
    pub http: reqwest::Client,
}

#[tauri::command]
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
    state.db.search_gifs(
        query.as_deref(),
        universe.as_deref(),
        vibe.as_deref(),
        source_type.as_deref(),
        favorites_only.unwrap_or(false),
        recent_only.unwrap_or(false),
        collection_id.as_deref(),
    )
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
    state.db.toggle_favorite(&gif_id)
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
        .update_gif_metadata(&gif_id, &title, &universe, &primary_vibe, &tags)
}

#[tauri::command]
fn delete_gif(state: State<'_, AppState>, gif_id: String) -> Result<(), String> {
    state.db.delete_gif(&gif_id)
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
        let mp4_file = ensure_mp4_file(&state.db, &state.http, &item).await?;
        clipboard_win::copy_file(&mp4_file)?;
        "mp4".to_string()
    } else {
        let gif_file = ensure_gif_file(&state.db, &state.http, &item).await?;
        clipboard_win::copy_file(&gif_file)?;
        "file".to_string()
    };

    let _ = state.db.record_usage(&gif_id);

    if is_picker {
        if let Some(picker) = app.get_webview_window("picker") {
            let _ = picker.hide();
        }
        if settings.auto_paste {
            let hwnd = target.hwnd;
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(75));
                clipboard_win::focus(hwnd);
                std::thread::sleep(std::time::Duration::from_millis(65));
                clipboard_win::send_ctrl_v();
            });
        }
    }

    Ok(outcome)
}

async fn ensure_mp4_file(
    db: &Database,
    http: &reqwest::Client,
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
    if let Some(src) = &item.source_url {
        if let Some(tref) = TenorRef::parse(src) {
            let dest = db.media_dir.join("mp4s").join(format!("{}.mp4", item.id));
            if media::download(http, &tref.mp4(), &dest).await.is_ok() {
                let s = dest.to_string_lossy().to_string();
                let _ = db.set_mp4_path(&item.id, &s);
                return Ok(s);
            }
        }
    }
    Ok(item.local_path.clone())
}

/// Ensures we have a real .gif file for clipboard CF_HDROP so chat apps never treat it as a video attachment.
async fn ensure_gif_file(
    db: &Database,
    http: &reqwest::Client,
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
    if let Some(src) = &item.source_url {
        if let Some(tref) = TenorRef::parse(src) {
            let dest = db.media_dir.join("gifs").join(format!("{}.gif", item.id));
            // Try medium ~360px GIF first, fall back to ~165px if needed
            for url in [tref.medium_gif(), tref.tiny_gif(), tref.share_gif()] {
                if media::download(http, &url, &dest).await.is_ok() {
                    let s = dest.to_string_lossy().to_string();
                    let _ = db.set_gif_path(&item.id, &s);
                    return Ok(s);
                }
            }
        }
    }
    Ok(item.local_path.clone())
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
    state.db.save_settings(&settings)?;
    let _ = register_shortcut(&app, &settings.shortcut, state.last_target.clone());
    Ok(())
}

#[tauri::command]
async fn search_klipy_gifs(
    state: State<'_, AppState>,
    query: String,
    page: Option<usize>,
) -> Result<ExternalSearchResponse, String> {
    let settings = state.db.get_settings()?;
    providers::search_klipy(&settings.klipy_api_key, &query, page.unwrap_or(1), 36).await
}

#[tauri::command]
async fn star_klipy_gif(
    state: State<'_, AppState>,
    item: ExternalGifResult,
) -> Result<String, String> {
    let temp_dir = state.db.media_dir.join("_tmp");
    let downloaded = providers::download_to_temp(&item.download_url, &item.title, &temp_dir).await?;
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
    Ok(gif_id)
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

async fn process_job(db: &Database, http: &reqwest::Client, job: MediaJob) {
    let poster_dest = db.media_dir.join("posters").join(format!("{}.png", job.id));

    let mut poster_out: Option<String> = poster_dest
        .is_file()
        .then(|| poster_dest.to_string_lossy().to_string());

    if let Some(src) = &job.source_url {
        if let Some(tref) = TenorRef::parse(src) {
            if poster_out.is_none()
                && media::download(http, &tref.poster(), &poster_dest)
                    .await
                    .is_ok()
            {
                poster_out = Some(poster_dest.to_string_lossy().to_string());
            }
        }
    }

    if poster_out.is_none() && !job.mime_type.starts_with("video/") {
        let jpg_dest = db.media_dir.join("posters").join(format!("{}.jpg", job.id));
        if media::local_poster(Path::new(&job.local_path), &jpg_dest).is_ok() {
            poster_out = Some(jpg_dest.to_string_lossy().to_string());
        }
    }

    let state = if poster_out.is_some() { 1 } else { 2 };
    let _ = db.set_media(&job.id, poster_out.as_deref(), None, state);
}

fn spawn_media_worker(
    app: AppHandle,
    db: Arc<Database>,
    http: reqwest::Client,
    notify: Arc<Notify>,
) {
    tauri::async_runtime::spawn(async move {
        let sem = Arc::new(tokio::sync::Semaphore::new(6));
        loop {
            let jobs = db.pending_media(24).unwrap_or_default();
            if jobs.is_empty() {
                notify.notified().await;
                continue;
            }
            let mut handles = Vec::with_capacity(jobs.len());
            for job in jobs {
                let permit = sem.clone().acquire_owned().await;
                let db_c = db.clone();
                let http_c = http.clone();
                handles.push(tokio::spawn(async move {
                    let _p = permit;
                    process_job(&db_c, &http_c, job).await;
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
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            let db = Arc::new(Database::init(&data_dir).expect("failed to init sqlite"));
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

            spawn_media_worker(app.handle().clone(), db.clone(), http.clone(), media_notify.clone());

            let settings = db.get_settings().unwrap_or_default();
            let _ = register_shortcut(app.handle(), &settings.shortcut, last_target.clone());

            #[cfg(target_os = "windows")]
            {
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = window_vibrancy::apply_acrylic(&main_win, Some((10, 6, 26, 165)));
                }
                // Picker stays pure transparent WebView2 so only the squircle glass shape renders with zero rectangular HWND box
            }

            let open_main = MenuItem::with_id(app, "open_main", "Open Mimora", true, None::<&str>)?;
            let open_picker =
                MenuItem::with_id(app, "open_picker", "Quick Picker (Ctrl+Shift+G)", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Mimora", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_main, &open_picker, &quit])?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let target_c = last_target.clone();
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .menu(&menu)
                    .tooltip("Mimora | Universal GIF Library")
                    .on_menu_event(move |app, event| match event.id.as_ref() {
                        "open_main" => {
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.show();
                                let _ = w.set_focus();
                            }
                        }
                        "open_picker" => toggle_picker_window(app, &target_c),
                        "quit" => app.exit(0),
                        _ => {}
                    })
                    .build(app);
            }

            app.manage(AppState {
                db,
                media_notify,
                last_target,
                http,
            });
            Ok(())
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
            search_klipy_gifs,
            star_klipy_gif,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mimora");
}
