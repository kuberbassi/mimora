use super::{
    attach_tag, row_to_item, sync_fts_row, CategoryCounts, Database, GifItem, GifQuery, MediaJob,
    SearchResponse, VibeCount, SELECT_COLUMNS,
};
use crate::logic_engine::{suggest_correction, PreparedQuery, ScoreTarget};
use chrono::Utc;
use rusqlite::{params, params_from_iter, OptionalExtension};
use std::collections::HashMap;
use std::path::PathBuf;

/// Builds an FTS5 prefix MATCH expression from alphanumeric query tokens.
fn build_fts_match(raw: &str) -> Option<String> {
    let tokens: Vec<String> = raw
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| t.chars().count() >= 2)
        .map(|t| format!("\"{}\"*", t.replace('"', "")))
        .collect();
    if tokens.is_empty() {
        None
    } else {
        Some(tokens.join(" AND "))
    }
}

impl Database {
    fn query_gifs_inner(&self, q: &GifQuery<'_>, fts_expr: Option<&str>) -> Result<Vec<GifItem>, String> {
        let conn = self.reader.lock().map_err(|e| e.to_string())?;

        let mut sql = format!(
            "SELECT {SELECT_COLUMNS} FROM gifs g LEFT JOIN favorites f ON f.gif_id = g.id"
        );
        let mut conds: Vec<&str> = Vec::new();
        let mut args: Vec<String> = Vec::new();

        if let Some(expr) = fts_expr {
            sql.push_str(" INNER JOIN gifs_fts fts ON fts.gif_id = g.id");
            conds.push("gifs_fts MATCH ?");
            args.push(expr.to_string());
        }
        if let Some(cid) = q.collection_id.filter(|c| !c.is_empty()) {
            sql.push_str(" INNER JOIN collection_items ci ON ci.gif_id = g.id");
            conds.push("ci.collection_id = ?");
            args.push(cid.to_string());
        }
        if let Some(st) = q.source_type.filter(|s| !s.is_empty() && *s != "all") {
            conds.push("g.source_type = ?");
            args.push(st.to_string());
        } else if !q.recent_only && !q.favorites_only && q.collection_id.is_none_or(|c| c.is_empty()) {
            // Keep "All" limited to imported/saved library items and liked Discover bookmarks;
            // unliked Discover KLIPY bookmarks (`content_hash LIKE 'klipy:%'`) belong in Recents, not All.
            conds.push("(g.content_hash NOT LIKE 'klipy:%' OR g.local_path != '' OR f.gif_id IS NOT NULL)");
        }
        if q.favorites_only {
            conds.push("f.gif_id IS NOT NULL");
        }
        if q.recent_only {
            conds.push("g.last_activity_at IS NOT NULL");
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
            " ORDER BY g.last_activity_at DESC, g.rowid DESC"
        } else if q.favorites_only {
            " ORDER BY f.created_at DESC, g.created_at DESC, g.rowid DESC"
        } else if q.collection_id.is_some_and(|c| !c.is_empty()) {
            " ORDER BY ci.added_at DESC, g.created_at DESC, g.rowid DESC"
        } else {
            " ORDER BY g.created_at DESC, g.rowid DESC"
        });
        if fts_expr.is_none() {
            if let Some(lim) = q.limit {
                sql.push_str(&format!(" LIMIT {}", lim));
                if let Some(off) = q.offset {
                    sql.push_str(&format!(" OFFSET {}", off));
                }
            }
        }

        let mut stmt = conn.prepare_cached(&sql).map_err(|e| e.to_string())?;
        let items: Vec<GifItem> = stmt
            .query_map(params_from_iter(args.iter()), row_to_item)
            .map_err(|e| e.to_string())?
            .filter_map(|r| r.ok())
            .collect();
        Ok(items)
    }

    pub fn list_gifs(&self, q: &GifQuery<'_>) -> Result<Vec<GifItem>, String> {
        let Some(pq) = q.query.and_then(PreparedQuery::new) else {
            return self.query_gifs_inner(q, None);
        };

        let raw_q = q.query.unwrap_or("");
        let fts_hits = match build_fts_match(raw_q) {
            Some(expr) => self.query_gifs_inner(q, Some(&expr)).unwrap_or_default(),
            None => Vec::new(),
        };

        // Use fast indexed FTS5 candidates when matched; fall back to fuzzy scan for typos/synonyms.
        let candidates = if !fts_hits.is_empty() {
            fts_hits
        } else {
            self.query_gifs_inner(
                &GifQuery {
                    query: q.query,
                    universe: q.universe,
                    vibe: q.vibe,
                    source_type: q.source_type,
                    favorites_only: q.favorites_only,
                    recent_only: q.recent_only,
                    collection_id: q.collection_id,
                    limit: None,
                    offset: None,
                },
                None,
            )?
        };

        let mut scored: Vec<(f32, GifItem)> = candidates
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
        let mut results: Vec<GifItem> = scored.into_iter().map(|(_, it)| it).collect();
        if let Some(off) = q.offset {
            if off < results.len() {
                results = results.split_off(off);
            } else {
                results.clear();
            }
        }
        if let Some(lim) = q.limit {
            results.truncate(lim);
        }
        Ok(results)
    }

    pub fn search_gifs(&self, q: &GifQuery<'_>) -> Result<SearchResponse, String> {
        let items = self.list_gifs(q)?;

        let suggestion = if let Some(raw_q) = q.query.map(|s| s.trim()).filter(|s| s.len() >= 3) {
            if items.len() <= 2 {
                let vocab: Vec<String> = {
                    let conn = self.reader.lock().map_err(|e| e.to_string())?;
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
        let conn = self.reader.lock().map_err(|e| e.to_string())?;
        let sql = format!(
            "SELECT {SELECT_COLUMNS} FROM gifs g LEFT JOIN favorites f ON f.gif_id = g.id WHERE g.id = ?1"
        );
        conn.query_row(&sql, params![gif_id], row_to_item)
            .map_err(|e| e.to_string())
    }

    pub fn unique_media_dirs(&self) -> Vec<PathBuf> {
        let Ok(conn) = self.reader.lock() else {
            return Vec::new();
        };
        let Ok(mut stmt) = conn.prepare("SELECT DISTINCT local_path FROM gifs") else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        let mut dirs = std::collections::HashSet::new();
        for p in rows.flatten() {
            if p.trim().is_empty() {
                continue;
            }
            if let Some(parent) = std::path::Path::new(&p).parent() {
                if parent.is_dir() {
                    dirs.insert(parent.to_path_buf());
                }
            }
        }
        dirs.into_iter().collect()
    }

    pub fn pending_media(&self, limit: usize, has_ffmpeg: bool) -> Result<Vec<MediaJob>, String> {
        let conn = self.reader.lock().map_err(|e| e.to_string())?;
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
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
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
        let conn = self.reader.lock().map_err(|e| e.to_string())?;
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
        let conn = self.reader.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id FROM gifs WHERE source_url = ?1 OR share_url = ?1 LIMIT 1",
            params![url],
            |r| r.get::<_, String>(0),
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn set_gif_path(&self, gif_id: &str, path: &str) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute("UPDATE gifs SET gif_path = ?1 WHERE id = ?2", params![path, gif_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_mp4_path(&self, gif_id: &str, path: &str) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute("UPDATE gifs SET mp4_path = ?1 WHERE id = ?2", params![path, gif_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn set_favorite(&self, gif_id: &str, fav: bool) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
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
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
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
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE gifs SET use_count = use_count + 1, last_used_at = ?1, last_activity_at = ?1 WHERE id = ?2",
            params![Utc::now().to_rfc3339(), gif_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn clear_recent_history(&self) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE gifs SET last_activity_at = NULL, last_used_at = NULL, use_count = 0
             WHERE last_activity_at IS NOT NULL OR last_used_at IS NOT NULL OR use_count > 0",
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
        let clean_title: String = title.trim().chars().take(160).collect();
        if clean_title.is_empty() {
            return Err("Reaction title cannot be empty".into());
        }
        if !matches!(universe, "anime_cartoon" | "live_meme") {
            return Err(format!("Unsupported category universe: {universe}"));
        }
        if !matches!(
            primary_vibe,
            "laugh"
                | "fun"
                | "hype"
                | "love"
                | "rage"
                | "shock"
                | "sarcasm"
                | "serious"
                | "tired"
                | "relax"
                | "dead"
                | "sad"
                | "reply"
                | "me_irl"
                | "general"
        ) {
            return Err(format!("Unsupported vibe: {primary_vibe}"));
        }

        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        let updated = tx
            .execute(
                "UPDATE gifs SET title = ?1, universe = ?2, primary_vibe = ?3 WHERE id = ?4",
                params![clean_title, universe, primary_vibe, gif_id],
            )
            .map_err(|e| e.to_string())?;
        if updated == 0 {
            return Err("Reaction not found".into());
        }
        tx.execute("DELETE FROM gif_tags WHERE gif_id = ?1", params![gif_id])
            .map_err(|e| e.to_string())?;
        for tag in tags.iter().take(40) {
            attach_tag(&tx, gif_id, tag)?;
        }
        sync_fts_row(&tx, gif_id)?;
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn checkpoint_wal(&self) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| e.to_string())
    }

    pub fn delete_gif(&self, gif_id: &str) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM gifs WHERE id = ?1", params![gif_id])
            .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM gifs_fts WHERE gif_id = ?1", params![gif_id])
            .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())
    }

    pub fn get_category_counts(
        &self,
        universe: Option<&str>,
        source_type: Option<&str>,
    ) -> Result<CategoryCounts, String> {
        let conn = self.reader.lock().map_err(|e| e.to_string())?;
        let st = source_type.filter(|s| !s.is_empty() && *s != "all").unwrap_or("");
        let (total, anime_cartoon, live_meme): (i64, i64, i64) = conn
            .query_row(
                "SELECT COUNT(1),
                        COALESCE(SUM(g.universe = 'anime_cartoon'), 0),
                        COALESCE(SUM(g.universe = 'live_meme'), 0)
                 FROM gifs g
                 LEFT JOIN favorites f ON f.gif_id = g.id
                 WHERE (?1 = '' OR g.source_type = ?1)
                   AND (?1 != '' OR g.content_hash NOT LIKE 'klipy:%' OR g.local_path != '' OR f.gif_id IS NOT NULL)",
                params![st],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .map_err(|e| e.to_string())?;

        let u = universe.filter(|u| !u.is_empty() && *u != "all").unwrap_or("");
        let mut stmt = conn
            .prepare_cached(
                "SELECT g.primary_vibe, COUNT(1) FROM gifs g
                 LEFT JOIN favorites f ON f.gif_id = g.id
                 WHERE (?1 = '' OR g.universe = ?1)
                   AND (?2 = '' OR g.source_type = ?2)
                   AND (?2 != '' OR g.content_hash NOT LIKE 'klipy:%' OR g.local_path != '' OR f.gif_id IS NOT NULL)
                 GROUP BY g.primary_vibe",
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
        let conn = self.reader.lock().map_err(|e| e.to_string())?;
        conn.query_row("SELECT COUNT(1) FROM gifs", [], |r| r.get(0))
            .map_err(|e| e.to_string())
    }
}
