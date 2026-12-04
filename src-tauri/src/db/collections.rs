use super::{Collection, Database};
use chrono::Utc;
use rusqlite::params;
use uuid::Uuid;

impl Database {
    pub fn list_collections(&self) -> Result<Vec<Collection>, String> {
        let conn = self.reader.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT c.id, c.name, c.description, c.created_at, COUNT(ci.gif_id)
                 FROM collections c LEFT JOIN collection_items ci ON ci.collection_id = c.id
                 GROUP BY c.id ORDER BY c.created_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Collection {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    description: r.get(2)?,
                    created_at: r.get(3)?,
                    item_count: r.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;
        Ok(rows.filter_map(|r| r.ok()).collect())
    }

    pub fn create_collection(&self, name: &str, description: &str) -> Result<Collection, String> {
        let clean_name: String = name.trim().chars().take(80).collect();
        if clean_name.is_empty() {
            return Err("Collection name cannot be empty".into());
        }
        let clean_desc: String = description.trim().chars().take(240).collect();
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        let id = Uuid::new_v4().to_string();
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO collections (id, name, description, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![id, clean_name, clean_desc, now],
        )
        .map_err(|e| e.to_string())?;
        Ok(Collection {
            id,
            name: clean_name,
            description: clean_desc,
            item_count: 0,
            created_at: now,
        })
    }

    pub fn add_to_collection(&self, collection_id: &str, gif_id: &str) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT OR IGNORE INTO collection_items (collection_id, gif_id, added_at) VALUES (?1, ?2, ?3)",
            params![collection_id, gif_id, Utc::now().to_rfc3339()],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn remove_from_collection(&self, collection_id: &str, gif_id: &str) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM collection_items WHERE collection_id = ?1 AND gif_id = ?2",
            params![collection_id, gif_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn rename_collection(&self, collection_id: &str, name: &str) -> Result<(), String> {
        let clean_name: String = name.trim().chars().take(80).collect();
        if clean_name.is_empty() {
            return Err("Collection name cannot be empty".into());
        }
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        let changed = conn
            .execute(
                "UPDATE collections SET name = ?1 WHERE id = ?2",
                params![clean_name, collection_id],
            )
            .map_err(|e| e.to_string())?;
        if changed == 0 {
            return Err("Collection not found".into());
        }
        Ok(())
    }

    pub fn delete_collection(&self, collection_id: &str) -> Result<(), String> {
        let conn = self.writer.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM collections WHERE id = ?1", params![collection_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}
