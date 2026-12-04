pub mod collections;
pub mod import;

use crate::logic_engine::{classify_and_tag, suggest_correction, PreparedQuery, ScoreTarget};
use crate::media::TenorRef;
use chrono::Utc;
use rusqlite::{params, params_from_iter, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const LOGIC_VERSION: &str = "4";
pub(super) const SIDECAR: &str = "mimora-sources.json";
pub(super) const TAG_SEP: char = '\u{1f}';

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GifItem {
    pub id: String,
    pub title: String,
    pub filename: String,
    pub local_path: String,
    pub mime_type: String,
    pub universe: String,
    pub primary_vibe: String,
    pub tags: Vec<String>,
    pub is_favorite: bool,
    pub use_count: i64,
    pub last_used_at: Option<String>,
    pub created_at: String,
    pub source_provider: Option<String>,
    pub source_url: Option<String>,
    pub share_url: Option<String>,
    pub poster_path: Option<String>,
    pub preview_path: Option<String>,
    pub gif_path: Option<String>,
    pub mp4_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResponse {
    pub items: Vec<GifItem>,
    pub suggestion: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub id: String,
    pub name: String,
    pub description: String,
    pub item_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VibeCount {
    pub vibe: String,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryCounts {
    pub total: i64,
    pub anime_cartoon: i64,
    pub live_meme: i64,
    pub vibes: Vec<VibeCount>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub imported: usize,
    pub duplicates: usize,
    pub failed: usize,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub shortcut: String,
    pub auto_paste: bool,
    pub close_to_tray: bool,
    /// "smart" | "link" | "file" | "mp4"
    pub paste_mode: String,
    pub klipy_api_key: String,
    #[serde(default = "default_true")]
    pub always_animate_grid: bool,
    #[serde(default = "default_true")]
    pub auto_update_check: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            shortcut: "CommandOrControl+Shift+G".to_string(),
            auto_paste: true,
            close_to_tray: true,
            paste_mode: "smart".to_string(),
            klipy_api_key: String::new(),
            always_animate_grid: true,
            auto_update_check: true,
        }
    }
}

#[derive(Debug, Clone)]
pub struct MediaJob {
    pub id: String,
    pub local_path: String,
    pub mime_type: String,
    pub source_url: Option<String>,
    pub file_size: i64,
    pub preview_path: Option<String>,
}

#[derive(Default)]
pub struct GifQuery<'a> {
    pub query: Option<&'a str>,
    pub universe: Option<&'a str>,
    pub vibe: Option<&'a str>,
    pub source_type: Option<&'a str>,
    pub favorites_only: bool,
    pub recent_only: bool,
    pub collection_id: Option<&'a str>,
}

pub struct Database {
    pub conn: Mutex<Connection>,
    pub media_dir: PathBuf,
}

const SELECT_COLUMNS: &str = "g.id, g.title, g.filename, g.local_path, g.mime_type, g.universe,
    g.primary_vibe, g.use_count, g.last_used_at, g.created_at, g.source_provider, g.source_url,
    g.share_url, g.poster_path, g.preview_path, g.gif_path, g.mp4_path,
    CASE WHEN f.gif_id IS NOT NULL THEN 1 ELSE 0 END AS is_fav,
    (SELECT GROUP_CONCAT(t.name, char(31)) FROM gif_tags gt JOIN tags t ON t.id = gt.tag_id
      WHERE gt.gif_id = g.id) AS tag_list";

fn row_to_item(r: &rusqlite::Row) -> rusqlite::Result<GifItem> {
    let tag_list: Option<String> = r.get(18)?;
    let empty_to_none = |v: Option<String>| v.filter(|s| !s.is_empty());
    Ok(GifItem {
        id: r.get(0)?,
        title: r.get(1)?,
        filename: r.get(2)?,
        local_path: r.get(3)?,
        mime_type: r.get(4)?,
        universe: r.get(5)?,
        primary_vibe: r.get(6)?,
        use_count: r.get(7)?,
        last_used_at: r.get(8)?,
        created_at: r.get(9)?,
        source_provider: r.get(10)?,
        source_url: r.get(11)?,
        share_url: empty_to_none(r.get(12)?),
        poster_path: empty_to_none(r.get(13)?),
        preview_path: empty_to_none(r.get(14)?),
        gif_path: empty_to_none(r.get(15)?),
        mp4_path: empty_to_none(r.get(16)?),
        is_favorite: r.get::<_, i64>(17)? == 1,
        tags: tag_list
            .map(|s| s.split(TAG_SEP).map(|x| x.to_string()).collect())
            .unwrap_or_default(),
    })
}

impl Database {
    pub fn init(app_data_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(app_data_dir).map_err(|e| e.to_string())?;
        let media_dir = app_data_dir.join("media");
        fs::create_dir_all(&media_dir).map_err(|e| e.to_string())?;

        let conn = Connection::open(app_data_dir.join("mimora.db")).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;
            PRAGMA temp_store = MEMORY;
            PRAGMA cache_size = -16000;
            PRAGMA mmap_size = 67108864;

            CREATE TABLE IF NOT EXISTS gifs (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                filename TEXT NOT NULL,
                local_path TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                file_size INTEGER NOT NULL DEFAULT 0,
                content_hash TEXT NOT NULL UNIQUE,
                universe TEXT NOT NULL DEFAULT 'live_meme',
                primary_vibe TEXT NOT NULL DEFAULT 'general',
                use_count INTEGER NOT NULL DEFAULT 0,
                last_used_at TEXT,
                created_at TEXT NOT NULL,
                source_type TEXT NOT NULL DEFAULT 'local',
                source_provider TEXT,
                source_url TEXT
            );
            CREATE TABLE IF NOT EXISTS favorites (
                gif_id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                FOREIGN KEY (gif_id) REFERENCES gifs(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS collections (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS collection_items (
                collection_id TEXT NOT NULL,
                gif_id TEXT NOT NULL,
                added_at TEXT NOT NULL,
                PRIMARY KEY (collection_id, gif_id),
                FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
                FOREIGN KEY (gif_id) REFERENCES gifs(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS tags (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE
            );
            CREATE TABLE IF NOT EXISTS gif_tags (
                gif_id TEXT NOT NULL,
                tag_id INTEGER NOT NULL,
                PRIMARY KEY (gif_id, tag_id),
                FOREIGN KEY (gif_id) REFERENCES gifs(id) ON DELETE CASCADE,
                FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            ",
        )
        .map_err(|e| e.to_string())?;

        for (col, ddl) in [
            ("universe", "TEXT NOT NULL DEFAULT 'live_meme'"),
            ("source_id", "TEXT"),
            ("share_url", "TEXT"),
            ("poster_path", "TEXT"),
            ("preview_path", "TEXT"),
            ("gif_path", "TEXT"),
            ("mp4_path", "TEXT"),
            ("phash", "TEXT"),
            ("media_state", "INTEGER NOT NULL DEFAULT 0"),
        ] {
            add_column_if_missing(&conn, "gifs", col, ddl)?;
        }

        conn.execute_batch(
            "CREATE INDEX IF NOT EXISTS idx_gifs_universe ON gifs(universe);
             CREATE INDEX IF NOT EXISTS idx_gifs_vibe ON gifs(primary_vibe);
             CREATE INDEX IF NOT EXISTS idx_gifs_media ON gifs(media_state);
             CREATE INDEX IF NOT EXISTS idx_gifs_source_url ON gifs(source_url);
             CREATE INDEX IF NOT EXISTS idx_gifs_share_url ON gifs(share_url);
             CREATE INDEX IF NOT EXISTS idx_gifs_last_used ON gifs(last_used_at);
             CREATE INDEX IF NOT EXISTS idx_gif_tags_gif ON gif_tags(gif_id);
             CREATE INDEX IF NOT EXISTS idx_collection_items_col ON collection_items(collection_id);",
        )
        .map_err(|e| e.to_string())?;

        // One-time upgrade so older low-res thumbnails upgrade cleanly to crisp medium GIFs
        let media_ver: Option<String> = conn
            .query_row("SELECT value FROM settings WHERE key = 'media_quality_v2'", [], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?;
        if media_ver.as_deref() != Some("1") {
            let _ = conn.execute(
                "UPDATE gifs SET media_state = 0, poster_path = NULL, preview_path = NULL",
                [],
            );
            let _ = conn.execute(
                "INSERT INTO settings (key, value) VALUES ('media_quality_v2', '1')
                 ON CONFLICT(key) DO UPDATE SET value = '1'",
                [],
            );
        }

        let db = Self {
            conn: Mutex::new(conn),
            media_dir,
        };
        db.migrate_logic()?;
        Ok(db)
    }

    /// Re-runs classification and links Tenor sources whenever the logic engine changes.
    fn migrate_logic(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let ver: Option<String> = conn
            .query_row("SELECT value FROM settings WHERE key = 'logic_version'", [], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?;
        if ver.as_deref() == Some(LOGIC_VERSION) {
            return Ok(());
        }

        let rows: Vec<(String, String, String, Option<String>)> = {
            let mut stmt = conn
                .prepare("SELECT id, filename, local_path, source_url FROM gifs")
                .map_err(|e| e.to_string())?;
            let mapped = stmt
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
                .map_err(|e| e.to_string())?;
            mapped.filter_map(|r| r.ok()).collect()
        };

        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let mut sidecars: HashMap<PathBuf, HashMap<String, String>> = HashMap::new();

        for (id, filename, local_path, source_url) in rows {
            let mut src = source_url;
            if src.is_none() {
                if let Some(dir) = Path::new(&local_path).parent() {
                    let map = sidecars
                        .entry(dir.to_path_buf())
                        .or_insert_with(|| import::read_sidecar(dir));
                    src = map.get(&filename).cloned();
                }
            }
            let tenor = src.as_deref().and_then(TenorRef::parse);
            let classified = classify_and_tag(&filename, &[]);

            tx.execute(
                "UPDATE gifs SET title = ?1, universe = ?2, primary_vibe = ?3,
                    source_url = ?4,
                    source_provider = COALESCE(?5, source_provider),
                    source_id = COALESCE(?6, source_id),
                    share_url = COALESCE(?7, share_url),
                    media_state = 0
                 WHERE id = ?8",
                params![
                    classified.clean_title,
                    classified.universe,
                    classified.primary_vibe,
                    src,
                    tenor.as_ref().map(|_| "tenor"),
                    tenor.as_ref().map(|t| t.id.clone()),
                    tenor.as_ref().map(|t| t.share_gif()),
                    id
                ],
            )
            .map_err(|e| e.to_string())?;

            tx.execute("DELETE FROM gif_tags WHERE gif_id = ?1", params![id])
                .map_err(|e| e.to_string())?;
            for tag in classified.auto_tags {
                attach_tag(&tx, &id, &tag)?;
            }
        }

        tx.execute(
            "INSERT INTO settings (key, value) VALUES ('logic_version', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![LOGIC_VERSION],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn get_settings(&self) -> Result<AppSettings, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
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
                "klipy_api_key" => s.klipy_api_key = v,
                "always_animate_grid" => s.always_animate_grid = v == "true",
                "auto_update_check" => s.auto_update_check = v == "true",
                _ => {}
            }
        }
        Ok(s)
    }

    pub fn save_settings(&self, s: &AppSettings) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let pairs = [
            ("shortcut", s.shortcut.clone()),
            ("auto_paste", s.auto_paste.to_string()),
            ("close_to_tray", s.close_to_tray.to_string()),
            ("paste_mode", s.paste_mode.clone()),
            ("klipy_api_key", s.klipy_api_key.clone()),
            ("always_animate_grid", s.always_animate_grid.to_string()),
            ("auto_update_check", s.auto_update_check.to_string()),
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

    pub fn list_gifs(&self, q: &GifQuery<'_>) -> Result<Vec<GifItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let mut sql = format!(
            "SELECT {SELECT_COLUMNS} FROM gifs g LEFT JOIN favorites f ON f.gif_id = g.id"
        );
        let mut conds: Vec<&str> = Vec::new();
        let mut args: Vec<String> = Vec::new();

        if let Some(cid) = q.collection_id.filter(|c| !c.is_empty()) {
            sql.push_str(" INNER JOIN collection_items ci ON ci.gif_id = g.id");
            conds.push("ci.collection_id = ?");
            args.push(cid.to_string());
        }
        if let Some(st) = q.source_type.filter(|s| !s.is_empty() && *s != "all") {
            conds.push("g.source_type = ?");
            args.push(st.to_string());
        }
        if q.favorites_only {
            conds.push("f.gif_id IS NOT NULL");
        }
        if q.recent_only {
            conds.push("g.last_used_at IS NOT NULL");
        }
        if let Some(u) = q.universe.filter(|u| !u.is_empty() && *u != "all") {
            conds.push("g.universe = ?");
            args.push(u.to_string());
        }
        if let Some(v) = q.vibe.filter(|v| !v.is_empty() && *v != "all") {
            conds.push("g.primary_vibe = ?");
            args.push(v.to_string());
        }
        if !conds.is_empty() {
            sql.push_str(" WHERE ");
            sql.push_str(&conds.join(" AND "));
        }
        sql.push_str(if q.recent_only {
            " ORDER BY g.last_used_at DESC"
        } else {
            " ORDER BY is_fav DESC, g.use_count DESC, g.title COLLATE NOCASE ASC"
        });

        let mut stmt = conn.prepare_cached(&sql).map_err(|e| e.to_string())?;
        let items: Vec<GifItem> = stmt
            .query_map(params_from_iter(args.iter()), row_to_item)
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();

        let Some(pq) = q.query.and_then(PreparedQuery::new) else {
            return Ok(items);
        };

        let mut scored: Vec<(f32, GifItem)> = items
            .into_iter()
            .filter_map(|it| {
                let s = pq.score(&ScoreTarget {
                    title: &it.title,
                    filename: &it.filename,
                    primary_vibe: &it.primary_vibe,
                    universe: &it.universe,
                    tags: &it.tags,
                    is_favorite: it.is_favorite,
                    use_count: it.use_count,
                });
                (s > 0.0).then_some((s, it))
            })
            .collect();
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        Ok(scored.into_iter().map(|(_, it)| it).collect())
    }

    pub fn search_gifs(&self, q: &GifQuery<'_>) -> Result<SearchResponse, String> {
        let items = self.list_gifs(q)?;

        let suggestion = if let Some(raw_q) = q.query.map(|s| s.trim()).filter(|s| s.len() >= 3) {
            if items.len() <= 2 {
                let vocab: Vec<String> = {
                    let conn = self.conn.lock().map_err(|e| e.to_string())?;
                    let mut stmt = conn
                        .prepare_cached("SELECT name FROM tags")
                        .map_err(|e| e.to_string())?;
                    let mapped = stmt
                        .query_map([], |r| r.get::<_, String>(0))
                        .map_err(|e| e.to_string())?;
                    mapped.filter_map(|r| r.ok()).collect()
                };
                suggest_correction(raw_q, &vocab)
            } else {
                None
            }
        } else {
            None
        };

        Ok(SearchResponse { items, suggestion })
    }

    pub fn get_gif(&self, gif_id: &str) -> Result<GifItem, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let sql = format!(
            "SELECT {SELECT_COLUMNS} FROM gifs g LEFT JOIN favorites f ON f.gif_id = g.id WHERE g.id = ?1"
        );
        conn.query_row(&sql, params![gif_id], row_to_item)
            .map_err(|e| e.to_string())
    }

    pub fn pending_media(&self, limit: usize, has_ffmpeg: bool) -> Result<Vec<MediaJob>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT g.id, g.local_path, g.mime_type, g.source_url, g.file_size, g.preview_path FROM gifs g
                 LEFT JOIN favorites f ON f.gif_id = g.id
                 WHERE g.media_state = 0
                    OR (g.gif_path IS NULL AND g.source_url LIKE '%media.tenor.com/%' AND g.media_state = 1)
                    OR (?2 = 1 AND g.media_state = 1 AND g.preview_path IS NULL AND (g.file_size > 1200000 OR g.mime_type LIKE 'video/%'))
                 ORDER BY (f.gif_id IS NOT NULL) DESC, g.use_count DESC, g.created_at DESC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit as i64, i64::from(has_ffmpeg)], |r| {
                Ok(MediaJob {
                    id: r.get(0)?,
                    local_path: r.get(1)?,
                    mime_type: r.get(2)?,
                    source_url: r.get(3)?,
                    file_size: r.get(4)?,
                    preview_path: r.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn set_media(
        &self,
        gif_id: &str,
        poster: Option<&str>,
        preview: Option<&str>,
        phash: Option<&str>,
        state: i64,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE gifs SET poster_path = COALESCE(?1, poster_path),
                preview_path = COALESCE(?2, preview_path),
                phash = COALESCE(?3, phash),
                media_state = ?4 WHERE id = ?5",
            params![poster, preview, phash, state, gif_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn match_owned_urls(&self, urls: &[String]) -> Result<HashMap<String, String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut out = HashMap::new();
        let mut stmt = conn
            .prepare_cached(
                "SELECT g.id FROM gifs g
                 INNER JOIN favorites f ON f.gif_id = g.id
                 WHERE g.source_url = ?1 OR g.share_url = ?1",
            )
            .map_err(|e| e.to_string())?;
        for u in urls {
            if let Ok(Some(id)) = stmt.query_row(params![u], |r| r.get::<_, String>(0)).optional() {
                out.insert(u.clone(), id);
            }
        }
        Ok(out)
    }

    pub fn find_id_by_source_url(&self, url: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id FROM gifs WHERE source_url = ?1 OR share_url = ?1 LIMIT 1",
            params![url],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn set_gif_path(&self, gif_id: &str, path: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("UPDATE gifs SET gif_path = ?1 WHERE id = ?2", params![path, gif_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_mp4_path(&self, gif_id: &str, path: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("UPDATE gifs SET mp4_path = ?1 WHERE id = ?2", params![path, gif_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_favorite(&self, gif_id: &str, fav: bool) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        if fav {
            conn.execute(
                "INSERT OR IGNORE INTO favorites (gif_id, created_at) VALUES (?1, ?2)",
                params![gif_id, Utc::now().to_rfc3339()],
            )
            .map_err(|e| e.to_string())?;
        } else {
            conn.execute("DELETE FROM favorites WHERE gif_id = ?1", params![gif_id])
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn toggle_favorite(&self, gif_id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let removed = conn
            .execute("DELETE FROM favorites WHERE gif_id = ?1", params![gif_id])
            .map_err(|e| e.to_string())?;
        if removed > 0 {
            return Ok(false);
        }
        conn.execute(
            "INSERT INTO favorites (gif_id, created_at) VALUES (?1, ?2)",
            params![gif_id, Utc::now().to_rfc3339()],
        )
        .map_err(|e| e.to_string())?;
        Ok(true)
    }

    pub fn record_usage(&self, gif_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE gifs SET use_count = use_count + 1, last_used_at = ?1 WHERE id = ?2",
            params![Utc::now().to_rfc3339(), gif_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_recent_history(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE gifs SET last_used_at = NULL, use_count = 0 WHERE last_used_at IS NOT NULL OR use_count > 0",
            [],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_gif_metadata(
        &self,
        gif_id: &str,
        title: &str,
        universe: &str,
        primary_vibe: &str,
        tags: &[String],
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        tx.execute(
            "UPDATE gifs SET title = ?1, universe = ?2, primary_vibe = ?3 WHERE id = ?4",
            params![title, universe, primary_vibe, gif_id],
        )
        .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM gif_tags WHERE gif_id = ?1", params![gif_id])
            .map_err(|e| e.to_string())?;
        for tag in tags {
            attach_tag(&tx, gif_id, tag)?;
        }
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn checkpoint_wal(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| e.to_string())
    }

    pub fn delete_gif(&self, gif_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM gifs WHERE id = ?1", params![gif_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_category_counts(
        &self,
        universe: Option<&str>,
        source_type: Option<&str>,
    ) -> Result<CategoryCounts, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let st = source_type.filter(|s| !s.is_empty() && *s != "all").unwrap_or("");
        let (total, anime_cartoon, live_meme): (i64, i64, i64) = conn
            .query_row(
                "SELECT COUNT(1),
                        COALESCE(SUM(universe = 'anime_cartoon'), 0),
                        COALESCE(SUM(universe = 'live_meme'), 0)
                 FROM gifs WHERE (?1 = '' OR source_type = ?1)",
                params![st],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .map_err(|e| e.to_string())?;

        let u = universe.filter(|u| !u.is_empty() && *u != "all").unwrap_or("");
        let mut stmt = conn
            .prepare_cached(
                "SELECT primary_vibe, COUNT(1) FROM gifs
                 WHERE (?1 = '' OR universe = ?1) AND (?2 = '' OR source_type = ?2)
                 GROUP BY primary_vibe",
            )
            .map_err(|e| e.to_string())?;
        let vibes = stmt
            .query_map(params![u, st], |r| Ok(VibeCount { vibe: r.get(0)?, count: r.get(1)? }))
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();

        Ok(CategoryCounts { total, anime_cartoon, live_meme, vibes })
    }

    pub fn total_count(&self) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row("SELECT COUNT(1) FROM gifs", [], |r| r.get(0))
            .map_err(|e| e.to_string())
    }
}

fn add_column_if_missing(conn: &Connection, table: &str, col: &str, ddl: &str) -> Result<(), String> {
    let exists: bool = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .and_then(|mut s| {
            let names: Vec<String> = s
                .query_map([], |r| r.get::<_, String>(1))?
                .filter_map(|x| x.ok())
                .collect();
            Ok(names.iter().any(|n| n == col))
        })
        .map_err(|e| e.to_string())?;
    if !exists {
        conn.execute(&format!("ALTER TABLE {table} ADD COLUMN {col} {ddl}"), [])
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub(super) fn attach_tag(conn: &Connection, gif_id: &str, tag: &str) -> Result<(), String> {
    let clean = tag.trim().to_lowercase().replace(TAG_SEP, " ");
    if clean.is_empty() {
        return Ok(());
    }
    conn.execute("INSERT OR IGNORE INTO tags (name) VALUES (?1)", params![clean])
        .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT OR IGNORE INTO gif_tags (gif_id, tag_id) SELECT ?1, id FROM tags WHERE name = ?2",
        params![gif_id, clean],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn dedup_filters_collections_and_recent_clear() {
        let tmp = env::temp_dir().join(format!("mimora_db_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let db = Database::init(&tmp).unwrap();

        let a = tmp.join("gojo-hype.gif");
        let b = tmp.join("coding-late-night.mp4");
        fs::write(&a, b"GIF89a_alpha").unwrap();
        fs::write(&b, b"ftypmp42_beta").unwrap();

        let (id_a, ins_a) = db.import_single_file(&a, false, None, None, None, &[]).unwrap();
        let (_, dup_a) = db.import_single_file(&a, false, None, None, None, &[]).unwrap();
        let (id_b, ins_b) = db.import_single_file(&b, false, None, None, None, &[]).unwrap();
        assert!(ins_a && !dup_a && ins_b);
        assert_eq!(db.total_count().unwrap(), 2);

        let anime = db
            .list_gifs(&GifQuery {
                universe: Some("anime_cartoon"),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(anime.len(), 1);
        assert_eq!(anime[0].id, id_a);

        db.record_usage(&id_b).unwrap();
        assert_eq!(
            db.list_gifs(&GifQuery {
                recent_only: true,
                ..Default::default()
            })
            .unwrap()
            .len(),
            1
        );
        db.clear_recent_history().unwrap();
        assert_eq!(
            db.list_gifs(&GifQuery {
                recent_only: true,
                ..Default::default()
            })
            .unwrap()
            .len(),
            0
        );

        let col = db.create_collection("Test Pack", "").unwrap();
        db.add_to_collection(&col.id, &id_a).unwrap();
        assert_eq!(
            db.list_gifs(&GifQuery {
                collection_id: Some(&col.id),
                ..Default::default()
            })
            .unwrap()
            .len(),
            1
        );
        db.remove_from_collection(&col.id, &id_a).unwrap();
        assert_eq!(
            db.list_gifs(&GifQuery {
                collection_id: Some(&col.id),
                ..Default::default()
            })
            .unwrap()
            .len(),
            0
        );

        let klip = tmp.join("klipy-sample.gif");
        fs::write(&klip, b"GIF89a_klipy").unwrap();
        let klip_url = "https://cdn.klipy.com/sample.gif";
        let (klip_id, _) = db
            .import_single_file(&klip, false, Some("klipy"), Some(klip_url), Some(klip_url), &[])
            .unwrap();
        db.set_favorite(&klip_id, true).unwrap();
        assert_eq!(
            db.match_owned_urls(&[klip_url.to_string()]).unwrap().get(klip_url),
            Some(&klip_id)
        );
        db.set_favorite(&klip_id, false).unwrap();
        assert!(db.match_owned_urls(&[klip_url.to_string()]).unwrap().is_empty());
        assert_eq!(db.find_id_by_source_url(klip_url).unwrap(), Some(klip_id.clone()));

        // Regression check: KLIPY/non-Tenor source URLs marked media_state=1 or 3 must never spin in pending_media.
        db.set_media(&klip_id, Some("poster.jpg"), None, None, 1).unwrap();
        let pending_no_ff = db.pending_media(16, false).unwrap();
        assert!(!pending_no_ff.iter().any(|j| j.id == klip_id));
        db.set_media(&klip_id, Some("poster.jpg"), None, None, 3).unwrap();
        let pending_with_ff = db.pending_media(16, true).unwrap();
        assert!(!pending_with_ff.iter().any(|j| j.id == klip_id));

        let _ = fs::remove_dir_all(&tmp);
    }
}
