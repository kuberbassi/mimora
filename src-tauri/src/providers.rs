use crate::klipy_cred;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use zeroize::Zeroizing;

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

pub async fn search_klipy(
    client: &reqwest::Client,
    query: &str,
    page: usize,
    per_page: usize,
    customer_id: Option<&str>,
) -> Result<ExternalSearchResponse, String> {
    let resolved_key = klipy_cred::resolve_klipy_api_key()
        .ok_or_else(|| "KLIPY Discover is unavailable in this build.".to_string())?;
    let trimmed_q = query.trim();
    let endpoint = if trimmed_q.is_empty() {
        "gifs/trending"
    } else {
        "gifs/search"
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

    let send_res = {
        let url = Zeroizing::new(format!(
            "https://api.klipy.com/api/v1/{}/{endpoint}",
            resolved_key.as_str()
        ));
        client.get(url.as_str()).query(&params).send().await
    };

    let res = send_res.map_err(|e| {
        let clean = e.without_url().to_string();
        format!(
            "KLIPY request failed: {}",
            klipy_cred::redact_klipy_secrets(&clean, Some(resolved_key.as_str()))
        )
    })?;

    if !res.status().is_success() {
        return Err(format!("KLIPY API returned HTTP {}", res.status()));
    }

    let json: Value = res.json().await.map_err(|e| {
        let clean = e.without_url().to_string();
        klipy_cred::redact_klipy_secrets(&clean, Some(resolved_key.as_str()))
    })?;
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
