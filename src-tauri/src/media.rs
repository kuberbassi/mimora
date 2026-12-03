use crate::logic_engine::decode_percent;
use std::path::{Path, PathBuf};

/// A Tenor media reference parsed from a media.tenor.com URL.
/// Tenor media paths look like `/{11 char id}{5 char format code}/{slug}.{ext}`.
#[derive(Debug, Clone)]
pub struct TenorRef {
    pub id: String,
    pub slug: String,
}

impl TenorRef {
    pub fn parse(url: &str) -> Option<Self> {
        let idx = url.find("media.tenor.com/")?;
        let rest = &url[idx + "media.tenor.com/".len()..];
        let mut parts = rest.split('/');
        let seg = parts.next()?;
        let file = parts.next()?.split(['?', '#']).next()?;
        if seg.len() < 16 {
            return None;
        }
        let slug = file.rsplit_once('.').map(|(s, _)| s).unwrap_or(file);
        Some(Self {
            id: seg[..11].to_string(),
            slug: slug.to_string(),
        })
    }

    fn url(&self, code: &str, ext: &str) -> String {
        format!("https://media.tenor.com/{}{}/{}.{}", self.id, code, self.slug, ext)
    }

    /// Full quality GIF. Discord renders this link as a native inline GIF.
    pub fn share_gif(&self) -> String {
        self.url("AAAAC", "gif")
    }
    /// ~360px GIF, small enough to upload as a file anywhere.
    pub fn medium_gif(&self) -> String {
        self.url("AAAAd", "gif")
    }
    /// ~165px GIF fallback when the medium one is too heavy.
    pub fn tiny_gif(&self) -> String {
        self.url("AAAAM", "gif")
    }
    /// 200px static poster frame.
    pub fn poster(&self) -> String {
        self.url("AAAAF", "png")
    }
    /// Crisp animated WebP (~300KB) for smooth 120Hz grid playback.
    pub fn grid_webp(&self) -> String {
        self.url("AAAA1", "webp")
    }
    /// MP4 clip for WhatsApp / Telegram looping GIF upload.
    pub fn mp4(&self) -> String {
        self.url("AAAPo", "mp4")
    }
}

pub async fn download(client: &reqwest::Client, url: &str, dest: &Path) -> Result<u64, String> {
    let res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("request failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("HTTP {}", res.status()));
    }
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    if bytes.is_empty() {
        return Err("empty response".into());
    }
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = dest.with_extension("part");
    std::fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dest).map_err(|e| e.to_string())?;
    Ok(bytes.len() as u64)
}

/// Builds a small static JPEG poster from the first frame of a local GIF, WebP or PNG.
pub fn local_poster(src: &Path, dest: &Path) -> Result<(), String> {
    let img = image::open(src).map_err(|e| e.to_string())?;
    let thumb = img.thumbnail(320, 320).to_rgb8();
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    thumb.save(dest).map_err(|e| e.to_string())
}

/// Computes a 64-bit difference hash (dHash) from an image file for perceptual duplicate detection.
pub fn compute_dhash(path: &Path) -> Option<String> {
    let img = image::open(path).ok()?;
    let small = img
        .resize_exact(9, 8, image::imageops::FilterType::Triangle)
        .to_luma8();
    let mut bits: u64 = 0;
    for y in 0..8 {
        for x in 0..8 {
            let left = small.get_pixel(x, y)[0];
            let right = small.get_pixel(x + 1, y)[0];
            if left > right {
                bits |= 1u64 << (y * 8 + x);
            }
        }
    }
    Some(format!("{bits:016x}"))
}

pub fn hamming_hex(a: &str, b: &str) -> u32 {
    match (u64::from_str_radix(a, 16), u64::from_str_radix(b, 16)) {
        (Ok(x), Ok(y)) => (x ^ y).count_ones(),
        _ => 64,
    }
}

pub fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .pool_max_idle_per_host(8)
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

/// Unwraps Google Images (`imgurl=`) and Google redirect (`url=`/`q=`) URLs.
pub fn unwrap_google_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(q_idx) = trimmed.find('?') {
        let query = &trimmed[q_idx + 1..];
        for key in ["imgurl=", "url=", "q="] {
            for pair in query.split('&') {
                if let Some(val) = pair.strip_prefix(key) {
                    let decoded = decode_percent(val);
                    if decoded.starts_with("http://") || decoded.starts_with("https://") {
                        return decoded;
                    }
                }
            }
        }
    }
    trimmed.to_string()
}

pub struct DownloadedMedia {
    pub file_path: PathBuf,
    pub resolved_url: String,
    pub is_gif: bool,
}

/// Downloads a direct GIF/MP4/WebM/WebP URL or extracts the embedded GIF/video from an HTML page.
pub async fn download_from_url(
    client: &reqwest::Client,
    raw_url: &str,
    temp_dir: &Path,
) -> Result<DownloadedMedia, String> {
    std::fs::create_dir_all(temp_dir).map_err(|e| e.to_string())?;
    let clean_url = unwrap_google_url(raw_url);
    if !clean_url.starts_with("http://") && !clean_url.starts_with("https://") {
        return Err("URL must start with http:// or https://".into());
    }

    let (bytes, ct, final_url) = fetch_url_bytes(client, &clean_url).await?;
    let resolved = if ct.contains("text/html") {
        let html = String::from_utf8_lossy(&bytes);
        let media_link = extract_media_from_html(&html)
            .ok_or_else(|| "No direct GIF or video found at that link".to_string())?;
        let (m_bytes, m_ct, m_final) = fetch_url_bytes(client, &media_link).await?;
        save_downloaded_bytes(temp_dir, &m_final, &m_ct, &m_bytes)?
    } else {
        save_downloaded_bytes(temp_dir, &final_url, &ct, &bytes)?
    };
    Ok(resolved)
}

async fn fetch_url_bytes(
    client: &reqwest::Client,
    url: &str,
) -> Result<(Vec<u8>, String, String), String> {
    let res = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Request failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("Server returned HTTP {}", res.status()));
    }
    let final_url = res.url().to_string();
    let ct = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_lowercase();
    let bytes = res.bytes().await.map_err(|e| e.to_string())?.to_vec();
    if bytes.is_empty() {
        return Err("Empty response".into());
    }
    Ok((bytes, ct, final_url))
}

fn save_downloaded_bytes(
    temp_dir: &Path,
    url: &str,
    ct: &str,
    bytes: &[u8],
) -> Result<DownloadedMedia, String> {
    let url_path = url.split(['?', '#']).next().unwrap_or(url);
    let url_ext = url_path
        .rsplit_once('.')
        .map(|(_, e)| e.to_lowercase())
        .unwrap_or_default();

    let ext = if ct.contains("image/gif") || url_ext == "gif" {
        "gif"
    } else if ct.contains("video/webm") || url_ext == "webm" {
        "webm"
    } else if ct.contains("video/mp4") || url_ext == "mp4" {
        "mp4"
    } else if ct.contains("image/webp") || url_ext == "webp" {
        "webp"
    } else if ct.contains("image/png") || url_ext == "png" {
        "png"
    } else {
        return Err("Link does not point to a supported GIF or video".into());
    };

    let raw_stem = url_path
        .rsplit('/')
        .next()
        .and_then(|s| s.rsplit_once('.').map(|(st, _)| st).or(Some(s)))
        .unwrap_or("imported-gif");
    let clean_stem: String = decode_percent(raw_stem)
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .chars()
        .take(64)
        .collect();
    let stem = if clean_stem.is_empty() { "imported-gif" } else { &clean_stem };

    let dest = temp_dir.join(format!("{stem}.{ext}"));
    std::fs::write(&dest, bytes).map_err(|e| e.to_string())?;
    Ok(DownloadedMedia {
        file_path: dest,
        resolved_url: url.to_string(),
        is_gif: ext == "gif",
    })
}

fn extract_media_from_html(html: &str) -> Option<String> {
    // 1) Look for og:image / og:video meta tags pointing to gif/mp4/webm/webp
    for attr in ["og:image", "og:video:url", "og:video", "twitter:image"] {
        if let Some(pos) = html.find(attr) {
            let slice = &html[pos..html.len().min(pos + 600)];
            if let Some(http_idx) = slice.find("https://") {
                let rest = &slice[http_idx..];
                let end = rest.find(['"', '\'', ' ', '<', '>']).unwrap_or(rest.len());
                let cand = &rest[..end];
                if [".gif", ".mp4", ".webm", ".webp"]
                    .iter()
                    .any(|ext| cand.to_lowercase().contains(ext))
                {
                    return Some(cand.to_string());
                }
            }
        }
    }
    // 2) Fallback: first direct https://...(.gif|.mp4|.webm|.webp) URL in HTML
    let mut start = 0;
    while let Some(rel) = html[start..].find("https://") {
        let abs = start + rel;
        let rest = &html[abs..html.len().min(abs + 400)];
        let end = rest.find(['"', '\'', ' ', '<', '>', '\\']).unwrap_or(rest.len());
        let cand = &rest[..end];
        let lower = cand.to_lowercase();
        if [".gif", ".mp4", ".webm", ".webp"]
            .iter()
            .any(|ext| lower.ends_with(ext) || lower.contains(&format!("{ext}?")))
        {
            return Some(cand.to_string());
        }
        start = abs + 8;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unwraps_google_imgres_and_extracts_html_gif() {
        let g = "https://www.google.com/imgres?imgurl=https%3A%2F%2Fmedia.tenor.com%2Fabc%2Fcat.gif&tbnid=123";
        assert_eq!(unwrap_google_url(g), "https://media.tenor.com/abc/cat.gif");

        let html = r#"<html><meta property="og:image" content="https://example.com/funny-dance.gif"></html>"#;
        assert_eq!(extract_media_from_html(html).as_deref(), Some("https://example.com/funny-dance.gif"));
    }
}
