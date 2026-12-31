pub mod collections;
pub mod import;
pub mod queries;
pub mod settings;

use crate::logic_engine::classify_and_tag_with_title;
use crate::media::TenorRef;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

const LOGIC_VERSION: &str = "8";
const CURRENT_SCHEMA_VERSION: i64 = 3;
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
    #[serde(default = "default_true")]
    pub always_animate_grid: bool,
    #[serde(default = "default_true")]
    pub auto_update_check: bool,
    #[serde(default = "default_true")]
    pub launch_at_startup: bool,
    #[serde(default)]
    pub offline_mode: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            shortcut: "CommandOrControl+Shift+G".to_string(),
            auto_paste: true,
            close_to_tray: true,
            paste_mode: "smart".to_string(),
            always_animate_grid: true,
            auto_update_check: true,
            launch_at_startup: true,
            offline_mode: false,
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
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

/// Thread-safe SQLite store with WAL-mode concurrent reader & serialized writer connections.
pub struct Database {
    pub writer: Mutex<Connection>,
    pub reader: Mutex<Connection>,
    pub media_dir: PathBuf,
}

pub(super) const SELECT_COLUMNS: &str = "g.id, g.title, g.filename, g.local_path, g.mime_type, g.universe,
    g.primary_vibe, g.use_count, g.last_used_at, g.created_at, g.source_provider, g.source_url,
    g.share_url, g.poster_path, g.preview_path, g.gif_path, g.mp4_path,
    CASE WHEN f.gif_id IS NOT NULL THEN 1 ELSE 0 END AS is_fav,
    (SELECT GROUP_CONCAT(t.name, char(31)) FROM gif_tags gt JOIN tags t ON t.id = gt.tag_id
      WHERE gt.gif_id = g.id) AS tag_list";

pub(super) fn row_to_item(r: &rusqlite::Row) -> rusqlite::Result<GifItem> {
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

        let db_path = app_data_dir.join("mimora.db");
        let writer = Connection::open(&db_path).map_err(|e| e.to_string())?;
        writer
            .execute_batch(
                "
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = FULL;
                PRAGMA foreign_keys = ON;
                PRAGMA temp_store = MEMORY;
                PRAGMA cache_size = -16000;
                PRAGMA mmap_size = 67108864;
                PRAGMA busy_timeout = 5000;
                ",
            )
            .map_err(|e| e.to_string())?;

        run_migrations(&writer)?;

        let reader = Connection::open(&db_path).map_err(|e| e.to_string())?;
        reader
            .execute_batch(
                "
                PRAGMA query_only = ON;
                PRAGMA foreign_keys = ON;
                PRAGMA temp_store = MEMORY;
                PRAGMA cache_size = -16000;
                PRAGMA mmap_size = 67108864;
                PRAGMA busy_timeout = 5000;
                ",
            )
            .map_err(|e| e.to_string())?;

        let db = Self {
            writer: Mutex::new(writer),
            reader: Mutex::new(reader),
            media_dir,
        };
        db.migrate_logic()?;
        {
            let conn = db.writer.lock().map_err(|e| e.to_string())?;
            conn.execute("DELETE FROM settings WHERE key = 'klipy_api_key'", [])
                .map_err(|e| e.to_string())?;
        }
        Ok(db)
    }

    /// Re-runs classification and links Tenor sources whenever the logic engine changes.
    fn migrate_logic(&self) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        let ver: Option<String> = conn
            .query_row("SELECT value FROM settings WHERE key = 'logic_version'", [], |r| r.get(0))
            .optional()
            .map_err(|e| e.to_string())?;
        if ver.as_deref() == Some(LOGIC_VERSION) {
            return Ok(());
        }
        if let (Some(cur), Ok(target)) = (
            ver.as_deref().and_then(|v| v.parse::<u32>().ok()),
            LOGIC_VERSION.parse::<u32>(),
        ) {
            if cur >= target {
                return Ok(());
            }
        }

        let mut stmt = conn
            .prepare(
                "SELECT g.id, g.filename, g.source_url, g.title,
                        COALESCE((SELECT GROUP_CONCAT(t.name, ' ') FROM gif_tags gt JOIN tags t ON t.id = gt.tag_id WHERE gt.gif_id = g.id), '')
                 FROM gifs g",
            )
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String, Option<String>, String, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();
        drop(stmt);

        const OLD_VIBE_TAGS: &[&str] = &[
            "laugh", "fun", "hype", "love", "rage", "shock", "sarcasm", "serious", "tired",
            "relax", "dead", "sad", "reply", "me_irl", "general", "shade", "relatable",
        ];
        let promoted_vibes: Option<&[&str]> = match ver.as_deref() {
            Some("5") => Some(&["dead", "relax"]),
            Some("6") => Some(&["relax"]),
            Some("7") => Some(&[]),
            _ => None,
        };

        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        for (id, filename, source_url, current_title, raw_tags) in rows {
            let mut src = source_url;
            if src.as_deref().and_then(TenorRef::parse).is_none() {
                if let Some(stem_tref) = TenorRef::parse(&format!("https://media.tenor.com/{}", filename)) {
                    src = Some(stem_tref.share_gif());
                }
            }
            let tenor = src.as_deref().and_then(TenorRef::parse);
            let preserved_tags: Vec<String> = raw_tags
                .split_whitespace()
                .filter(|t| !OLD_VIBE_TAGS.contains(t))
                .map(|t| t.to_string())
                .collect();
            let classified = classify_and_tag_with_title(
                &filename,
                (!current_title.trim().is_empty()).then_some(current_title.as_str()),
                &preserved_tags,
            );
            if let Some(only_vibes) = promoted_vibes {
                if !only_vibes.contains(&classified.primary_vibe.as_str()) {
                    continue;
                }
                tx.execute(
                    "UPDATE gifs SET primary_vibe = ?1 WHERE id = ?2",
                    params![classified.primary_vibe, id],
                )
                .map_err(|e| e.to_string())?;
            } else {
                let final_title = if current_title.trim().is_empty() {
                    classified.clean_title
                } else {
                    current_title
                };
                tx.execute(
                    "UPDATE gifs SET
                        title = ?1,
                        universe = ?2,
                        primary_vibe = ?3,
                        source_url = ?4,
                        source_provider = COALESCE(?5, source_provider),
                        source_id = COALESCE(?6, source_id),
                        share_url = COALESCE(?7, share_url)
                     WHERE id = ?8",
                    params![
                        final_title,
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
            }

            // Refresh mood/universe tags while keeping custom & provider tags intact
            tx.execute(
                "DELETE FROM gif_tags WHERE gif_id = ?1 AND tag_id IN (
                    SELECT id FROM tags WHERE name IN ('laugh','fun','hype','love','rage','shock','sarcasm','serious','tired','relax','dead','sad','reply','me_irl','general','shade','relatable')
                 )",
                params![id],
            )
            .map_err(|e| e.to_string())?;
            for tag in classified.auto_tags {
                attach_tag(&tx, &id, &tag)?;
            }
            sync_fts_row(&tx, &id)?;
        }

        // Logic v8: convert previously downloaded KLIPY items to bookmark references using
        // their original KLIPY CDN URLs while keeping titles, moods, favourites, and packs.
        tx.execute(
            "UPDATE gifs
             SET source_type = 'provider',
                 source_provider = 'klipy',
                 local_path = '',
                 file_size = 0,
                 share_url = COALESCE(NULLIF(share_url, ''), source_url),
                 preview_path = CASE
                     WHEN preview_path LIKE 'http%' THEN preview_path
                     ELSE COALESCE(NULLIF(source_url, ''), share_url)
                 END,
                 media_state = 3
             WHERE (
                    LOWER(COALESCE(source_url, '')) LIKE '%klipy.com/%'
                 OR LOWER(COALESCE(share_url, '')) LIKE '%klipy.com/%'
                 OR LOWER(COALESCE(source_url, '')) LIKE '%klipy.co/%'
                 OR LOWER(COALESCE(share_url, '')) LIKE '%klipy.co/%'
             )
               AND (source_type != 'provider' OR local_path != '' OR preview_path IS NULL OR preview_path NOT LIKE 'http%')",
            [],
        )
        .map_err(|e| e.to_string())?;

        tx.execute(
            "INSERT INTO settings (key, value) VALUES ('logic_version', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![LOGIC_VERSION],
        )
        .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }
}

fn run_migrations(conn: &Connection) -> Result<(), String> {
    let user_ver: i64 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    if user_ver < 1 {
        conn.execute_batch(
            "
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
            add_column_if_missing(conn, "gifs", col, ddl)?;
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
        conn.execute_batch("PRAGMA user_version = 1;").map_err(|e| e.to_string())?;
    }

    if user_ver < 2 {
        conn.execute_batch(
            "CREATE VIRTUAL TABLE IF NOT EXISTS gifs_fts USING fts5(
                gif_id UNINDEXED,
                title,
                filename,
                primary_vibe,
                tags_text,
                tokenize='unicode61'
            );",
        )
        .map_err(|e| e.to_string())?;
        rebuild_fts_all(conn)?;
        conn.execute_batch("PRAGMA user_version = 2;")
            .map_err(|e| e.to_string())?;
    }

    if user_ver < 3 {
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        add_column_if_missing(&tx, "gifs", "last_activity_at", "TEXT")?;
        tx.execute_batch(
            "UPDATE gifs SET last_activity_at = NULLIF(MAX(
                 COALESCE(last_used_at, ''),
                 COALESCE((SELECT created_at FROM favorites WHERE gif_id = gifs.id), '')
             ), '');
             CREATE INDEX IF NOT EXISTS idx_gifs_last_activity ON gifs(last_activity_at);
             CREATE TRIGGER IF NOT EXISTS favorite_activity AFTER INSERT ON favorites
             BEGIN
                 UPDATE gifs SET last_activity_at = NEW.created_at WHERE id = NEW.gif_id;
             END;",
        )
        .map_err(|e| e.to_string())?;
        tx.execute_batch(&format!("PRAGMA user_version = {CURRENT_SCHEMA_VERSION};"))
            .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
    }

    Ok(())
}

pub(crate) fn sync_fts_row(conn: &Connection, gif_id: &str) -> Result<(), String> {
    conn.execute("DELETE FROM gifs_fts WHERE gif_id = ?1", params![gif_id])
        .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO gifs_fts (gif_id, title, filename, primary_vibe, tags_text)
         SELECT g.id, g.title, g.filename, g.primary_vibe,
                COALESCE((SELECT GROUP_CONCAT(t.name, ' ') FROM gif_tags gt JOIN tags t ON t.id = gt.tag_id WHERE gt.gif_id = g.id), '')
         FROM gifs g WHERE g.id = ?1",
        params![gif_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub(crate) fn rebuild_fts_all(conn: &Connection) -> Result<(), String> {
    conn.execute("DELETE FROM gifs_fts", []).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO gifs_fts (gif_id, title, filename, primary_vibe, tags_text)
         SELECT g.id, g.title, g.filename, g.primary_vibe,
                COALESCE((SELECT GROUP_CONCAT(t.name, ' ') FROM gif_tags gt JOIN tags t ON t.id = gt.tag_id WHERE gt.gif_id = g.id), '')
         FROM gifs g",
        [],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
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
    fn dedup_filters_collections_recent_and_fts5() {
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

        // FTS5 indexed prefix search & typo fallback check
        let fts_hits = db
            .list_gifs(&GifQuery {
                query: Some("gojo"),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(fts_hits.len(), 1);
        assert_eq!(fts_hits[0].id, id_a);

        let typo_hits = db
            .list_gifs(&GifQuery {
                query: Some("codng"),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(typo_hits.len(), 1);
        assert_eq!(typo_hits[0].id, id_b);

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

        db.set_media(&klip_id, Some("poster.jpg"), None, None, 1).unwrap();
        let pending_no_ff = db.pending_media(16, false).unwrap();
        assert!(!pending_no_ff.iter().any(|j| j.id == klip_id));
        db.set_media(&klip_id, Some("poster.jpg"), None, None, 3).unwrap();
        let pending_with_ff = db.pending_media(16, true).unwrap();
        assert!(!pending_with_ff.iter().any(|j| j.id == klip_id));

        // Strict validation & FTS5 reserved-keyword query safety checks
        assert!(db.create_collection("   ", "").is_err());
        assert!(db.rename_collection(&col.id, "   ").is_err());
        assert!(db
            .update_gif_metadata(&id_a, "   ", "anime_cartoon", "hype", &[])
            .is_err());
        assert!(db
            .update_gif_metadata(&id_a, "Gojo", "invalid_universe", "hype", &[])
            .is_err());
        for keyword in ["not", "OR", "and", "NEAR \"quote\""] {
            assert!(db
                .search_gifs(&GifQuery {
                    query: Some(keyword),
                    ..Default::default()
                })
                .is_ok());
        }

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn latest_added_ordering_and_explicit_title_preserved() {
        let tmp = env::temp_dir().join(format!("mimora_order_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let db = Database::init(&tmp).unwrap();

        let first = tmp.join("first-reaction.gif");
        let second = tmp.join("pa-san-ab12cd34.gif");
        fs::write(&first, b"GIF89a_first").unwrap();
        fs::write(&second, b"GIF89a_second").unwrap();

        let (id_first, _) = db.import_single_file(&first, false, None, None, None, &[]).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        let (id_second, ins_second) = db
            .import_single_file_with_title(
                &second,
                false,
                Some("klipy"),
                Some("https://static.klipy.com/pa-san.gif"),
                Some("https://static.klipy.com/pa-san.gif"),
                Some("PA-san Bocchi The Rock"),
                &["bocchi".into()],
            )
            .unwrap();
        assert!(ins_second);
        assert_eq!(db.get_gif(&id_second).unwrap().title, "PA-san Bocchi The Rock");

        // Latest added is first in Library even when older clip has higher use_count
        db.record_usage(&id_first).unwrap();
        let library = db.list_gifs(&GifQuery::default()).unwrap();
        assert_eq!(library[0].id, id_second);
        assert_eq!(library[1].id, id_first);

        // Latest favorited is first in Favourites
        db.set_favorite(&id_second, true).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        db.set_favorite(&id_first, true).unwrap();
        let favs = db
            .list_gifs(&GifQuery {
                favorites_only: true,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(favs[0].id, id_first);
        assert_eq!(favs[1].id, id_second);

        // Latest added to collection is first in Collections
        let col = db.create_collection("Latest Order", "").unwrap();
        db.add_to_collection(&col.id, &id_first).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        db.add_to_collection(&col.id, &id_second).unwrap();
        let col_items = db
            .list_gifs(&GifQuery {
                collection_id: Some(&col.id),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(col_items[0].id, id_second);
        assert_eq!(col_items[1].id, id_first);

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn v5_to_v6_promotes_dead_gifs_without_wiping_manual_sorts() {
        let tmp = env::temp_dir().join(format!("mimora_v6_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        {
            let db = Database::init(&tmp).unwrap();
            let skull = tmp.join("anime-skeletons-staring.webp");
            let custom = tmp.join("regulus-corneas.gif");
            fs::write(&skull, b"RIFF_skull").unwrap();
            fs::write(&custom, b"GIF89a_regulus").unwrap();

            let (skull_id, _) = db.import_single_file(&skull, false, None, None, None, &[]).unwrap();
            let (custom_id, _) = db.import_single_file(&custom, false, None, None, None, &[]).unwrap();

            // Simulate v5 DB where skull was previously 'serious' and user manually sorted Regulus as 'laugh'
            db.update_gif_metadata(&skull_id, "Anime Skeletons Staring", "anime_cartoon", "serious", &[]).unwrap();
            db.update_gif_metadata(&custom_id, "Regulus Corneas", "anime_cartoon", "laugh", &[]).unwrap();
            {
                let conn = db.writer.lock().unwrap();
                conn.execute("UPDATE settings SET value = '5' WHERE key = 'logic_version'", [])
                    .unwrap();
            }
        }

        // Re-opening runs v5 -> v6 migration
        let reopened = Database::init(&tmp).unwrap();
        let all = reopened.list_gifs(&GifQuery::default()).unwrap();
        let skull_row = all.iter().find(|g| g.filename == "anime-skeletons-staring.webp").unwrap();
        let custom_row = all.iter().find(|g| g.filename == "regulus-corneas.gif").unwrap();
        assert_eq!(skull_row.primary_vibe, "dead");
        assert_eq!(custom_row.primary_vibe, "laugh");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn v6_to_v7_promotes_relax_gifs_without_wiping_manual_sorts() {
        let tmp = env::temp_dir().join(format!("mimora_v7_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        {
            let db = Database::init(&tmp).unwrap();
            let chill = tmp.join("chill-guy-my-new-character.mp4");
            let custom = tmp.join("regulus-corneas.gif");
            fs::write(&chill, b"MP4_chill").unwrap();
            fs::write(&custom, b"GIF89a_regulus").unwrap();

            let (chill_id, _) = db.import_single_file(&chill, false, None, None, None, &[]).unwrap();
            let (custom_id, _) = db.import_single_file(&custom, false, None, None, None, &[]).unwrap();

            // Simulate v6 DB where chill-guy was 'general' and custom item was manually sorted as 'hype'
            db.update_gif_metadata(&chill_id, "Chill Guy New Character", "live_meme", "general", &[]).unwrap();
            db.update_gif_metadata(&custom_id, "Regulus Corneas", "anime_cartoon", "hype", &[]).unwrap();
            {
                let conn = db.writer.lock().unwrap();
                conn.execute("UPDATE settings SET value = '6' WHERE key = 'logic_version'", [])
                    .unwrap();
            }
        }

        // Re-opening runs v6 -> v7 migration
        let reopened = Database::init(&tmp).unwrap();
        let all = reopened.list_gifs(&GifQuery::default()).unwrap();
        let chill_row = all.iter().find(|g| g.filename == "chill-guy-my-new-character.mp4").unwrap();
        let custom_row = all.iter().find(|g| g.filename == "regulus-corneas.gif").unwrap();
        assert_eq!(chill_row.primary_vibe, "relax");
        assert_eq!(custom_row.primary_vibe, "hype");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn recent_includes_klipy_uses_and_favorites_without_duplicate_bookmarks() {
        let tmp = env::temp_dir().join(format!("mimora_history_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let db = Database::init(&tmp).unwrap();
        let local = tmp.join("local.gif");
        fs::write(&local, b"GIF89a_local").unwrap();
        let (local_id, _) = db.import_single_file(&local, false, None, None, None, &[]).unwrap();
        db.record_usage(&local_id).unwrap();

        let save = |favorite| db.save_klipy_bookmark(
            "klipy-usage", "Wave", "https://cdn.klipy.com/wave-preview.gif",
            "https://cdn.klipy.com/wave.gif", &[], favorite,
        ).unwrap();
        let remote_id = save(false);
        db.record_usage(&remote_id).unwrap();
        assert!(!db.get_gif(&remote_id).unwrap().is_favorite);
        assert_eq!(save(true), remote_id);
        assert_eq!(save(false), remote_id);
        assert!(db.get_gif(&remote_id).unwrap().is_favorite);
        assert_eq!(db.get_gif(&remote_id).unwrap().use_count, 1);

        let liked_id = db.save_klipy_bookmark(
            "klipy-like", "Smile", "https://cdn.klipy.com/smile-preview.gif",
            "https://cdn.klipy.com/smile.gif", &[], true,
        ).unwrap();
        assert_eq!(db.get_gif(&liked_id).unwrap().use_count, 0);
        assert!(db.get_gif(&liked_id).unwrap().last_used_at.is_none());
        // A previously imported library GIF rewired to stream from KLIPY (sha256 content_hash, empty local_path)
        // stays visible in "All" even when not favorited or recently used.
        let imported_file = tmp.join("legacy-klipy.gif");
        fs::write(&imported_file, b"GIF89a_legacy_klipy").unwrap();
        let (legacy_id, _) = db.import_single_file(&imported_file, false, Some("klipy"), Some("https://static.klipy.com/legacy.gif"), None, &[]).unwrap();
        db.writer.lock().unwrap().execute(
            "UPDATE gifs SET source_type = 'provider', source_provider = 'klipy', local_path = '', file_size = 0 WHERE id = ?1",
            params![&legacy_id],
        ).unwrap();

        let recent = GifQuery { recent_only: true, ..Default::default() };
        let all = GifQuery::default();
        let items = db.list_gifs(&recent).unwrap();
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].id, liked_id);
        db.record_usage(&remote_id).unwrap();
        assert_eq!(db.list_gifs(&recent).unwrap()[0].id, remote_id);
        assert_eq!(db.list_gifs(&all).unwrap().len(), 4);
        assert_eq!(db.get_category_counts(None, None).unwrap().total, 4);

        // Unliking a Discover KLIPY bookmark removes it from "All" and category counts while keeping it in Recents,
        // and does NOT hide the imported library GIF.
        db.set_favorite(&remote_id, false).unwrap();
        assert_eq!(db.list_gifs(&recent).unwrap().len(), 3);
        assert_eq!(db.list_gifs(&all).unwrap().len(), 3);
        assert!(db.list_gifs(&all).unwrap().iter().all(|g| g.id != remote_id));
        assert!(db.list_gifs(&all).unwrap().iter().any(|g| g.id == legacy_id));
        assert_eq!(db.get_category_counts(None, None).unwrap().total, 3);
        assert_eq!(db.total_count().unwrap(), 4);
        let manifest = crate::backup::build_manifest(&db, false).unwrap();
        crate::backup::restore_manifest_into_db(&db, &manifest).unwrap();
        assert_eq!(db.list_gifs(&recent).unwrap()[0].id, remote_id);

        db.clear_recent_history().unwrap();
        assert!(db.list_gifs(&recent).unwrap().is_empty());
        assert!(db.get_gif(&liked_id).unwrap().is_favorite);
        let cleared = crate::backup::build_manifest(&db, false).unwrap();
        crate::backup::restore_manifest_into_db(&db, &cleared).unwrap();
        assert!(db.list_gifs(&recent).unwrap().is_empty());

        drop(db);
        let reopened = Database::init(&tmp).unwrap();
        assert!(reopened.list_gifs(&recent).unwrap().is_empty());
        drop(reopened);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn activity_migration_recovers_existing_favorites_and_uses() {
        let tmp = env::temp_dir().join(format!("mimora_history_migration_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let db = Database::init(&tmp).unwrap();
        let id = db.save_klipy_bookmark(
            "old-klipy", "Old favourite", "https://cdn.klipy.com/old.gif",
            "https://cdn.klipy.com/old.gif", &[], true,
        ).unwrap();
        let local = tmp.join("local.gif");
        fs::write(&local, b"GIF89a_local").unwrap();
        let (local_id, _) = db.import_single_file(&local, false, None, None, None, &[]).unwrap();
        db.record_usage(&local_id).unwrap();
        db.writer.lock().unwrap().execute_batch(
            "DROP TRIGGER favorite_activity;
             DROP INDEX idx_gifs_last_activity;
             ALTER TABLE gifs DROP COLUMN last_activity_at;
             PRAGMA user_version = 2;"
        ).unwrap();
        drop(db);
        let reopened = Database::init(&tmp).unwrap();
        let recent = reopened.list_gifs(&GifQuery { recent_only: true, ..Default::default() }).unwrap();
        assert_eq!(recent.len(), 2);
        assert!(recent.iter().any(|item| item.id == id));
        assert!(recent.iter().any(|item| item.id == local_id));
        drop(reopened);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn klipy_bookmark_stays_out_of_local_library_and_survives_zip_backup() {
        let tmp = env::temp_dir().join(format!("mimora_bookmark_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let db = Database::init(&tmp).unwrap();

        let gif_id = db
            .save_klipy_bookmark(
                "klipy-77",
                "PA-san Chill",
                "https://static.klipy.com/preview/pasan.gif",
                "https://static.klipy.com/hd/pasan.gif",
                &["bocchi".to_string()],
                true,
            )
            .unwrap();

        // Bookmark exists in Favourites & Library, never in Local, with zero permanent file stored
        let favs = db
            .list_gifs(&GifQuery {
                favorites_only: true,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(favs.len(), 1);
        assert_eq!(favs[0].id, gif_id);
        assert!(favs[0].local_path.is_empty());
        assert_eq!(
            favs[0].preview_path.as_deref(),
            Some("https://static.klipy.com/preview/pasan.gif")
        );
        assert_eq!(
            favs[0].share_url.as_deref(),
            Some("https://static.klipy.com/hd/pasan.gif")
        );

        let local_only = db
            .list_gifs(&GifQuery {
                source_type: Some("local"),
                ..Default::default()
            })
            .unwrap();
        assert!(local_only.is_empty());

        let owned = db
            .match_owned_urls(&["https://static.klipy.com/hd/pasan.gif".to_string()])
            .unwrap();
        assert_eq!(owned.get("https://static.klipy.com/hd/pasan.gif"), Some(&gif_id));

        // ZIP backup/restore succeeds without requiring a local file for remote bookmarks
        let zip_path = tmp.join("bookmark-backup.zip");
        let bundled = crate::backup::export_zip_backup(&db, &zip_path).unwrap();
        assert_eq!(bundled.media_files_included, 0);
        assert_eq!(bundled.media_files_unavailable, 0);
        crate::backup::factory_reset(&db).unwrap();
        let summary = crate::backup::restore_backup(&db, &zip_path).unwrap();
        assert_eq!(summary.gifs_restored, 1);

        // Unstarring removes the remote bookmark from Favourites while keeping it out of Local
        db.set_favorite(&gif_id, false).unwrap();
        let favs_after_unstar = db
            .list_gifs(&GifQuery {
                favorites_only: true,
                ..Default::default()
            })
            .unwrap();
        assert!(favs_after_unstar.is_empty());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn v7_to_v8_rewires_local_klipy_to_bookmarks_and_repairs_missing_local_files() {
        let tmp = env::temp_dir().join(format!("mimora_v8_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let klipy_id: String;
        let discord_id: String;
        {
            let db = Database::init(&tmp).unwrap();
            let k_file = tmp.join("pasan-klipy.gif");
            let d_file = tmp.join("bro-gone.gif");
            fs::write(&k_file, b"GIF89a_klipy").unwrap();
            fs::write(&d_file, b"GIF89a_discord").unwrap();

            (klipy_id, _) = db
                .import_single_file(
                    &k_file,
                    false,
                    Some("klipy"),
                    Some("https://static.klipy.com/ii/abc/pasan.gif"),
                    Some("https://static.klipy.com/ii/abc/pasan.gif"),
                    &[],
                )
                .unwrap();
            db.set_favorite(&klipy_id, true).unwrap();

            (discord_id, _) = db
                .import_single_file(
                    &d_file,
                    false,
                    None,
                    Some("https://cdn.discordapp.com/attachments/10/20/bro.gif?ex=old"),
                    None,
                    &[],
                )
                .unwrap();
            fs::remove_file(&d_file).unwrap();

            // Simulate v7 DB with legacy local_path on KLIPY row
            let conn = db.writer.lock().unwrap();
            conn.execute(
                "UPDATE gifs SET source_type = 'local', file_size = 123, media_state = 0 WHERE id = ?1",
                params![&klipy_id],
            )
            .unwrap();
            conn.execute("UPDATE settings SET value = '7' WHERE key = 'logic_version'", [])
                .unwrap();
        }

        let reopened = Database::init(&tmp).unwrap();
        let k_row = reopened.get_gif(&klipy_id).unwrap();
        assert_eq!(k_row.source_provider.as_deref(), Some("klipy"));
        assert!(k_row.local_path.is_empty());
        assert_eq!(k_row.preview_path.as_deref(), Some("https://static.klipy.com/ii/abc/pasan.gif"));
        assert!(k_row.is_favorite);

        // Re-importing the recovered Discord file via fresh signed URL heals the existing row in place
        let recovered = tmp.join("bro-recovered.gif");
        fs::write(&recovered, b"GIF89a_discord").unwrap();
        let (repaired_id, inserted) = reopened
            .import_single_file(
                &recovered,
                true,
                Some("url"),
                Some("https://cdn.discordapp.com/attachments/10/20/bro.gif?ex=new_sig"),
                None,
                &[],
            )
            .unwrap();
        assert_eq!(repaired_id, discord_id);
        assert!(!inserted);
        let d_row = reopened.get_gif(&discord_id).unwrap();
        assert!(Path::new(&d_row.local_path).is_file());

        let _ = fs::remove_dir_all(&tmp);
    }
}
