use serde::{Deserialize, Serialize};
use serde_json::Value;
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

pub async fn search_giphy(api_key: &str, query: &str, limit: usize) -> Result<Vec<ExternalGifResult>, String> {
    if api_key.trim().is_empty() {
        return Err("Add your free Giphy Beta API key in Settings (developers.giphy.com)".to_string());
    }
    let client = reqwest::Client::new();
    let endpoint = if query.trim().is_empty() {
        "https://api.giphy.com/v1/gifs/trending"
    } else {
        "https://api.giphy.com/v1/gifs/search"
    };

    let res = client
        .get(endpoint)
        .query(&[
            ("api_key", api_key.trim()),
            ("q", query.trim()),
            ("limit", &limit.to_string()),
            ("rating", "pg-13"),
        ])
        .send()
        .await
        .map_err(|e| format!("Giphy request failed: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("Giphy API returned HTTP {}", res.status()));
    }

    let json: Value = res.json().await.map_err(|e| e.to_string())?;
    let data = json["data"].as_array().cloned().unwrap_or_default();

    let results = data
        .into_iter()
        .filter_map(|item| {
            let id = item["id"].as_str()?.to_string();
            let title = item["title"].as_str().unwrap_or("Giphy GIF").to_string();
            let preview_url = item["images"]["fixed_width"]["url"]
                .as_str()
                .or_else(|| item["images"]["original"]["url"].as_str())?
                .to_string();
            let download_url = item["images"]["original"]["url"]
                .as_str()
                .or_else(|| item["images"]["original"]["mp4"].as_str())
                .unwrap_or(&preview_url)
                .to_string();

            Some(ExternalGifResult {
                id,
                provider: "giphy".to_string(),
                title,
                preview_url,
                download_url,
                tags: Vec::new(),
            })
        })
        .collect();

    Ok(results)
}

pub async fn search_klipy(api_key: &str, query: &str, limit: usize) -> Result<Vec<ExternalGifResult>, String> {
    if api_key.trim().is_empty() {
        return Err("Add your free KLIPY API key in Settings (klipy.com)".to_string());
    }
    let client = reqwest::Client::new();
    let base = format!("https://api.klipy.com/api/v1/{}", api_key.trim());
    let url = if query.trim().is_empty() {
        format!("{base}/gifs/trending")
    } else {
        format!("{base}/gifs/search")
    };

    let res = client
        .get(&url)
        .query(&[("q", query.trim()), ("per_page", &limit.to_string())])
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

    let results = data
        .into_iter()
        .filter_map(|item| {
            let id = item["id"]
                .as_str()
                .map(|s| s.to_string())
                .or_else(|| item["id"].as_i64().map(|n| n.to_string()))?;
            let title = item["title"]
                .as_str()
                .or_else(|| item["slug"].as_str())
                .unwrap_or("KLIPY GIF")
                .to_string();

            let file_obj = &item["file"];
            let preview_url = file_obj["sm"]["gif"]["url"]
                .as_str()
                .or_else(|| file_obj["md"]["gif"]["url"].as_str())
                .or_else(|| file_obj["hd"]["gif"]["url"].as_str())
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

    Ok(results)
}

pub async fn download_to_temp(url: &str, title: &str, temp_dir: &Path) -> Result<std::path::PathBuf, String> {
    fs::create_dir_all(temp_dir).map_err(|e| e.to_string())?;
    let client = reqwest::Client::new();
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

    let dest = temp_dir.join(format!("{name}.{ext}"));
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    fs::write(&dest, &bytes).map_err(|e| e.to_string())?;
    Ok(dest)
}
