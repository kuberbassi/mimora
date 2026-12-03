use std::path::Path;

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
        .user_agent("Mimora/0.1 (+desktop)")
        .pool_max_idle_per_host(8)
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}
