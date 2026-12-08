mod backup;
mod clipboard_win;
mod commands;
mod db;
mod ffmpeg;
mod gdrive;
mod klipy_cred;
mod logger;
mod logic_engine;
mod media;
mod providers;
mod startup;
mod updater;
mod webview_opt;

use clipboard_win::ForegroundTarget;
use db::{Database, MediaJob};
use media::TenorRef;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, RunEvent, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tokio::sync::Notify;

const TRAY_ID: &str = "mimora-tray";

static ALLOW_EXIT: AtomicBool = AtomicBool::new(false);
static PICKER_GEN: AtomicU64 = AtomicU64::new(0);
static TRAY_LEFT_GEN: AtomicU64 = AtomicU64::new(0);
static TRAY_SUPPRESS_LEFT_UP: AtomicBool = AtomicBool::new(false);
static MAIN_MINIMIZED: AtomicBool = AtomicBool::new(false);
static MAIN_SPAWNING: AtomicBool = AtomicBool::new(false);
static PICKER_SPAWNING: AtomicBool = AtomicBool::new(false);
static PICKER_SHOULD_SHOW: AtomicBool = AtomicBool::new(false);
static PICKER_READY: AtomicBool = AtomicBool::new(false);
static UPDATE_BUSY: AtomicBool = AtomicBool::new(false);
static TRAY_STATUS_GEN: AtomicU64 = AtomicU64::new(0);

pub struct AppState {
    pub db: Arc<Database>,
    pub app_data_dir: PathBuf,
    pub media_notify: Arc<Notify>,
    pub backup_notify: Arc<Notify>,
    pub last_target: Arc<Mutex<ForegroundTarget>>,
    pub latest_update: Arc<Mutex<Option<updater::UpdateInfo>>>,
    pub tray_picker_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    pub tray_startup_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    pub tray_auto_update_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
    pub tray_check_update_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    pub tray_sync_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    pub http: reqwest::Client,
}

struct UpdateBusyGuard;

impl UpdateBusyGuard {
    fn try_acquire() -> Option<Self> {
        UPDATE_BUSY
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::Relaxed)
            .ok()
            .map(|_| Self)
    }
}

impl Drop for UpdateBusyGuard {
    fn drop(&mut self) {
        UPDATE_BUSY.store(false, Ordering::SeqCst);
    }
}

impl AppState {
    pub fn schedule_auto_backup(&self) {
        self.backup_notify.notify_one();
    }
}

fn configure_webview2_memory_args() {
    let extra = "--disk-cache-size=41943040 --media-cache-size=41943040 --disable-features=BackForwardCache";
    let merged = match std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
        Ok(existing) if !existing.trim().is_empty() => format!("{existing} {extra}"),
        _ => extra.to_string(),
    };
    std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", merged);
}

pub(crate) fn trim_working_set() {
    webview_opt::trim_process_tree();
}

pub(crate) fn schedule_post_destroy_trim() {
    tauri::async_runtime::spawn(async {
        tokio::time::sleep(std::time::Duration::from_millis(180)).await;
        trim_working_set();
    });
}

pub(crate) fn exit_app_cleanly(app: &AppHandle) {
    ALLOW_EXIT.store(true, Ordering::Relaxed);
    if let Some(st) = app.try_state::<AppState>() {
        let _ = backup::write_auto_backup(&st.db, &st.app_data_dir);
        let _ = st.db.checkpoint_wal();
    }
    app.exit(0);
}

pub(crate) fn update_tray_shortcut(app: &AppHandle, shortcut: &str) {
    if let Some(st) = app.try_state::<AppState>() {
        if let Ok(guard) = st.tray_picker_item.lock() {
            if let Some(item) = guard.as_ref() {
                let label = format!("Quick Picker ({})", shortcut.replace("CommandOrControl", "Ctrl"));
                let _ = item.set_text(label);
            }
        }
    }
}

pub(crate) fn update_tray_startup(app: &AppHandle, enabled: bool) {
    if let Some(st) = app.try_state::<AppState>() {
        if let Ok(guard) = st.tray_startup_item.lock() {
            if let Some(item) = guard.as_ref() {
                let item_c = item.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = item_c.set_checked(enabled);
                });
            }
        }
    }
}

pub(crate) fn update_tray_auto_update(app: &AppHandle, enabled: bool) {
    if let Some(st) = app.try_state::<AppState>() {
        if let Ok(guard) = st.tray_auto_update_item.lock() {
            if let Some(item) = guard.as_ref() {
                let item_c = item.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = item_c.set_checked(enabled);
                });
            }
        }
    }
}

pub(crate) fn update_tray_check_status(app: &AppHandle, label: &str, enabled: bool) {
    if let Some(st) = app.try_state::<AppState>() {
        if let Ok(guard) = st.tray_check_update_item.lock() {
            if let Some(item) = guard.as_ref() {
                let item_c = item.clone();
                let label_s = label.to_string();
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = item_c.set_text(label_s);
                    let _ = item_c.set_enabled(enabled);
                });
            }
        }
    }
}

fn format_tray_sync_label(status: &gdrive::GoogleDriveStatus) -> (String, bool) {
    if !status.connected {
        return ("Sync to Drive (Not connected)".to_string(), false);
    }
    if let Some(ts) = status.last_sync_at.as_deref() {
        let formatted = chrono::DateTime::parse_from_rfc3339(ts)
            .map(|dt| dt.with_timezone(&chrono::Local).format("%d %b, %H:%M").to_string())
            .unwrap_or_else(|_| ts.to_string());
        return (format!("Sync to Drive (Last: {formatted})"), true);
    }
    ("Sync to Drive (Never synced)".to_string(), true)
}

pub(crate) fn update_tray_sync_status(app: &AppHandle) {
    if let Some(st) = app.try_state::<AppState>() {
        let status = gdrive::get_status(&st.app_data_dir);
        let (label, enabled) = format_tray_sync_label(&status);
        if let Ok(guard) = st.tray_sync_item.lock() {
            if let Some(item) = guard.as_ref() {
                let item_c = item.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = item_c.set_text(label);
                    let _ = item_c.set_enabled(enabled);
                });
            }
        }
    }
}

pub(crate) fn update_tray_download_progress(app: &AppHandle, version: &str, stage: &str, percent: u8) {
    let label = match stage {
        "verifying" => format!("Verifying Update v{version}..."),
        "launching" => format!("Applying Update v{version}..."),
        _ => format!("Downloading v{version} ({percent}%)..."),
    };
    update_tray_check_status(app, &label, false);
}

fn idle_check_label(latest: Option<&updater::UpdateInfo>) -> String {
    match latest {
        Some(info) if info.update_available && info.download_url.is_some() => {
            format!("Install Update v{}", info.latest_version)
        }
        _ => "Check for Updates".to_string(),
    }
}

fn schedule_tray_status_reset(app: AppHandle) {
    let gen_id = TRAY_STATUS_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(4)).await;
        if TRAY_STATUS_GEN.load(Ordering::SeqCst) != gen_id || UPDATE_BUSY.load(Ordering::Relaxed) {
            return;
        }
        let cached = app
            .try_state::<AppState>()
            .and_then(|st| st.latest_update.lock().ok().and_then(|g| g.clone()));
        let label = idle_check_label(cached.as_ref());
        update_tray_check_status(&app, &label, true);
    });
}

async fn apply_update_inner(app: &AppHandle, info: &updater::UpdateInfo) -> Result<(), String> {
    let st = app
        .try_state::<AppState>()
        .ok_or_else(|| "Application state is unavailable".to_string())?;
    let version = app.package_info().version.to_string();

    TRAY_STATUS_GEN.fetch_add(1, Ordering::SeqCst);
    let _ = app.emit("update-installing", true);
    update_tray_download_progress(app, &info.latest_version, "downloading", 0);
    logger::info(&format!(
        "Downloading Mimora update v{} -> v{}",
        version, info.latest_version
    ));

    let installer_path =
        match updater::download_installer(app, &st.app_data_dir, info, &version).await {
            Ok(p) => p,
            Err(err) => {
                logger::error(&format!("Update download failed: {err}"));
                let _ = app.emit("update-installing", false);
                let _ = app.emit("update-error", err.clone());
                let fallback = idle_check_label(Some(info));
                update_tray_check_status(app, &fallback, true);
                return Err(err);
            }
        };

    if let Err(err) = backup::write_auto_backup(&st.db, &st.app_data_dir) {
        logger::error(&format!("Pre-update backup failed: {err}"));
    }
    let _ = st.db.checkpoint_wal();

    if let Err(err) = updater::spawn_installer(&installer_path) {
        logger::error(&format!("Installer launch failed: {err}"));
        let _ = app.emit("update-installing", false);
        let _ = app.emit("update-error", err.clone());
        let fallback = idle_check_label(Some(info));
        update_tray_check_status(app, &fallback, true);
        return Err(err);
    }

    exit_app_cleanly(app);
    Ok(())
}

pub(crate) async fn check_update_with_lock(app: &AppHandle) -> Result<updater::UpdateInfo, String> {
    let _guard = UpdateBusyGuard::try_acquire()
        .ok_or_else(|| "An update check or installation is already running".to_string())?;
    let st = app
        .try_state::<AppState>()
        .ok_or_else(|| "Application state is unavailable".to_string())?;
    let version = app.package_info().version.to_string();

    TRAY_STATUS_GEN.fetch_add(1, Ordering::SeqCst);
    let _ = app.emit("update-checking", true);
    update_tray_check_status(app, "Checking for Updates...", false);

    let res = updater::check_for_update(&st.http, &version).await;
    let _ = app.emit("update-checking", false);

    match res {
        Ok(info) => {
            if let Ok(mut guard) = st.latest_update.lock() {
                *guard = Some(info.clone());
            }
            let _ = app.emit("update-checked", info.clone());
            if info.update_available {
                let _ = app.emit("update-available", info.clone());
                let label = idle_check_label(Some(&info));
                update_tray_check_status(app, &label, true);
            } else {
                update_tray_check_status(app, &format!("Up to date (v{version})"), true);
                schedule_tray_status_reset(app.clone());
            }
            Ok(info)
        }
        Err(err) => {
            update_tray_check_status(app, "Update Check Failed", true);
            schedule_tray_status_reset(app.clone());
            Err(err)
        }
    }
}

pub(crate) async fn install_update_with_lock(
    app: &AppHandle,
    info: &updater::UpdateInfo,
) -> Result<(), String> {
    let _guard = UpdateBusyGuard::try_acquire()
        .ok_or_else(|| "An update check or installation is already running".to_string())?;
    apply_update_inner(app, info).await
}

pub(crate) async fn run_update_cycle(
    app: AppHandle,
    auto_install_override: Option<bool>,
    surface_errors: bool,
) {
    let Some(_guard) = UpdateBusyGuard::try_acquire() else {
        return;
    };
    let Some(st) = app.try_state::<AppState>() else {
        return;
    };
    let version = app.package_info().version.to_string();

    TRAY_STATUS_GEN.fetch_add(1, Ordering::SeqCst);
    let _ = app.emit("update-checking", true);
    update_tray_check_status(&app, "Checking for Updates...", false);

    let res = updater::check_for_update(&st.http, &version).await;
    let _ = app.emit("update-checking", false);

    let info = match res {
        Ok(i) => i,
        Err(err) => {
            logger::warn(&format!("Update check failed: {err}"));
            if surface_errors {
                let _ = app.emit("update-error", err);
                update_tray_check_status(&app, "Update Check Failed", true);
                schedule_tray_status_reset(app);
            } else {
                let cached = st.latest_update.lock().ok().and_then(|g| g.clone());
                let label = idle_check_label(cached.as_ref());
                update_tray_check_status(&app, &label, true);
            }
            return;
        }
    };

    if let Ok(mut guard) = st.latest_update.lock() {
        *guard = Some(info.clone());
    }
    let _ = app.emit("update-checked", info.clone());

    if !info.update_available {
        if surface_errors {
            update_tray_check_status(&app, &format!("Up to date (v{version})"), true);
            schedule_tray_status_reset(app);
        } else {
            update_tray_check_status(&app, "Check for Updates", true);
        }
        return;
    }

    let auto_install = auto_install_override.unwrap_or_else(|| {
        st.db
            .get_settings()
            .map(|s| s.auto_update_check)
            .unwrap_or(false)
    });

    let _ = app.emit("update-available", info.clone());

    if auto_install && info.download_url.is_some() {
        let _ = apply_update_inner(&app, &info).await;
    } else {
        let label = idle_check_label(Some(&info));
        update_tray_check_status(&app, &label, true);
    }
}

pub(crate) fn trigger_auto_update_background(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        run_update_cycle(app, Some(true), false).await;
    });
}

pub(crate) fn open_main_window(app: &AppHandle) {
    MAIN_MINIMIZED.store(false, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window("main") {
        let app_c = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(win) = app_c.get_webview_window("main") {
                webview_opt::resume_for_active(&win);
                let _ = win.unminimize();
                let _ = win.show();
                let _ = win.set_focus();
                let _ = win.emit("main-minimized", false);
            }
        });
        let _ = w;
        return;
    }

    if MAIN_SPAWNING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::Relaxed)
        .is_err()
    {
        return;
    }

    let Some(cfg) = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
    else {
        MAIN_SPAWNING.store(false, Ordering::SeqCst);
        return;
    };

    // Always build WebviewWindows off the Win32 UI thread so WebView2 COM init cannot deadlock.
    let app_spawn = app.clone();
    tauri::async_runtime::spawn(async move {
        match WebviewWindowBuilder::from_config(&app_spawn, &cfg).and_then(|b| b.visible(true).build()) {
            Ok(w) => {
                let _ = w.show();
                let _ = w.set_focus();
            }
            Err(err) => {
                logger::error(&format!("Failed to build main window: {err}"));
            }
        }
        MAIN_SPAWNING.store(false, Ordering::SeqCst);
    });
}

fn schedule_picker_idle_cleanup(app: AppHandle, gen_id: u64) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(220)).await;
        if PICKER_GEN.load(Ordering::Relaxed) != gen_id {
            return;
        }
        let app_s = app.clone();
        let _ = app.run_on_main_thread(move || {
            if PICKER_GEN.load(Ordering::Relaxed) != gen_id {
                return;
            }
            if let Some(picker) = app_s.get_webview_window("picker") {
                if !picker.is_visible().unwrap_or(false) {
                    webview_opt::suspend_for_idle(&picker);
                    webview_opt::trim_process_tree();
                }
            }
        });

        let main_open = app.get_webview_window("main").is_some();
        let destroy_delay_ms = if main_open { 35_000 } else { 4_000 };
        tokio::time::sleep(std::time::Duration::from_millis(destroy_delay_ms)).await;
        if PICKER_GEN.load(Ordering::Relaxed) != gen_id {
            return;
        }
        let app_d = app.clone();
        let _ = app.run_on_main_thread(move || {
            if PICKER_GEN.load(Ordering::Relaxed) != gen_id {
                return;
            }
            if let Some(picker) = app_d.get_webview_window("picker") {
                if !picker.is_visible().unwrap_or(false) {
                    PICKER_READY.store(false, Ordering::SeqCst);
                    PICKER_SHOULD_SHOW.store(false, Ordering::SeqCst);
                    let _ = picker.destroy();
                    webview_opt::trim_process_tree();
                }
            }
        });
    });
}

pub(crate) fn hide_picker_window(app: &AppHandle) {
    PICKER_SHOULD_SHOW.store(false, Ordering::SeqCst);
    let gen_id = PICKER_GEN.fetch_add(1, Ordering::Relaxed) + 1;
    if let Some(picker) = app.get_webview_window("picker") {
        let _ = picker.emit("picker-closed", ());
        let _ = picker.hide();
    }
    schedule_picker_idle_cleanup(app.clone(), gen_id);
}

pub(crate) fn dispatch_paste_to_target(app: &AppHandle, target: &ForegroundTarget, auto_paste: bool) {
    hide_picker_window(app);
    // Strict rule: never send synthetic Ctrl+V unless a valid non-Mimora target HWND exists.
    if auto_paste && target.hwnd != 0 {
        let hwnd = target.hwnd;
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(55));
            clipboard_win::focus(hwnd);
            std::thread::sleep(std::time::Duration::from_millis(45));
            clipboard_win::send_ctrl_v();
        });
    }
}

pub(crate) fn mark_picker_ready(app: &AppHandle) -> bool {
    PICKER_READY.store(true, Ordering::SeqCst);
    PICKER_SPAWNING.store(false, Ordering::SeqCst);
    let should_show = PICKER_SHOULD_SHOW.load(Ordering::SeqCst);
    if should_show {
        let app_c = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(picker) = app_c.get_webview_window("picker") {
                webview_opt::resume_for_active(&picker);
                let _ = picker.center();
                let _ = picker.show();
                let _ = picker.set_focus();
                let _ = picker.emit("picker-opened", ());
            }
        });
        return true;
    }
    false
}

pub(crate) fn toggle_picker_window(app: &AppHandle, last_target: &Arc<Mutex<ForegroundTarget>>) {
    if let Some(picker) = app.get_webview_window("picker") {
        let is_visible = picker.is_visible().unwrap_or(false);
        if is_visible {
            hide_picker_window(app);
            return;
        }

        PICKER_GEN.fetch_add(1, Ordering::Relaxed);
        let fg = clipboard_win::capture_foreground();
        if let Ok(mut guard) = last_target.lock() {
            *guard = fg;
        }

        if !PICKER_READY.load(Ordering::SeqCst) {
            // Picker WebView is still initializing; toggle desired visibility without exposing blank HWND.
            let next = !PICKER_SHOULD_SHOW.load(Ordering::SeqCst);
            PICKER_SHOULD_SHOW.store(next, Ordering::SeqCst);
            return;
        }

        PICKER_SHOULD_SHOW.store(true, Ordering::SeqCst);
        let app_c = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Some(w) = app_c.get_webview_window("picker") {
                webview_opt::resume_for_active(&w);
                let _ = w.center();
                let _ = w.show();
                let _ = w.set_focus();
                let _ = w.emit("picker-opened", ());
            }
        });
        return;
    }

    PICKER_GEN.fetch_add(1, Ordering::Relaxed);
    let fg = clipboard_win::capture_foreground();
    if let Ok(mut guard) = last_target.lock() {
        *guard = fg;
    }

    PICKER_SHOULD_SHOW.store(true, Ordering::SeqCst);
    PICKER_READY.store(false, Ordering::SeqCst);
    if PICKER_SPAWNING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::Relaxed)
        .is_err()
    {
        return;
    }

    let Some(cfg) = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "picker")
        .cloned()
    else {
        PICKER_SPAWNING.store(false, Ordering::SeqCst);
        PICKER_SHOULD_SHOW.store(false, Ordering::SeqCst);
        return;
    };

    // Build hidden off the Win32 UI thread and reveal only once React mounts via picker_ready.
    let app_spawn = app.clone();
    tauri::async_runtime::spawn(async move {
        let build_res = WebviewWindowBuilder::from_config(&app_spawn, &cfg)
            .and_then(|b| b.visible(false).build());
        if let Err(err) = build_res {
            logger::error(&format!("Failed to build picker window: {err}"));
            PICKER_SPAWNING.store(false, Ordering::SeqCst);
            PICKER_SHOULD_SHOW.store(false, Ordering::SeqCst);
            return;
        }

        tokio::time::sleep(std::time::Duration::from_millis(4000)).await;
        if !PICKER_READY.load(Ordering::SeqCst) {
            logger::error("Quick Picker failed to signal ready within 4s; destroying stuck window");
            PICKER_SPAWNING.store(false, Ordering::SeqCst);
            PICKER_SHOULD_SHOW.store(false, Ordering::SeqCst);
            let app_w = app_spawn.clone();
            let _ = app_spawn.run_on_main_thread(move || {
                if let Some(stuck) = app_w.get_webview_window("picker") {
                    let _ = stuck.destroy();
                }
            });
        }
    });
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
    const MAX_TMP_BYTES: u64 = 50 * 1024 * 1024;
    let Ok(entries) = std::fs::read_dir(temp_dir) else {
        return;
    };
    let max_age = std::time::Duration::from_secs(1800);
    let mut survivors: Vec<(std::time::SystemTime, u64, PathBuf)> = Vec::new();
    let mut total_bytes: u64 = 0;

    for entry in entries.flatten() {
        if let Ok(meta) = entry.metadata() {
            let modified = meta.modified().unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            if modified.elapsed().unwrap_or_default() > max_age {
                let _ = std::fs::remove_file(entry.path());
            } else {
                let len = meta.len();
                total_bytes = total_bytes.saturating_add(len);
                survivors.push((modified, len, entry.path()));
            }
        }
    }

    if total_bytes > MAX_TMP_BYTES {
        survivors.sort_by_key(|item| item.0);
        for (_, len, path) in survivors {
            if total_bytes <= MAX_TMP_BYTES {
                break;
            }
            if std::fs::remove_file(&path).is_ok() {
                total_bytes = total_bytes.saturating_sub(len);
            }
        }
    }
}

async fn process_job(db: &Database, http: &reqwest::Client, app_data_dir: &Path, job: MediaJob) {
    let poster_dest = db.media_dir.join("posters").join(format!("{}_hd.png", job.id));
    let gif_dest = db.media_dir.join("gifs").join(format!("{}.gif", job.id));
    let preview_webp_dest = db.media_dir.join("previews").join(format!("{}.webp", job.id));
    let preview_gif_dest = db.media_dir.join("previews").join(format!("{}.gif", job.id));

    let mut poster_out: Option<String> = poster_dest
        .is_file()
        .then(|| poster_dest.to_string_lossy().to_string());
    let mut gif_out: Option<String> = gif_dest
        .is_file()
        .then(|| gif_dest.to_string_lossy().to_string());
    let mut preview_out: Option<String> = job
        .preview_path
        .clone()
        .filter(|p| Path::new(p).is_file())
        .or_else(|| {
            preview_webp_dest
                .is_file()
                .then(|| preview_webp_dest.to_string_lossy().to_string())
        })
        .or_else(|| {
            preview_gif_dest
                .is_file()
                .then(|| preview_gif_dest.to_string_lossy().to_string())
        });

    let mut attempted_tenor = false;
    if let Some(src) = &job.source_url {
        if let Some(tref) = TenorRef::parse(src) {
            attempted_tenor = true;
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
        if jpg_dest.is_file() || media::local_poster(Path::new(&job.local_path), &jpg_dest).is_ok() {
            poster_out = Some(jpg_dest.to_string_lossy().to_string());
        }
    }

    let ff_resolved = ffmpeg::resolve_ffmpeg(app_data_dir);
    let has_ff = ff_resolved.is_some();
    if let Some((ff, _)) = ff_resolved {
        let src = PathBuf::from(&job.local_path);
        if job.mime_type.starts_with("video/") {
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
                let ff_c = ff.clone();
                let src_c = src.clone();
                let g_c = gif_dest.clone();
                if tokio::task::spawn_blocking(move || ffmpeg::convert_to_gif(&ff_c, &src_c, &g_c))
                    .await
                    .map(|r| r.is_ok())
                    .unwrap_or(false)
                {
                    gif_out = Some(gif_dest.to_string_lossy().to_string());
                }
            }
        }

        let needs_micro_preview = preview_out.is_none()
            && (job.mime_type.starts_with("video/")
                || (job.source_url.is_none() && job.file_size > 1_200_000));
        if needs_micro_preview {
            let preview_src = gif_out.as_ref().map(PathBuf::from).unwrap_or_else(|| src.clone());
            let ff_w = ff.clone();
            let src_w = preview_src.clone();
            let webp_c = preview_webp_dest.clone();
            if tokio::task::spawn_blocking(move || ffmpeg::make_webp_grid_preview(&ff_w, &src_w, &webp_c))
                .await
                .map(|r| r.is_ok())
                .unwrap_or(false)
            {
                preview_out = Some(preview_webp_dest.to_string_lossy().to_string());
            } else {
                let gif_c = preview_gif_dest.clone();
                if tokio::task::spawn_blocking(move || ffmpeg::make_grid_preview(&ff, &preview_src, &gif_c))
                    .await
                    .map(|r| r.is_ok())
                    .unwrap_or(false)
                {
                    preview_out = Some(preview_gif_dest.to_string_lossy().to_string());
                }
            }
        }
    } else if preview_out.is_none() {
        preview_out = gif_out.clone();
    }

    if let Some(ref gpath) = gif_out {
        let _ = db.set_gif_path(&job.id, gpath);
    }

    let tenor_unreachable = attempted_tenor && gif_out.is_none();

    // Advance past state 1 once FFmpeg ran or Tenor failed so items never re-spin in pending_media.
    let state = if preview_out.is_some()
        || has_ff
        || tenor_unreachable
        || (poster_out.is_some() && !job.mime_type.starts_with("video/") && job.file_size <= 1_200_000)
    {
        3
    } else if poster_out.is_some() || gif_out.is_some() {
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
        preview_out.as_deref(),
        phash.as_deref(),
        state,
    );
}

fn spawn_backup_worker(
    app: AppHandle,
    db: Arc<Database>,
    http: reqwest::Client,
    app_data_dir: PathBuf,
    notify: Arc<Notify>,
) {
    let cloud_notify = Arc::new(Notify::new());
    let cloud_notify_c = cloud_notify.clone();
    let app_c = app.clone();
    let db_cloud = db.clone();
    let dir_cloud = app_data_dir.clone();

    // Separate 15s-debounced cloud sync worker so rapid triage/starring batches into 1 Drive upload.
    tauri::async_runtime::spawn(async move {
        let mut retry_delay = std::time::Duration::from_secs(30);
        loop {
            cloud_notify_c.notified().await;
            let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(60);
            loop {
                tokio::select! {
                    _ = cloud_notify_c.notified() => continue,
                    _ = tokio::time::sleep(std::time::Duration::from_secs(15)) => break,
                    _ = tokio::time::sleep_until(deadline) => break,
                }
            }
            if !gdrive::is_auto_sync_ready(&dir_cloud) {
                continue;
            }
            match gdrive::sync_to_drive(&db_cloud, &dir_cloud, &http, false).await {
                Ok(res) if res.uploaded_zip || res.uploaded_manifest => {
                    let _ = app_c.emit("gdrive-status-changed", gdrive::get_status(&dir_cloud));
                    retry_delay = std::time::Duration::from_secs(30);
                }
                Ok(_) => retry_delay = std::time::Duration::from_secs(30),
                Err(err) => {
                    logger::warn(&format!("Google Drive auto-sync failed: {err}"));
                    let _ = app_c.emit("gdrive-status-changed", gdrive::get_status(&dir_cloud));
                    tokio::time::sleep(retry_delay).await;
                    cloud_notify_c.notify_one();
                    retry_delay = (retry_delay * 2).min(std::time::Duration::from_secs(15 * 60));
                }
            }
            trim_working_set();
        }
    });

    tauri::async_runtime::spawn(async move {
        loop {
            notify.notified().await;
            let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(10);
            loop {
                tokio::select! {
                    _ = notify.notified() => continue,
                    _ = tokio::time::sleep(std::time::Duration::from_millis(1200)) => break,
                    _ = tokio::time::sleep_until(deadline) => break,
                }
            }
            let db_c = db.clone();
            let dir_c = app_data_dir.clone();
            let ok = tokio::task::spawn_blocking(move || {
                if let Err(err) = backup::write_auto_backup(&db_c, &dir_c) {
                    logger::error(&format!("Auto-backup failed: {err}"));
                    false
                } else {
                    true
                }
            })
            .await
            .unwrap_or(false);

            if ok && gdrive::is_auto_sync_ready(&app_data_dir) {
                cloud_notify.notify_one();
            }
        }
    });
}

fn spawn_media_worker(
    app: AppHandle,
    db: Arc<Database>,
    http: reqwest::Client,
    app_data_dir: PathBuf,
    notify: Arc<Notify>,
) {
    tauri::async_runtime::spawn(async move {
        let sem = Arc::new(tokio::sync::Semaphore::new(2));
        let mut last_emit = std::time::Instant::now() - std::time::Duration::from_secs(5);
        loop {
            let has_ff = ffmpeg::resolve_ffmpeg(&app_data_dir).is_some();
            let jobs = db.pending_media(16, has_ff).unwrap_or_default();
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
            if last_emit.elapsed() >= std::time::Duration::from_millis(600) {
                last_emit = std::time::Instant::now();
                let _ = app.emit("media-batch-ready", ());
            }
            tokio::time::sleep(std::time::Duration::from_millis(120)).await;
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    configure_webview2_memory_args();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if !startup::has_autostart_arg(argv) {
                open_main_window(app);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_drag::init())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            logger::init(&data_dir);
            let db = Arc::new(Database::init(&data_dir).expect("failed to init sqlite"));
            backup::cleanup_interrupted_backups(&data_dir, &db);
            cleanup_stale_temp(&db.media_dir.join("_tmp"));
            updater::cleanup_updates_dir(&data_dir);
            let _ = app.asset_protocol_scope().allow_directory(&db.media_dir, true);
            for dir in db.unique_media_dirs() {
                let _ = app.asset_protocol_scope().allow_directory(&dir, true);
            }

            let media_notify = Arc::new(Notify::new());
            let backup_notify = Arc::new(Notify::new());
            let last_target = Arc::new(Mutex::new(ForegroundTarget::default()));
            let latest_update = Arc::new(Mutex::new(None));
            let http = media::http_client();

            spawn_media_worker(
                app.handle().clone(),
                db.clone(),
                http.clone(),
                data_dir.clone(),
                media_notify.clone(),
            );
            spawn_backup_worker(
                app.handle().clone(),
                db.clone(),
                http.clone(),
                data_dir.clone(),
                backup_notify.clone(),
            );

            let settings = db.get_settings().unwrap_or_default();
            if settings.launch_at_startup && !cfg!(debug_assertions) {
                if let Err(err) = startup::set_enabled(true) {
                    logger::warn(&format!("Failed to sync Windows startup entry: {err}"));
                }
            }
            if let Err(err) = register_shortcut(app.handle(), &settings.shortcut, last_target.clone()) {
                logger::warn(&format!("Global shortcut registration failed: {err}"));
            }

            let version = app.package_info().version.to_string();
            let open_main = MenuItem::with_id(app, "open_main", "Open Mimora", true, None::<&str>)?;
            let open_picker = MenuItem::with_id(
                app,
                "open_picker",
                format!("Quick Picker ({})", settings.shortcut.replace("CommandOrControl", "Ctrl")),
                true,
                None::<&str>,
            )?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let startup_item = CheckMenuItem::with_id(
                app,
                "toggle_startup",
                "Start with Windows",
                true,
                settings.launch_at_startup,
                None::<&str>,
            )?;
            let auto_update_item = CheckMenuItem::with_id(
                app,
                "toggle_auto_update",
                "Automatic Updates",
                true,
                settings.auto_update_check,
                None::<&str>,
            )?;
            let check_update_item = MenuItem::with_id(
                app,
                "check_updates",
                "Check for Updates",
                true,
                None::<&str>,
            )?;
            let gdrive_status = gdrive::get_status(&data_dir);
            let (sync_label, sync_enabled) = format_tray_sync_label(&gdrive_status);
            let sync_item = MenuItem::with_id(
                app,
                "sync_drive_now",
                sync_label,
                sync_enabled,
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let version_item = MenuItem::with_id(
                app,
                "version_info",
                format!("Mimora v{version}"),
                false,
                None::<&str>,
            )?;
            let github_item =
                MenuItem::with_id(app, "open_github", "GitHub Repository", true, None::<&str>)?;
            let sep3 = PredefinedMenuItem::separator(app)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Mimora", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &open_main,
                    &open_picker,
                    &sep1,
                    &startup_item,
                    &auto_update_item,
                    &check_update_item,
                    &sync_item,
                    &sep2,
                    &version_item,
                    &github_item,
                    &sep3,
                    &quit,
                ],
            )?;

            let target_c = last_target.clone();
            let picker_menu_handle = Some(open_picker.clone());
            let startup_menu_handle = Some(startup_item.clone());
            let auto_update_menu_handle = Some(auto_update_item.clone());
            let check_update_menu_handle = Some(check_update_item.clone());
            let sync_menu_handle = Some(sync_item.clone());
            if let Some(icon) = app.default_window_icon().cloned() {
                let _ = TrayIconBuilder::with_id(TRAY_ID)
                    .icon(icon)
                    .menu(&menu)
                    .show_menu_on_left_click(false)
                    .tooltip(format!("Mimora v{version} - Local GIF Library"))
                    .on_tray_icon_event(|tray, event| match event {
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Down,
                            ..
                        } => {
                            TRAY_SUPPRESS_LEFT_UP.store(false, Ordering::SeqCst);
                            TRAY_LEFT_GEN.fetch_add(1, Ordering::SeqCst);
                        }
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } => {
                            if TRAY_SUPPRESS_LEFT_UP.swap(false, Ordering::SeqCst) {
                                return;
                            }
                            let gen_id = TRAY_LEFT_GEN.fetch_add(1, Ordering::SeqCst) + 1;
                            let app_c = tray.app_handle().clone();
                            let wait_ms = startup::double_click_delay_ms();
                            tauri::async_runtime::spawn(async move {
                                tokio::time::sleep(std::time::Duration::from_millis(wait_ms)).await;
                                if TRAY_LEFT_GEN.load(Ordering::SeqCst) != gen_id {
                                    return;
                                }
                                let _ = tokio::task::spawn_blocking(move || {
                                    if let Some(t) = app_c.tray_by_id(TRAY_ID) {
                                        let _ = t.with_inner_tray_icon(|inner| {
                                            #[cfg(windows)]
                                            inner.show_menu();
                                            #[cfg(not(windows))]
                                            let _ = inner;
                                        });
                                    }
                                })
                                .await;
                            });
                        }
                        TrayIconEvent::Click {
                            button: MouseButton::Right,
                            ..
                        } => {
                            TRAY_LEFT_GEN.fetch_add(1, Ordering::SeqCst);
                            TRAY_SUPPRESS_LEFT_UP.store(false, Ordering::SeqCst);
                        }
                        TrayIconEvent::DoubleClick {
                            button: MouseButton::Left,
                            ..
                        } => {
                            TRAY_LEFT_GEN.fetch_add(1, Ordering::SeqCst);
                            TRAY_SUPPRESS_LEFT_UP.store(true, Ordering::SeqCst);
                            open_main_window(tray.app_handle());
                        }
                        _ => {}
                    })
                    .on_menu_event(move |app, event| match event.id.as_ref() {
                        "open_main" => open_main_window(app),
                        "open_picker" => toggle_picker_window(app, &target_c),
                        "toggle_startup" => {
                            let app_c = app.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Some(st) = app_c.try_state::<AppState>() {
                                    let mut next = st.db.get_settings().unwrap_or_default();
                                    next.launch_at_startup = !next.launch_at_startup;
                                    if let Err(err) = startup::set_enabled(next.launch_at_startup) {
                                        logger::warn(&format!("Failed to update Windows startup entry: {err}"));
                                        update_tray_startup(&app_c, !next.launch_at_startup);
                                        return;
                                    }
                                    if let Err(err) = st.db.save_settings(&next) {
                                        logger::warn(&format!("Failed to save startup setting: {err}"));
                                        let _ = startup::set_enabled(!next.launch_at_startup);
                                        update_tray_startup(&app_c, !next.launch_at_startup);
                                        return;
                                    }
                                    update_tray_startup(&app_c, next.launch_at_startup);
                                    st.schedule_auto_backup();
                                    let _ = app_c.emit("settings-changed", next);
                                }
                            });
                        }
                        "toggle_auto_update" => {
                            let app_c = app.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Some(st) = app_c.try_state::<AppState>() {
                                    let mut next = st.db.get_settings().unwrap_or_default();
                                    next.auto_update_check = !next.auto_update_check;
                                    if let Err(err) = st.db.save_settings(&next) {
                                        logger::warn(&format!("Failed to save auto-update setting: {err}"));
                                        update_tray_auto_update(&app_c, !next.auto_update_check);
                                        return;
                                    }
                                    let enabled = next.auto_update_check;
                                    update_tray_auto_update(&app_c, enabled);
                                    st.schedule_auto_backup();
                                    let _ = app_c.emit("settings-changed", next);
                                    if enabled {
                                        run_update_cycle(app_c, Some(true), false).await;
                                    }
                                }
                            });
                        }
                        "check_updates" => {
                            let app_c = app.clone();
                            tauri::async_runtime::spawn(async move {
                                let cached_ready = app_c
                                    .try_state::<AppState>()
                                    .and_then(|st| st.latest_update.lock().ok().and_then(|g| g.clone()))
                                    .filter(|info| info.update_available && info.download_url.is_some());
                                if let Some(info) = cached_ready {
                                    if let Err(err) = install_update_with_lock(&app_c, &info).await {
                                        logger::warn(&format!("Tray update install failed: {err}"));
                                    }
                                    return;
                                }
                                run_update_cycle(app_c, None, true).await;
                            });
                        }
                        "sync_drive_now" => {
                            let app_c = app.clone();
                            if let Some(st) = app_c.try_state::<AppState>() {
                                if let Ok(guard) = st.tray_sync_item.lock() {
                                    if let Some(item) = guard.as_ref() {
                                        let item_c = item.clone();
                                        tauri::async_runtime::spawn_blocking(move || {
                                            let _ = item_c.set_text("Syncing to Drive...");
                                            let _ = item_c.set_enabled(false);
                                        });
                                    }
                                }
                            }
                            tauri::async_runtime::spawn(async move {
                                if let Some(st) = app_c.try_state::<AppState>() {
                                    let _ = backup::write_auto_backup(&st.db, &st.app_data_dir);
                                    if let Err(err) = gdrive::sync_to_drive(&st.db, &st.app_data_dir, &st.http, false).await {
                                        logger::warn(&format!("Tray Drive sync failed: {err}"));
                                    }
                                }
                                update_tray_sync_status(&app_c);
                            });
                        }
                        "open_github" => {
                            let _ = updater::open_external_url(updater::REPO_URL);
                        }
                        "quit" => exit_app_cleanly(app),
                        _ => {}
                    })
                    .build(app);
            }

            {
                let app_u = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_millis(2500)).await;
                    loop {
                        let enabled = app_u
                            .try_state::<AppState>()
                            .and_then(|st| st.db.get_settings().ok())
                            .map(|s| s.auto_update_check)
                            .unwrap_or(false);
                        if enabled {
                            run_update_cycle(app_u.clone(), Some(true), false).await;
                        }
                        tokio::time::sleep(std::time::Duration::from_secs(6 * 60 * 60)).await;
                    }
                });
            }

            let is_autostart = startup::has_autostart_arg(std::env::args());
            // Also sync on hidden startup so a previous interrupted/offline Drive sync
            // is retried even before the user makes another library change.
            backup_notify.notify_one();
            app.manage(AppState {
                db,
                app_data_dir: data_dir,
                media_notify,
                backup_notify,
                last_target,
                latest_update,
                tray_picker_item: Mutex::new(picker_menu_handle),
                tray_startup_item: Mutex::new(startup_menu_handle),
                tray_auto_update_item: Mutex::new(auto_update_menu_handle),
                tray_check_update_item: Mutex::new(check_update_menu_handle),
                tray_sync_item: Mutex::new(sync_menu_handle),
                http,
            });

            if !is_autostart {
                open_main_window(app.handle());
            } else {
                trim_working_set();
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "picker" {
                if let WindowEvent::Destroyed = event {
                    PICKER_READY.store(false, Ordering::SeqCst);
                    PICKER_SPAWNING.store(false, Ordering::SeqCst);
                    PICKER_SHOULD_SHOW.store(false, Ordering::SeqCst);
                    schedule_post_destroy_trim();
                }
                return;
            }
            if window.label() == "main" {
                match event {
                    WindowEvent::Destroyed => {
                        MAIN_MINIMIZED.store(false, Ordering::Relaxed);
                        MAIN_SPAWNING.store(false, Ordering::SeqCst);
                        schedule_post_destroy_trim();
                    }
                    WindowEvent::CloseRequested { .. } => {
                        MAIN_MINIMIZED.store(false, Ordering::Relaxed);
                        let app = window.app_handle().clone();
                        let close_to_tray = app
                            .try_state::<AppState>()
                            .and_then(|s| s.db.get_settings().ok())
                            .map(|s| s.close_to_tray)
                            .unwrap_or(true);
                        if !close_to_tray {
                            ALLOW_EXIT.store(true, Ordering::Relaxed);
                            if let Some(st) = app.try_state::<AppState>() {
                                let _ = backup::write_auto_backup(&st.db, &st.app_data_dir);
                                let _ = st.db.checkpoint_wal();
                            }
                        } else {
                            let app_d = app.clone();
                            let _ = app.run_on_main_thread(move || {
                                if let Some(picker) = app_d.get_webview_window("picker") {
                                    if !picker.is_visible().unwrap_or(false) {
                                        let _ = picker.destroy();
                                    }
                                }
                                trim_working_set();
                            });
                        }
                    }
                    WindowEvent::Resized(_) => {
                        let is_min = window.is_minimized().unwrap_or(false);
                        let was_min = MAIN_MINIMIZED.swap(is_min, Ordering::Relaxed);
                        if is_min != was_min {
                            let _ = window.emit("main-minimized", is_min);
                            if is_min {
                                let app = window.app_handle().clone();
                                tauri::async_runtime::spawn(async move {
                                    tokio::time::sleep(std::time::Duration::from_millis(160)).await;
                                    if !MAIN_MINIMIZED.load(Ordering::Relaxed) {
                                        return;
                                    }
                                    let app_c = app.clone();
                                    let _ = app.run_on_main_thread(move || {
                                        if let Some(w) = app_c.get_webview_window("main") {
                                            if w.is_minimized().unwrap_or(false) {
                                                webview_opt::suspend_for_idle(&w);
                                                webview_opt::trim_process_tree();
                                            }
                                        }
                                    });
                                });
                            } else if let Some(w) = window.app_handle().get_webview_window("main") {
                                webview_opt::resume_for_active(&w);
                            }
                        }
                    }
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::library_cmds::search_gifs,
            commands::library_cmds::get_category_counts,
            commands::library_cmds::toggle_favorite,
            commands::library_cmds::set_favorite,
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
            commands::media_cmds::import_custom_files,
            commands::media_cmds::import_from_url,
            commands::media_cmds::copy_and_use_gif,
            commands::media_cmds::prepare_drag_file,
            commands::media_cmds::hide_picker,
            commands::media_cmds::show_picker,
            commands::media_cmds::picker_ready,
            commands::media_cmds::match_owned_urls,
            commands::media_cmds::search_klipy_gifs,
            commands::media_cmds::star_klipy_gif,
            commands::media_cmds::use_klipy_gif,
            commands::settings_cmds::get_settings,
            commands::settings_cmds::save_settings,
            commands::settings_cmds::get_backup_info,
            commands::settings_cmds::export_backup,
            commands::settings_cmds::restore_backup,
            commands::settings_cmds::factory_reset,
            commands::settings_cmds::get_ffmpeg_status,
            commands::settings_cmds::install_ffmpeg,
            commands::settings_cmds::get_app_version,
            commands::settings_cmds::open_external_url,
            commands::settings_cmds::open_logs_dir,
            commands::settings_cmds::check_for_update,
            commands::settings_cmds::get_cached_update,
            commands::settings_cmds::download_and_install_update,
            commands::settings_cmds::get_gdrive_status,
            commands::settings_cmds::save_gdrive_oauth_client,
            commands::settings_cmds::connect_gdrive,
            commands::settings_cmds::disconnect_gdrive,
            commands::settings_cmds::set_gdrive_auto_sync,
            commands::settings_cmds::sync_gdrive_now,
            commands::settings_cmds::restore_gdrive_backup,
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
