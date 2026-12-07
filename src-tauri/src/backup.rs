use crate::db::{rebuild_fts_all, AppSettings, Database};
use chrono::Utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupGifRow {
    pub id: String,
    pub title: String,
    pub filename: String,
    pub local_path: String,
    pub archived_rel_path: Option<String>,
    pub mime_type: String,
    pub file_size: i64,
    pub content_hash: String,
    pub phash: Option<String>,
    pub universe: String,
    pub primary_vibe: String,
    pub use_count: i64,
    pub last_used_at: Option<String>,
    pub created_at: String,
    pub source_type: String,
    pub source_provider: Option<String>,
    pub source_url: Option<String>,
    pub source_id: Option<String>,
    pub share_url: Option<String>,
    #[serde(default)]
    pub preview_url: Option<String>,
    pub is_favorite: bool,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupCollectionRow {
    pub id: String,
    pub name: String,
    pub description: String,
    pub created_at: String,
    pub gif_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupManifest {
    pub version: u32,
    pub exported_at: String,
    pub settings: AppSettings,
    pub gifs: Vec<BackupGifRow>,
    pub collections: Vec<BackupCollectionRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub auto_backup_path: String,
    pub last_auto_backup: Option<String>,
    pub total_gifs: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreSummary {
    pub gifs_restored: usize,
    pub collections_restored: usize,
}

pub fn build_manifest(db: &Database, include_archive_paths: bool) -> Result<BackupManifest, String> {
    let settings = db.get_settings()?;
    let conn = db.reader.lock().map_err(|e| e.to_string())?;

    let mut gif_stmt = conn
        .prepare(
            "SELECT g.id, g.title, g.filename, g.local_path, g.mime_type, g.file_size,
                    g.content_hash, g.phash, g.universe, g.primary_vibe, g.use_count,
                    g.last_used_at, g.created_at, g.source_type, g.source_provider,
                    g.source_url, g.source_id, g.share_url,
                    CASE WHEN f.gif_id IS NOT NULL THEN 1 ELSE 0 END,
                    CASE WHEN g.preview_path LIKE 'http%' THEN g.preview_path ELSE NULL END
             FROM gifs g LEFT JOIN favorites f ON f.gif_id = g.id",
        )
        .map_err(|e| e.to_string())?;

    let mut tags_by_gif: std::collections::HashMap<String, Vec<String>> =
        std::collections::HashMap::new();
    {
        let mut all_tags = conn
            .prepare("SELECT gt.gif_id, t.name FROM gif_tags gt INNER JOIN tags t ON t.id = gt.tag_id")
            .map_err(|e| e.to_string())?;
        let tag_rows = all_tags
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        for (gid, tname) in tag_rows.flatten() {
            tags_by_gif.entry(gid).or_default().push(tname);
        }
    }

    let mut used_rel = HashSet::new();
    let rows = gif_stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, Option<String>>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, i64>(10)?,
                r.get::<_, Option<String>>(11)?,
                r.get::<_, String>(12)?,
                r.get::<_, String>(13)?,
                r.get::<_, Option<String>>(14)?,
                r.get::<_, Option<String>>(15)?,
                r.get::<_, Option<String>>(16)?,
                r.get::<_, Option<String>>(17)?,
                r.get::<_, i64>(18)? == 1,
                r.get::<_, Option<String>>(19)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut gifs = Vec::new();
    for row in rows.flatten() {
        let id = row.0.clone();
        let tags = tags_by_gif.remove(&id).unwrap_or_default();

        let archived_rel_path = if include_archive_paths && Path::new(&row.3).is_file() {
            let clean_name = row.2.replace(['/', '\\', ':'], "_");
            let mut rel = format!("media/{}_{}", &id[..8.min(id.len())], clean_name);
            while !used_rel.insert(rel.clone()) {
                rel = format!("media/{}_{}", id, clean_name);
            }
            Some(rel)
        } else {
            None
        };

        gifs.push(BackupGifRow {
            id: row.0,
            title: row.1,
            filename: row.2,
            local_path: row.3,
            archived_rel_path,
            mime_type: row.4,
            file_size: row.5,
            content_hash: row.6,
            phash: row.7,
            universe: row.8,
            primary_vibe: row.9,
            use_count: row.10,
            last_used_at: row.11,
            created_at: row.12,
            source_type: row.13,
            source_provider: row.14,
            source_url: row.15,
            source_id: row.16,
            share_url: row.17,
            preview_url: row.19,
            is_favorite: row.18,
            tags,
        });
    }

    let mut items_by_col: std::collections::HashMap<String, Vec<String>> =
        std::collections::HashMap::new();
    {
        let mut item_stmt = conn
            .prepare("SELECT collection_id, gif_id FROM collection_items")
            .map_err(|e| e.to_string())?;
        let item_rows = item_stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        for (cid, gid) in item_rows.flatten() {
            items_by_col.entry(cid).or_default().push(gid);
        }
    }

    let mut col_stmt = conn
        .prepare("SELECT id, name, description, created_at FROM collections")
        .map_err(|e| e.to_string())?;

    let col_rows = col_stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut collections = Vec::new();
    for c in col_rows.flatten() {
        let gif_ids = items_by_col.remove(&c.0).unwrap_or_default();
        collections.push(BackupCollectionRow {
            id: c.0,
            name: c.1,
            description: c.2,
            created_at: c.3,
            gif_ids,
        });
    }

    Ok(BackupManifest {
        version: 2,
        exported_at: Utc::now().to_rfc3339(),
        settings,
        gifs,
        collections,
    })
}

pub fn auto_backup_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("backups").join("mimora-auto-backup.json")
}

pub fn write_auto_backup(db: &Database, app_data_dir: &Path) -> Result<String, String> {
    let manifest = build_manifest(db, false)?;
    let dest = auto_backup_path(app_data_dir);
    if let Some(p) = dest.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    // Preserve previous non-empty snapshot so transient errors or accidental clears never wipe recovery data.
    if manifest.gifs.is_empty() && dest.is_file() {
        if let Ok(existing_raw) = fs::read_to_string(&dest) {
            if let Ok(existing) = serde_json::from_str::<BackupManifest>(&existing_raw) {
                if !existing.gifs.is_empty() {
                    return Ok(existing.exported_at);
                }
            }
        }
    }
    if dest.is_file() {
        let prev = app_data_dir.join("backups").join("mimora-auto-backup.prev.json");
        let _ = fs::copy(&dest, &prev);
    }
    let json = serde_json::to_string(&manifest).map_err(|e| e.to_string())?;
    let tmp = dest.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &dest).map_err(|e| e.to_string())?;
    Ok(manifest.exported_at)
}

pub fn get_backup_info(db: &Database, app_data_dir: &Path) -> Result<BackupInfo, String> {
    let path = auto_backup_path(app_data_dir);
    let last_auto_backup = fs::metadata(&path)
        .ok()
        .and_then(|m| m.modified().ok())
        .map(|t| chrono::DateTime::<Utc>::from(t).to_rfc3339());
    let total_gifs = db.total_count().unwrap_or(0);
    Ok(BackupInfo {
        auto_backup_path: path.to_string_lossy().to_string(),
        last_auto_backup,
        total_gifs,
    })
}

fn is_remote_bookmark(source_type: &str, local_path: &str) -> bool {
    source_type == "provider" && local_path.trim().is_empty()
}

pub fn export_zip_backup(db: &Database, dest_zip: &Path) -> Result<usize, String> {
    let manifest = build_manifest(db, true)?;
    if let Some(p) = dest_zip.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    let file = File::create(dest_zip).map_err(|e| e.to_string())?;
    let mut zip = ZipWriter::new(file);
    let json_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    // Media files are already compressed, so store them directly for blazing fast exports
    let media_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);

    let manifest_json = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    zip.start_file("manifest.json", json_opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(manifest_json.as_bytes())
        .map_err(|e| e.to_string())?;

    let mut bundled = 0usize;
    for g in &manifest.gifs {
        if let Some(rel) = &g.archived_rel_path {
            let bytes = fs::read(&g.local_path)
                .map_err(|e| format!("Failed to add {} to the backup: {e}", g.filename))?;
            zip.start_file(rel, media_opts).map_err(|e| e.to_string())?;
            zip.write_all(&bytes).map_err(|e| e.to_string())?;
            bundled += 1;
        }
    }

    zip.finish().map_err(|e| e.to_string())?;
    Ok(bundled)
}

pub fn extract_zip_manifest(db: &Database, zip_path: &Path) -> Result<BackupManifest, String> {
    let file = File::open(zip_path).map_err(|e| e.to_string())?;
    let mut archive = ZipArchive::new(file).map_err(|e| e.to_string())?;

    let manifest_str = {
        let mut mf = archive
            .by_name("manifest.json")
            .map_err(|_| "Invalid backup archive: missing manifest.json".to_string())?;
        let mut buf = String::new();
        mf.read_to_string(&mut buf).map_err(|e| e.to_string())?;
        buf
    };
    let mut parsed: BackupManifest =
        serde_json::from_str(&manifest_str).map_err(|e| e.to_string())?;

    // Extract missing local files into media_dir/restored/
    let restored_dir = db.media_dir.join("restored");
    fs::create_dir_all(&restored_dir).map_err(|e| e.to_string())?;

    for g in &mut parsed.gifs {
        let Some(rel) = g.archived_rel_path.as_deref() else {
            // Keep remote bookmarks and any metadata-only entries whose source file was absent
            // during export without failing the rest of the backup restore.
            continue;
        };
        let mut entry = archive
            .by_name(rel)
            .map_err(|_| format!("Backup archive is missing media for {}", g.filename))?;
        let clean_name = Path::new(rel)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&g.filename)
            .replace(['/', '\\', ':', '"', '*', '?', '<', '>', '|'], "_")
            .replace("..", "_");
        let safe_id: String = g
            .id
            .chars()
            .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
            .collect();
        if safe_id.is_empty() {
            return Err("Backup contains a media item with an invalid ID".to_string());
        }
        let dest = restored_dir.join(format!("{}_{}", safe_id, clean_name));
        let mut out_f = File::create(&dest).map_err(|e| e.to_string())?;
        let copied = std::io::copy(&mut entry, &mut out_f).map_err(|e| e.to_string())?;
        if copied != g.file_size.max(0) as u64 {
            return Err(format!(
                "Backup media size does not match the manifest for {}",
                g.filename
            ));
        }
        out_f.flush().map_err(|e| e.to_string())?;
        let mut restored_file = File::open(&dest).map_err(|e| e.to_string())?;
        let mut hasher = Sha256::new();
        let mut buffer = [0_u8; 64 * 1024];
        loop {
            let read = restored_file
                .read(&mut buffer)
                .map_err(|e| e.to_string())?;
            if read == 0 {
                break;
            }
            hasher.update(&buffer[..read]);
        }
        let restored_hash = hex::encode(hasher.finalize());
        if restored_hash != g.content_hash {
            return Err(format!(
                "Backup media checksum does not match the manifest for {}",
                g.filename
            ));
        }
        g.local_path = dest.to_string_lossy().to_string();
    }
    Ok(parsed)
}

pub fn restore_backup(db: &Database, backup_path: &Path) -> Result<RestoreSummary, String> {
    let ext = backup_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default();

    let manifest: BackupManifest = if ext == "zip" {
        extract_zip_manifest(db, backup_path)?
    } else {
        let raw = fs::read_to_string(backup_path).map_err(|e| e.to_string())?;
        serde_json::from_str(&raw).map_err(|e| e.to_string())?
    };

    restore_manifest_into_db(db, &manifest)
}

pub fn restore_manifest_into_db(db: &Database, manifest: &BackupManifest) -> Result<RestoreSummary, String> {
    let conn = db.writer.lock().map_err(|e| e.to_string())?;
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;

    let mut gifs_restored = 0usize;
    for g in &manifest.gifs {
        let restore_state = if is_remote_bookmark(&g.source_type, &g.local_path) {
            3
        } else if g.local_path.trim().is_empty() || !Path::new(&g.local_path).is_file() {
            2
        } else {
            0
        };
        let preview = g
            .preview_url
            .as_deref()
            .filter(|u| u.starts_with("http"));
        tx
            .execute(
                "INSERT OR REPLACE INTO gifs (
                    id, title, filename, local_path, mime_type, file_size, content_hash, phash,
                    universe, primary_vibe, use_count, last_used_at, created_at, source_type,
                    source_provider, source_url, source_id, share_url, preview_path, media_state
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)",
                params![
                    g.id,
                    g.title,
                    g.filename,
                    g.local_path,
                    g.mime_type,
                    g.file_size,
                    g.content_hash,
                    g.phash,
                    g.universe,
                    g.primary_vibe,
                    g.use_count,
                    g.last_used_at,
                    g.created_at,
                    g.source_type,
                    g.source_provider,
                    g.source_url,
                    g.source_id,
                    g.share_url,
                    preview,
                    restore_state,
                ],
            )
            .map_err(|e| e.to_string())?;
        gifs_restored += 1;
        if g.is_favorite {
            tx.execute(
                "INSERT OR IGNORE INTO favorites (gif_id, created_at) VALUES (?1, ?2)",
                params![g.id, Utc::now().to_rfc3339()],
            )
            .map_err(|e| e.to_string())?;
        }
        for t in &g.tags {
            let clean = t.trim().to_lowercase();
            if !clean.is_empty() {
                tx.execute("INSERT OR IGNORE INTO tags (name) VALUES (?1)", params![clean])
                    .map_err(|e| e.to_string())?;
                tx.execute(
                    "INSERT OR IGNORE INTO gif_tags (gif_id, tag_id) SELECT ?1, id FROM tags WHERE name = ?2",
                    params![g.id, clean],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }

    let mut collections_restored = 0usize;
    for c in &manifest.collections {
        let inserted = tx
            .execute(
                "INSERT OR IGNORE INTO collections (id, name, description, created_at) VALUES (?1, ?2, ?3, ?4)",
                params![c.id, c.name, c.description, c.created_at],
            )
            .map_err(|e| e.to_string())?;
        if inserted > 0 {
            collections_restored += 1;
        }
        for gid in &c.gif_ids {
            tx.execute(
                "INSERT OR IGNORE INTO collection_items (collection_id, gif_id, added_at) VALUES (?1, ?2, ?3)",
                params![c.id, gid, Utc::now().to_rfc3339()],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    let settings = &manifest.settings;
    let pairs = [
        ("shortcut", settings.shortcut.clone()),
        ("auto_paste", settings.auto_paste.to_string()),
        ("close_to_tray", settings.close_to_tray.to_string()),
        ("paste_mode", settings.paste_mode.clone()),
        ("always_animate_grid", settings.always_animate_grid.to_string()),
        ("auto_update_check", settings.auto_update_check.to_string()),
        ("launch_at_startup", settings.launch_at_startup.to_string()),
    ];
    for (key, value) in pairs {
        tx.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|e| e.to_string())?;
    }

    rebuild_fts_all(&tx)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(RestoreSummary {
        gifs_restored,
        collections_restored,
    })
}

pub fn factory_reset(db: &Database) -> Result<(), String> {
    if let Some(app_data_dir) = db.media_dir.parent() {
        let backups = app_data_dir.join("backups");
        let _ = fs::remove_file(backups.join("mimora-auto-backup.json"));
        let _ = fs::remove_file(backups.join("mimora-auto-backup.prev.json"));
    }
    {
        let conn = db.writer.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            DELETE FROM gifs_fts;
            DELETE FROM collection_items;
            DELETE FROM collections;
            DELETE FROM gif_tags;
            DELETE FROM tags;
            DELETE FROM favorites;
            DELETE FROM gifs;
            DELETE FROM settings;
            INSERT INTO settings (key, value) VALUES ('logic_version', '5');
            ",
        )
        .map_err(|e| e.to_string())?;
    }

    for sub in ["posters", "previews", "gifs", "mp4s", "library", "restored", "_tmp"] {
        let dir = db.media_dir.join(sub);
        if dir.exists() {
            let _ = fs::remove_dir_all(&dir);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn backup_reset_restore_roundtrip() {
        let tmp = env::temp_dir().join(format!("mimora_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp).unwrap();
        let db = Database::init(&tmp).unwrap();
        {
            let conn = db.writer.lock().unwrap();
            conn.execute(
                "INSERT INTO settings (key, value) VALUES ('klipy_api_key', 'legacy-secret')",
                [],
            )
            .unwrap();
        }
        drop(db);
        let db = Database::init(&tmp).unwrap();
        {
            let conn = db.reader.lock().unwrap();
            let key_count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM settings WHERE key = 'klipy_api_key'",
                    [],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(key_count, 0);
        }

        let settings = AppSettings {
            shortcut: "CommandOrControl+Alt+M".into(),
            auto_paste: false,
            close_to_tray: false,
            paste_mode: "mp4".into(),
            always_animate_grid: false,
            auto_update_check: false,
            launch_at_startup: true,
        };
        db.save_settings(&settings).unwrap();

        let sample_gif = tmp.join("happy-cat-dance.gif");
        fs::write(&sample_gif, b"GIF89a_dummy_bytes").unwrap();
        let (gif_id, inserted) = db
            .import_single_file(&sample_gif, true, None, None, None, &[])
            .unwrap();
        assert!(inserted);
        db.set_favorite(&gif_id, true).unwrap();

        let other_gif = tmp.join("unstarred-cat.gif");
        fs::write(&other_gif, b"GIF89a_other_bytes").unwrap();
        let (other_gif_id, other_inserted) = db
            .import_single_file(&other_gif, false, None, None, None, &[])
            .unwrap();
        assert!(other_inserted);

        let col = db.create_collection("Fav Cats", "").unwrap();
        db.add_to_collection(&col.id, &gif_id).unwrap();

        let zip_path = tmp.join("backup.zip");
        let bundled = export_zip_backup(&db, &zip_path).unwrap();
        assert_eq!(bundled, 2);
        fs::write(&other_gif, b"modified_live_file").unwrap();

        factory_reset(&db).unwrap();
        assert_eq!(db.total_count().unwrap(), 0);

        let summary = restore_backup(&db, &zip_path).unwrap();
        assert_eq!(summary.gifs_restored, 2);
        assert_eq!(summary.collections_restored, 1);
        let restored_settings = db.get_settings().unwrap();
        assert_eq!(restored_settings.shortcut, "CommandOrControl+Alt+M");
        assert!(!restored_settings.auto_paste);
        assert!(!restored_settings.close_to_tray);
        assert_eq!(restored_settings.paste_mode, "mp4");
        assert!(!restored_settings.always_animate_grid);
        assert!(!restored_settings.auto_update_check);
        assert!(restored_settings.launch_at_startup);
        assert_eq!(db.total_count().unwrap(), 2);
        let restored_favorite = db.get_gif(&gif_id).unwrap();
        assert!(restored_favorite.is_favorite);
        assert_eq!(fs::read(&restored_favorite.local_path).unwrap(), b"GIF89a_dummy_bytes");
        let restored_other = db.get_gif(&other_gif_id).unwrap();
        assert!(!restored_other.is_favorite);
        assert_eq!(fs::read(&restored_other.local_path).unwrap(), b"GIF89a_other_bytes");

        // Old backups may contain the retired custom key; ignore it and use defaults for new settings.
        let legacy_json = tmp.join("legacy.json");
        fs::write(
            &legacy_json,
            r#"{
              "version": 1,
              "exportedAt": "2026-01-01T00:00:00Z",
              "settings": {
                "shortcut": "CommandOrControl+Shift+G",
                "autoPaste": true,
                "closeToTray": true,
                "pasteMode": "smart",
                "klipyApiKey": "legacy-key"
              },
              "gifs": [],
              "collections": []
            }"#,
        )
        .unwrap();
        restore_backup(&db, &legacy_json).unwrap();
        let legacy_settings = db.get_settings().unwrap();
        assert_eq!(legacy_settings.shortcut, "CommandOrControl+Shift+G");
        assert!(legacy_settings.auto_paste);
        assert!(legacy_settings.always_animate_grid);
        assert!(legacy_settings.auto_update_check);
        assert!(!legacy_settings.launch_at_startup);

        // Resilient ZIP backup succeeds even when some local files are missing on disk
        let missing_src = tmp.join("vanished.gif");
        fs::write(&missing_src, b"GIF89a_will_vanish").unwrap();
        let (vanished_id, _) = db.import_single_file(&missing_src, false, None, Some("https://cdn.discordapp.com/attachments/1/2/vanished.gif?ex=old"), None, &[]).unwrap();
        let present_src = tmp.join("kept.gif");
        fs::write(&present_src, b"GIF89a_kept").unwrap();
        let (kept_id, _) = db.import_single_file(&present_src, true, None, None, None, &[]).unwrap();
        fs::remove_file(&missing_src).unwrap();

        let partial_zip = tmp.join("resilient-backup.zip");
        let bundled = export_zip_backup(&db, &partial_zip).unwrap();
        assert_eq!(bundled, 3);

        // Non-empty auto-backup is preserved even if empty write_auto_backup is called
        write_auto_backup(&db, &tmp).unwrap();
        assert!(auto_backup_path(&tmp).is_file());

        factory_reset(&db).unwrap();
        let restored = restore_backup(&db, &partial_zip).unwrap();
        assert_eq!(restored.gifs_restored, 4);
        assert!(Path::new(&db.get_gif(&kept_id).unwrap().local_path).is_file());
        assert_eq!(db.get_gif(&vanished_id).unwrap().filename, "vanished.gif");

        let _ = fs::remove_dir_all(&tmp);
    }
}
