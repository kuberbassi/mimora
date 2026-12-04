//! Windows clipboard, focus and keyboard helpers.

#[derive(Debug, Clone, Default)]
pub struct ForegroundTarget {
    pub hwnd: isize,
    pub process: String,
    pub title: String,
}

impl ForegroundTarget {
    /// Discord desktop, or Discord open in any browser tab.
    pub fn is_discord(&self) -> bool {
        self.process.eq_ignore_ascii_case("discord.exe")
            || self.process.to_lowercase().starts_with("discord")
            || self.title.to_lowercase().contains("discord")
    }

    /// WhatsApp or Telegram desktop / browser tab (needs MP4 so it is not sent as a static image).
    pub fn is_whatsapp_or_telegram(&self) -> bool {
        let p = self.process.to_lowercase();
        let t = self.title.to_lowercase();
        p.contains("whatsapp")
            || p.contains("telegram")
            || t.contains("whatsapp")
            || t.contains("telegram")
    }
}

#[cfg(windows)]
mod imp {
    use super::ForegroundTarget;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PWSTR;
    use windows::Win32::Foundation::{CloseHandle, GlobalFree, HANDLE, HGLOBAL, HWND};
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE, GMEM_ZEROINIT};
    use windows::Win32::System::Ole::{CF_HDROP, CF_UNICODETEXT};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_CONTROL, VK_V,
    };
    use windows::Win32::UI::Shell::DROPFILES;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, IsWindow,
        SetForegroundWindow,
    };

    fn set_clipboard(format: u32, payload: &[u8]) -> Result<(), String> {
        unsafe {
            let hglobal: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE | GMEM_ZEROINIT, payload.len())
                .map_err(|e| format!("GlobalAlloc failed: {e}"))?;
            let ptr = GlobalLock(hglobal) as *mut u8;
            if ptr.is_null() {
                let _ = GlobalFree(Some(hglobal));
                return Err("GlobalLock returned null".into());
            }
            std::ptr::copy_nonoverlapping(payload.as_ptr(), ptr, payload.len());
            let _ = GlobalUnlock(hglobal);

            // The clipboard can be briefly held by another process, so retry a few times.
            let mut opened = false;
            for _ in 0..8 {
                if OpenClipboard(None).is_ok() {
                    opened = true;
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(12));
            }
            if !opened {
                let _ = GlobalFree(Some(hglobal));
                return Err("clipboard is busy".into());
            }
            let _ = EmptyClipboard();
            let res = SetClipboardData(format, Some(HANDLE(hglobal.0)));
            let _ = CloseClipboard();
            if res.is_err() {
                let _ = GlobalFree(Some(hglobal));
            }
            res.map(|_| ()).map_err(|e| format!("SetClipboardData failed: {e}"))
        }
    }

    pub fn copy_file(path: &str) -> Result<(), String> {
        let wide: Vec<u16> = OsStr::new(path).encode_wide().chain([0, 0]).collect();
        let header = std::mem::size_of::<DROPFILES>();
        let mut buf = vec![0u8; header + wide.len() * 2];
        let df = DROPFILES {
            pFiles: header as u32,
            fWide: true.into(),
            ..Default::default()
        };
        unsafe {
            std::ptr::copy_nonoverlapping(&df as *const DROPFILES as *const u8, buf.as_mut_ptr(), header);
            std::ptr::copy_nonoverlapping(wide.as_ptr() as *const u8, buf.as_mut_ptr().add(header), wide.len() * 2);
        }
        set_clipboard(CF_HDROP.0 as u32, &buf)
    }

    pub fn copy_text(text: &str) -> Result<(), String> {
        let wide: Vec<u16> = text.encode_utf16().chain([0]).collect();
        let bytes: Vec<u8> = wide.iter().flat_map(|w| w.to_le_bytes()).collect();
        set_clipboard(CF_UNICODETEXT.0 as u32, &bytes)
    }

    pub(super) fn is_ignored_shell_class(class_name: &str) -> bool {
        matches!(
            class_name,
            "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "NotifyIconOverflowWindow"
                | "TopLevelWindowForOverflowXamlContent"
                | "Progman"
                | "WorkerW"
                | "#32768"
        )
    }

    pub fn capture_foreground() -> ForegroundTarget {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.0.is_null() {
                return ForegroundTarget::default();
            }

            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            // Never capture Mimora itself as an auto-paste target.
            if pid == 0 || pid == std::process::id() {
                return ForegroundTarget::default();
            }

            let mut class_buf = [0u16; 128];
            let cn = GetClassNameW(hwnd, &mut class_buf);
            let class_name = String::from_utf16_lossy(&class_buf[..cn.max(0) as usize]);
            if is_ignored_shell_class(&class_name) {
                return ForegroundTarget::default();
            }

            let mut title_buf = [0u16; 512];
            let n = GetWindowTextW(hwnd, &mut title_buf);
            let title = String::from_utf16_lossy(&title_buf[..n.max(0) as usize]);

            let mut process = String::new();
            if let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                let mut buf = [0u16; 1024];
                let mut len = buf.len() as u32;
                if QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok() {
                    let full = String::from_utf16_lossy(&buf[..len as usize]);
                    process = full.rsplit('\\').next().unwrap_or_default().to_string();
                }
                let _ = CloseHandle(h);
            }
            if process.eq_ignore_ascii_case("mimora.exe") {
                return ForegroundTarget::default();
            }
            ForegroundTarget { hwnd: hwnd.0 as isize, process, title }
        }
    }

    pub fn focus(hwnd: isize) {
        if hwnd == 0 {
            return;
        }
        unsafe {
            let h = HWND(hwnd as *mut core::ffi::c_void);
            if IsWindow(Some(h)).as_bool() {
                let _ = SetForegroundWindow(h);
            }
        }
    }

    fn key(vk: VIRTUAL_KEY, up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    dwFlags: if up { KEYEVENTF_KEYUP } else { Default::default() },
                    ..Default::default()
                },
            },
        }
    }

    pub fn send_ctrl_v() {
        let inputs = [key(VK_CONTROL, false), key(VK_V, false), key(VK_V, true), key(VK_CONTROL, true)];
        unsafe {
            SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        }
    }
}

#[cfg(windows)]
pub use imp::{capture_foreground, copy_file, copy_text, focus, send_ctrl_v};

#[cfg(not(windows))]
pub fn copy_file(_: &str) -> Result<(), String> {
    Err("not supported on this platform".into())
}
#[cfg(not(windows))]
pub fn copy_text(_: &str) -> Result<(), String> {
    Err("not supported on this platform".into())
}
#[cfg(not(windows))]
pub fn capture_foreground() -> ForegroundTarget {
    ForegroundTarget::default()
}
#[cfg(not(windows))]
pub fn focus(_: isize) {}
#[cfg(not(windows))]
pub fn send_ctrl_v() {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn target_detection_matches_discord_whatsapp_telegram() {
        let discord = ForegroundTarget {
            hwnd: 1,
            process: "Discord.exe".into(),
            title: "#general - Discord".into(),
        };
        assert!(discord.is_discord());
        assert!(!discord.is_whatsapp_or_telegram());

        let wa = ForegroundTarget {
            hwnd: 2,
            process: "chrome.exe".into(),
            title: "WhatsApp - Google Chrome".into(),
        };
        assert!(wa.is_whatsapp_or_telegram());
        assert!(!wa.is_discord());
    }

    #[cfg(windows)]
    #[test]
    fn ignored_shell_window_classes_exclude_taskbar_and_desktop() {
        assert!(imp::is_ignored_shell_class("Shell_TrayWnd"));
        assert!(imp::is_ignored_shell_class("NotifyIconOverflowWindow"));
        assert!(!imp::is_ignored_shell_class("Chrome_WidgetWin_1"));
    }
}
