use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalGifResult {
    pub id: String,
    pub provider: String,
    pub title: String,
    pub preview_url: String,
    pub download_url: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalSearchResponse {
    pub results: Vec<ExternalGifResult>,
    pub has_more: bool,
}

const EMBEDDED_KLIPY_API_KEY: Option<&str> = option_env!("MIMORA_KLIPY_API_KEY");

/// Resolves the active KLIPY key: user override in Settings first, then runtime env,
/// then compile-time `MIMORA_KLIPY_API_KEY` embedded in public release builds.
pub fn resolve_klipy_api_key(user_override: &str) -> Option<String> {
    let custom = user_override.trim();
    if !custom.is_empty() {
        return Some(custom.to_string());
    }
    if let Ok(env_key) = std::env::var("MIMORA_KLIPY_API_KEY") {
        let trimmed = env_key.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    EMBEDDED_KLIPY_API_KEY
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

pub async fn search_klipy(
    client: &reqwest::Client,
    api_key: &str,
    query: &str,
    page: usize,
    per_page: usize,
    customer_id: Option<&str>,
) -> Result<ExternalSearchResponse, String> {
    let resolved_key = resolve_klipy_api_key(api_key)
        .ok_or_else(|| "Add your free KLIPY API key in Settings (klipy.com)".to_string())?;
    let base = format!("https://api.klipy.com/api/v1/{resolved_key}");
    let trimmed_q = query.trim();
    let url = if trimmed_q.is_empty() {
        format!("{base}/gifs/trending")
    } else {
        format!("{base}/gifs/search")
    };

    let page_str = page.max(1).to_string();
    let per_page_str = per_page.clamp(8, 50).to_string();
    let mut params: Vec<(&str, &str)> = vec![
        ("page", &page_str),
        ("per_page", &per_page_str),
    ];
    if !trimmed_q.is_empty() {
        params.push(("q", trimmed_q));
    }
    if let Some(cid) = customer_id.map(str::trim).filter(|s| !s.is_empty()) {
        params.push(("customer_id", cid));
    }

    let res = client
        .get(&url)
        .query(&params)
        .send()
        .await
        .map_err(|e| format!("KLIPY request failed: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("KLIPY API returned HTTP {}", res.status()));
    }

    let json: Value = res.json().await.map_err(|e| e.to_string())?;
    let data = json["data"]["data"]
        .as_array()
        .or_else(|| json["data"].as_array())
        .cloned()
        .unwrap_or_default();

    let mut seen = HashSet::new();
    let results: Vec<ExternalGifResult> = data
        .into_iter()
        .filter_map(|item| {
            let id = item["id"]
                .as_str()
                .map(|s| s.to_string())
                .or_else(|| item["id"].as_i64().map(|n| n.to_string()))
                .or_else(|| item["slug"].as_str().map(|s| s.to_string()))?;
            if !seen.insert(id.clone()) {
                return None;
            }
            let raw_title = item["title"]
                .as_str()
                .map(str::trim)
                .filter(|s| !s.is_empty());
            let title = match raw_title {
                Some(t) => t.to_string(),
                None => item["slug"]
                    .as_str()
                    .map(|s| s.replace('-', " ").trim().to_string())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| "KLIPY GIF".to_string()),
            };

            let file_obj = &item["file"];
            // Use medium/HD GIF for crisp Discover previews instead of low-res sm
            let preview_url = file_obj["md"]["gif"]["url"]
                .as_str()
                .or_else(|| file_obj["hd"]["gif"]["url"].as_str())
                .or_else(|| file_obj["sm"]["gif"]["url"].as_str())
                .or_else(|| item["url"].as_str())?
                .to_string();
            let download_url = file_obj["hd"]["gif"]["url"]
                .as_str()
                .or_else(|| file_obj["md"]["gif"]["url"].as_str())
                .unwrap_or(&preview_url)
                .to_string();

            let tags = item["tags"]
                .as_array()
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();

            Some(ExternalGifResult {
                id,
                provider: "klipy".to_string(),
                title,
                preview_url,
                download_url,
                tags,
            })
        })
        .collect();

    let has_more = json["data"]["has_next"]
        .as_bool()
        .unwrap_or(results.len() >= per_page);

    Ok(ExternalSearchResponse { has_more, results })
}

pub async fn download_to_temp(
    client: &reqwest::Client,
    url: &str,
    title: &str,
    temp_dir: &Path,
) -> Result<std::path::PathBuf, String> {
    fs::create_dir_all(temp_dir).map_err(|e| e.to_string())?;
    let res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("Download returned HTTP {}", res.status()));
    }

    let ext = if url.contains(".mp4") {
        "mp4"
    } else if url.contains(".webm") {
        "webm"
    } else if url.contains(".webp") {
        "webp"
    } else {
        "gif"
    };

    let clean_slug: String = title
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .to_string();
    let name = if clean_slug.is_empty() {
        "discovered".to_string()
    } else {
        clean_slug.chars().take(48).collect()
    };

    let uniq = &uuid::Uuid::new_v4().simple().to_string()[..8];
    let dest = temp_dir.join(format!("{name}-{uniq}.{ext}"));
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_override_takes_priority_for_klipy_key() {
        assert_eq!(
            resolve_klipy_api_key("  user-custom-key  ").as_deref(),
            Some("user-custom-key")
        );
    }
}
