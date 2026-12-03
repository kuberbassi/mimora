mod backup;
mod clipboard_win;
mod commands;
mod db;
mod ffmpeg;
mod logic_engine;
mod media;
mod providers;

use clipboard_win::ForegroundTarget;
use db::{Database, MediaJob};
use media::TenorRef;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, RunEvent, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio::sync::Notify;

static ALLOW_EXIT: AtomicBool = AtomicBool::new(false);

pub struct AppState {
    pub db: Arc<Database>,
    pub app_data_dir: PathBuf,
    pub media_notify: Arc<Notify>,
    pub last_target: Arc<Mutex<ForegroundTarget>>,
    pub http: reqwest::Client,
}

fn configure_webview2_memory_args() {
    let extra = "--disk-cache-size=52428800 --disable-features=BackForwardCache --js-flags=--max-old-space-size=192";
    let merged = match std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
        Ok(existing) if !existing.trim().is_empty() => format!("{existing} {extra}"),
        _ => extra.to_string(),
    };
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", merged);
}

#[cfg(windows)]
pub(crate) fn trim_working_set() {
    use windows::Win32::System::Threading::{GetCurrentProcess, SetProcessWorkingSetSize};
    unsafe {
        let _ = SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX);
    }
}

#[cfg(not(windows))]
pub(crate) fn trim_working_set() {}

pub(crate) fn open_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        return;
    }
    if let Some(cfg) = app.config().app.windows.iter().find(|w| w.label == "main") {
        if let Ok(w) = WebviewWindowBuilder::from_config(app, cfg).and_then(|b| b.build()) {
            let _ = w.show();
            let _ = w.set_focus();
        }
    }
}

pub(crate) fn hide_picker_window(app: &AppHandle) {
    if let Some(picker) = app.get_webview_window("picker") {
        let _ = picker.emit("picker-closed", ());
        let _ = picker.hide();
    }
    trim_working_set();
}

pub(crate) fn dispatch_paste_to_target(app: &AppHandle, target: &ForegroundTarget, auto_paste: bool) {
    hide_picker_window(app);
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

pub(crate) fn toggle_picker_window(app: &AppHandle, last_target: &Arc<Mutex<ForegroundTarget>>) {
    if let Some(picker) = app.get_webview_window("picker") {
        let is_visible = picker.is_visible().unwrap_or(false);
        if is_visible {
            hide_picker_window(app);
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

pub(crate) fn register_shortcut(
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

    let state = if poster_out.is_some() || gif_out.is_some() { 1 } else { 2 };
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
    configure_webview2_memory_args();

    let app = tauri::Builder::default()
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
                        cwd.parent().map(|p| p.join("exported-gifs")).unwrap_or_default(),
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

            let target_c = last_target.clone();
            if let Some(icon) = app.default_window_icon().cloned() {
                let _ = TrayIconBuilder::new()
                    .icon(icon)
                    .menu(&menu)
                    .tooltip("Mimora - Local GIF Library")
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            open_main_window(tray.app_handle());
                        }
                    })
                    .on_menu_event(move |app, event| match event.id.as_ref() {
                        "open_main" => open_main_window(app),
                        "open_picker" => toggle_picker_window(app, &target_c),
                        "quit" => {
                            ALLOW_EXIT.store(true, Ordering::Relaxed);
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
                if let WindowEvent::CloseRequested { .. } = event {
                    let close_to_tray = window
                        .app_handle()
                        .try_state::<AppState>()
                        .and_then(|s| s.db.get_settings().ok())
                        .map(|s| s.close_to_tray)
                        .unwrap_or(true);
                    if !close_to_tray {
                        ALLOW_EXIT.store(true, Ordering::Relaxed);
                    }
                    // Allow main window to destroy on close so WebView2 memory returns to zero in tray
                    trim_working_set();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::library_cmds::search_gifs,
            commands::library_cmds::get_category_counts,
            commands::library_cmds::toggle_favorite,
            commands::library_cmds::update_gif_metadata,
            commands::library_cmds::delete_gif,
            commands::library_cmds::clear_recent_history,
            commands::library_cmds::list_collections,
            commands::library_cmds::create_collection,
            commands::library_cmds::add_to_collection,
            commands::library_cmds::remove_from_collection,
            commands::library_cmds::rename_collection,
            commands::library_cmds::delete_collection,
            commands::media_cmds::import_folder,
            commands::media_cmds::import_files,
            commands::media_cmds::import_from_url,
            commands::media_cmds::copy_and_use_gif,
            commands::media_cmds::prepare_drag_file,
            commands::media_cmds::hide_picker,
            commands::media_cmds::show_picker,
            commands::media_cmds::match_owned_urls,
            commands::media_cmds::search_klipy_gifs,
            commands::media_cmds::star_klipy_gif,
            commands::media_cmds::use_klipy_gif,
            commands::settings_cmds::get_settings,
            commands::settings_cmds::save_settings,
            commands::settings_cmds::test_klipy_key,
            commands::settings_cmds::get_backup_info,
            commands::settings_cmds::export_backup,
            commands::settings_cmds::restore_backup,
            commands::settings_cmds::factory_reset,
            commands::settings_cmds::get_ffmpeg_status,
            commands::settings_cmds::install_ffmpeg,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Mimora");

    app.run(|app_handle, event| {
        if let RunEvent::ExitRequested { api, code, .. } = event {
            if code.is_none() && !ALLOW_EXIT.load(Ordering::Relaxed) {
                let keep_tray = app_handle
                    .try_state::<AppState>()
                    .and_then(|s| s.db.get_settings().ok())
                    .map(|s| s.close_to_tray)
                    .unwrap_or(true);
                if keep_tray {
                    api.prevent_exit();
                }
            }
        }
    });
}
