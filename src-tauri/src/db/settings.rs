use super::{AppSettings, Database};
use crate::secrets;
use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

impl Database {
    pub fn get_or_create_klipy_customer_id(&self) -> Result<String, String> {
        const KEY: &str = "klipy_customer_id";
        {
            let conn = self.reader.lock().map_err(|e| e.to_string())?;
            if let Some(existing) = conn
                .query_row("SELECT value FROM settings WHERE key = ?1", params![KEY], |r| {
                    r.get::<_, String>(0)
                })
                .optional()
                .map_err(|e| e.to_string())?
                .filter(|s| !s.trim().is_empty())
            {
                return Ok(existing);
            }
        }
        let generated = format!("mimora-{}", &Uuid::new_v4().simple().to_string()[..16]);
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
            params![KEY, &generated],
        )
        .map_err(|e| e.to_string())?;
        let stored: String = conn
            .query_row("SELECT value FROM settings WHERE key = ?1", params![KEY], |r| {
                r.get(0)
            })
            .map_err(|e| e.to_string())?;
        Ok(stored)
    }

    pub fn get_settings(&self) -> Result<AppSettings, String> {
        let conn = self.reader.lock().map_err(|e| e.to_string())?;
        let mut s = AppSettings::default();
        let mut stmt = conn
            .prepare("SELECT key, value FROM settings")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        for (k, v) in rows.flatten() {
            match k.as_str() {
                "shortcut" => s.shortcut = v,
                "auto_paste" => s.auto_paste = v == "true",
                "close_to_tray" => s.close_to_tray = v == "true",
                "paste_mode" => s.paste_mode = v,
                "klipy_api_key" => s.klipy_api_key = secrets::unprotect(&v),
                "always_animate_grid" => s.always_animate_grid = v == "true",
                "auto_update_check" => s.auto_update_check = v == "true",
                "launch_at_startup" => s.launch_at_startup = v == "true",
                _ => {}
            }
        }
        Ok(s)
    }

    pub fn save_settings(&self, s: &AppSettings) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        let protected_key = secrets::protect(&s.klipy_api_key);
        let pairs = [
            ("shortcut", s.shortcut.clone()),
            ("auto_paste", s.auto_paste.to_string()),
            ("close_to_tray", s.close_to_tray.to_string()),
            ("paste_mode", s.paste_mode.clone()),
            ("klipy_api_key", protected_key),
            ("always_animate_grid", s.always_animate_grid.to_string()),
            ("auto_update_check", s.auto_update_check.to_string()),
            ("launch_at_startup", s.launch_at_startup.to_string()),
        ];
        for (k, v) in pairs {
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![k, v],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}
