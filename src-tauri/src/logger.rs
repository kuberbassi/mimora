use chrono::Utc;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;

struct LogState {
    path: PathBuf,
    file: File,
}

static LOGGER: OnceLock<Mutex<LogState>> = OnceLock::new();

pub fn logs_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("logs")
}

fn open_log_file(path: &Path) -> Option<File> {
    if let Some(p) = path.parent() {
        let _ = fs::create_dir_all(p);
    }
    if let Ok(meta) = fs::metadata(path) {
        if meta.len() > MAX_LOG_BYTES {
            let rotated = path.with_extension("log.1");
            let _ = fs::remove_file(&rotated);
            let _ = fs::rename(path, &rotated);
        }
    }
    OpenOptions::new().create(true).append(true).open(path).ok()
}

pub fn init(app_data_dir: &Path) {
    let dir = logs_dir(app_data_dir);
    let log_path = dir.join("mimora.log");
    if let Some(file) = open_log_file(&log_path) {
        let _ = LOGGER.set(Mutex::new(LogState {
            path: log_path,
            file,
        }));
    }

    let prev_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic_info| {
        let loc = panic_info
            .location()
            .map(|l| format!("{}:{}", l.file(), l.line()))
            .unwrap_or_else(|| "unknown".into());
        let msg = if let Some(s) = panic_info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = panic_info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "unknown panic payload".into()
        };
        write_line("PANIC", &format!("at {loc}: {msg}"));
        prev_hook(panic_info);
    }));

    info("Mimora session started");
}

fn write_line(level: &str, msg: &str) {
    let Some(lock) = LOGGER.get() else {
        return;
    };
    let Ok(mut state) = lock.lock() else {
        return;
    };
    if let Ok(meta) = fs::metadata(&state.path) {
        if meta.len() > MAX_LOG_BYTES {
            if let Some(rotated_file) = open_log_file(&state.path) {
                state.file = rotated_file;
            }
        }
    }
    let clean = msg.replace(['\r', '\n'], " ");
    let ts = Utc::now().format("%Y-%m-%dT%H:%M:%SZ");
    let _ = writeln!(state.file, "[{ts}] [{level}] {clean}");
}

pub fn info(msg: &str) {
    write_line("INFO", msg);
}

pub fn warn(msg: &str) {
    write_line("WARN", msg);
}

pub fn error(msg: &str) {
    write_line("ERROR", msg);
}

pub fn open_folder(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    {
        use std::ffi::OsStr;
        use std::os::windows::ffi::OsStrExt;
        use windows::core::{w, PCWSTR};
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let wide: Vec<u16> = OsStr::new(dir).encode_wide().chain([0]).collect();
        let res = unsafe {
            ShellExecuteW(
                None,
                w!("open"),
                PCWSTR(wide.as_ptr()),
                None,
                None,
                SW_SHOWNORMAL,
            )
        };
        if (res.0 as isize) <= 32 {
            return Err("Failed to open folder in Explorer".into());
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = dir;
        Err("Only supported on Windows".into())
    }
}
