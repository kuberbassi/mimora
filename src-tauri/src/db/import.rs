use super::{attach_tag, sync_fts_row, Database, ImportSummary, SIDECAR};
use crate::logic_engine::{classify_custom_media, format_vault_filename};
use crate::media::{compute_dhash, hamming_hex, TenorRef};
use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;
use walkdir::WalkDir;

pub(super) fn mime_for(ext: &str) -> &'static str {
    match ext {
        "webm" => "video/webm",
        "mp4" => "video/mp4",
        "webp" => "image/webp",
        "jpg" | "jpeg" => "image/jpeg",
        "apng" | "png" => "image/png",
        _ => "image/gif",
    }
}

pub(super) fn read_sidecar(dir: &Path) -> HashMap<String, String> {
    fs::read_to_string(dir.join(SIDECAR))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

impl Database {
    pub fn import_folder(&self, folder: &Path, copy_to_library: bool) -> Result<ImportSummary, String> {
        self.import_folder_with_progress(folder, copy_to_library, |_, _| {})
    }

    pub fn import_folder_with_progress<F>(
        &self,
        folder: &Path,
        copy_to_library: bool,
        mut on_progress: F,
    ) -> Result<ImportSummary, String>
    where
        F: FnMut(usize, &str),
    {
        let mut summary = ImportSummary {
            imported: 0,
            duplicates: 0,
            failed: 0,
        };
        let mut sidecars: HashMap<PathBuf, HashMap<String, String>> = HashMap::new();
        let mut scanned = 0usize;

        for entry in WalkDir::new(folder).into_iter().filter_map(|e| e.ok()) {
            if !entry.file_type().is_file() {
                continue;
            }
            let path = entry.path();
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_lowercase())
                .unwrap_or_default();
            if !matches!(ext.as_str(), "gif" | "mp4" | "webm" | "webp" | "apng") {
                continue;
            }
            scanned += 1;
            let dir = path.parent().unwrap_or(folder).to_path_buf();
            let map = sidecars.entry(dir.clone()).or_insert_with(|| read_sidecar(&dir));
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or_default();
            let src = map.get(name).cloned();
            let provider = src.as_deref().and_then(TenorRef::parse).map(|_| "tenor");

            match self.import_single_file(path, copy_to_library, provider, src.as_deref(), None, &[]) {
                Ok((_, true)) => summary.imported += 1,
                Ok((_, false)) => summary.duplicates += 1,
                Err(_) => summary.failed += 1,
            }
            if scanned.is_multiple_of(10) {
                on_progress(scanned, name);
            }
        }
        on_progress(scanned, "");
        Ok(summary)
    }

    /// Returns `(gif_id, was_newly_inserted)`.
    pub fn import_single_file(
        &self,
        src_path: &Path,
        copy_to_library: bool,
        source_provider: Option<&str>,
        source_url: Option<&str>,
        share_url: Option<&str>,
        extra_tags: &[String],
    ) -> Result<(String, bool), String> {
        self.import_single_file_with_title(
            src_path,
            copy_to_library,
            source_provider,
            source_url,
            share_url,
            None,
            extra_tags,
        )
    }

    /// Imports a media item with an optional explicit title preserved from external metadata.
    #[allow(clippy::too_many_arguments)]
    /// Normalizes volatile Discord CDN query signatures while leaving permanent URLs exact.
    fn canonical_source_url(url: &str) -> String {
        if url.contains("cdn.discordapp.com/attachments/") || url.contains("media.discordapp.net/attachments/") {
            return url.split('?').next().unwrap_or(url).to_string();
        }
        url.to_string()
    }

    fn resolve_library_dest(&self, gif_id: &str, filename: &str, src_path: &Path, bytes: &[u8], copy_to_library: bool) -> Result<PathBuf, String> {
        if !copy_to_library {
            return Ok(src_path.to_path_buf());
        }
        let formatted = format_vault_filename(filename);
        let dest = self
            .media_dir
            .join("library")
            .join(format!("{}_{}", &gif_id[..8.min(gif_id.len())], formatted));
        if let Some(p) = dest.parent() {
            fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        fs::write(&dest, bytes).map_err(|e| e.to_string())?;
        Ok(dest)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn import_single_file_with_title(
        &self,
        src_path: &Path,
        copy_to_library: bool,
        source_provider: Option<&str>,
        source_url: Option<&str>,
        share_url: Option<&str>,
        explicit_title: Option<&str>,
        extra_tags: &[String],
    ) -> Result<(String, bool), String> {
        self.import_custom_file(
            src_path,
            copy_to_library,
            source_provider,
            source_url,
            share_url,
            explicit_title,
            None,
            None,
            extra_tags,
        )
    }

    /// Imports a local or custom-created media file, formatting filename, category, mood, and tags.
    #[allow(clippy::too_many_arguments)]
    pub fn import_custom_file(
        &self,
        src_path: &Path,
        copy_to_library: bool,
        source_provider: Option<&str>,
        source_url: Option<&str>,
        share_url: Option<&str>,
        explicit_title: Option<&str>,
        explicit_universe: Option<&str>,
        explicit_vibe: Option<&str>,
        extra_tags: &[String],
    ) -> Result<(String, bool), String> {
        let bytes = fs::read(src_path).map_err(|e| e.to_string())?;
        let content_hash = hex::encode(Sha256::digest(&bytes));
        let filename = src_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("reaction.gif")
            .to_string();

        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        let existing_hash: Option<(String, String, String)> = conn
            .query_row(
                "SELECT id, local_path, source_type FROM gifs WHERE content_hash = ?1",
                params![content_hash],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some((eid, existing_lp, existing_st)) = existing_hash {
            if existing_st != "provider"
                && (existing_lp.trim().is_empty() || !Path::new(&existing_lp).is_file())
            {
                let repaired_path = self.resolve_library_dest(&eid, &filename, src_path, &bytes, copy_to_library)?;
                conn.execute(
                    "UPDATE gifs SET local_path = ?1, file_size = ?2, media_state = 0 WHERE id = ?3",
                    params![repaired_path.to_string_lossy().to_string(), bytes.len() as i64, eid],
                )
                .map_err(|e| e.to_string())?;
            }
            return Ok((eid, false));
        }

        if let Some(url) = source_url.filter(|u| !u.is_empty()) {
            let canon = Self::canonical_source_url(url);
            let url_like = format!("{canon}?%");
            let url_match: Option<(String, String, String)> = conn
                .query_row(
                    "SELECT id, local_path, source_type FROM gifs
                     WHERE source_url = ?1 OR share_url = ?1 OR source_url = ?2 OR source_url LIKE ?3
                     LIMIT 1",
                    params![url, canon, url_like],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if let Some((eid, existing_lp, existing_st)) = url_match {
                if existing_st != "provider"
                    && (existing_lp.trim().is_empty() || !Path::new(&existing_lp).is_file())
                {
                    let repaired_path = self.resolve_library_dest(&eid, &filename, src_path, &bytes, copy_to_library)?;
                    conn.execute(
                        "UPDATE gifs SET local_path = ?1, file_size = ?2, content_hash = ?3, source_url = ?4, media_state = 0 WHERE id = ?5",
                        params![repaired_path.to_string_lossy().to_string(), bytes.len() as i64, content_hash, url, eid],
                    )
                    .map_err(|e| e.to_string())?;
                }
                return Ok((eid, false));
            }
        }

        let phash = compute_dhash(src_path);
        // Skip fuzzy dHash dedup for explicit provider/URL saves so distinct remote GIFs never
        // collide on dark or similar frames and silently adopt an unrelated local GIF's title.
        if source_provider.is_none() {
            if let Some(ref ph) = phash {
                let mut ph_stmt = conn
                    .prepare_cached("SELECT id, phash FROM gifs WHERE phash IS NOT NULL")
                    .map_err(|e| e.to_string())?;
                let mut rows = ph_stmt.query([]).map_err(|e| e.to_string())?;
                while let Ok(Some(r)) = rows.next() {
                    let eid: String = r.get(0).unwrap_or_default();
                    let other_ph: String = r.get(1).unwrap_or_default();
                    if hamming_hex(ph, &other_ph) <= 4 {
                        return Ok((eid, false));
                    }
                }
            }
        }

        let ext = src_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
            .unwrap_or_else(|| "gif".into());

        let id = Uuid::new_v4().to_string();
        let vault_filename = if copy_to_library {
            format_vault_filename(&filename)
        } else {
            filename.clone()
        };
        let final_path = if copy_to_library {
            let dest = self.media_dir.join("library").join(format!("{}_{}", &id[..8], vault_filename));
            if let Some(p) = dest.parent() {
                fs::create_dir_all(p).map_err(|e| e.to_string())?;
            }
            fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
            dest
        } else {
            src_path.to_path_buf()
        };

        let tenor = source_url.and_then(TenorRef::parse);
        let share = share_url
            .map(|s| s.to_string())
            .or_else(|| tenor.as_ref().map(|t| t.share_gif()));

        let classified = classify_custom_media(
            &filename,
            explicit_title,
            explicit_universe,
            explicit_vibe,
            extra_tags,
        );
        let now = Utc::now().to_rfc3339();

        conn.execute(
            "INSERT INTO gifs (
                id, title, filename, local_path, mime_type, file_size, content_hash, phash, universe,
                primary_vibe, created_at, source_type, source_provider, source_url, source_id,
                share_url, media_state
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, 0)",
            params![
                id,
                classified.clean_title,
                filename,
                final_path.to_string_lossy().to_string(),
                mime_for(&ext),
                bytes.len() as i64,
                content_hash,
                phash,
                classified.universe,
                classified.primary_vibe,
                now,
                if source_provider == Some("klipy") { "provider" } else { "local" },
                source_provider,
                source_url,
                tenor.as_ref().map(|t| t.id.clone()),
                share,
            ],
        )
        .map_err(|e| e.to_string())?;

        for tag in classified.auto_tags {
            attach_tag(&conn, &id, &tag)?;
        }
        sync_fts_row(&conn, &id)?;
        Ok((id, true))
    }

    /// Saves a KLIPY Discover item strictly as a metadata bookmark referencing its original
    /// KLIPY URLs without downloading or duplicating permanent media files on disk.
    pub fn save_klipy_bookmark(
        &self,
        ext_id: &str,
        title: &str,
        preview_url: &str,
        download_url: &str,
        extra_tags: &[String],
    ) -> Result<String, String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();

        let existing_id: Option<String> = conn
            .query_row(
                "SELECT id FROM gifs
                 WHERE source_url = ?1 OR share_url = ?1 OR (source_provider = 'klipy' AND source_id = ?2)
                 LIMIT 1",
                params![download_url, ext_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(eid) = existing_id {
            conn.execute(
                "INSERT OR IGNORE INTO favorites (gif_id, created_at) VALUES (?1, ?2)",
                params![eid, now],
            )
            .map_err(|e| e.to_string())?;
            return Ok(eid);
        }

        let slug: String = title
            .to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .chars()
            .take(48)
            .collect();
        let clean_slug = if slug.is_empty() { "klipy-gif" } else { &slug };
        let ext = if download_url.contains(".mp4") {
            "mp4"
        } else if download_url.contains(".webm") {
            "webm"
        } else if download_url.contains(".webp") {
            "webp"
        } else {
            "gif"
        };
        let filename = format!("{clean_slug}.{ext}");
        let id = Uuid::new_v4().to_string();
        let bookmark_hash = format!("klipy:{ext_id}");
        let classified = classify_custom_media(&filename, Some(title), None, None, extra_tags);

        conn.execute(
            "INSERT INTO gifs (
                id, title, filename, local_path, mime_type, file_size, content_hash, phash, universe,
                primary_vibe, created_at, source_type, source_provider, source_url, source_id,
                share_url, preview_path, media_state
            ) VALUES (?1, ?2, ?3, '', ?4, 0, ?5, NULL, ?6, ?7, ?8, 'provider', 'klipy', ?9, ?10, ?11, ?12, 3)",
            params![
                id,
                classified.clean_title,
                filename,
                mime_for(ext),
                bookmark_hash,
                classified.universe,
                classified.primary_vibe,
                now,
                download_url,
                ext_id,
                download_url,
                preview_url,
            ],
        )
        .map_err(|e| e.to_string())?;

        conn.execute(
            "INSERT OR IGNORE INTO favorites (gif_id, created_at) VALUES (?1, ?2)",
            params![id, now],
        )
        .map_err(|e| e.to_string())?;

        for tag in classified.auto_tags {
            attach_tag(&conn, &id, &tag)?;
        }
        sync_fts_row(&conn, &id)?;
        Ok(id)
    }
}
