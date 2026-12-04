use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use zip::ZipArchive;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const FFMPEG_URLS: &[&str] = &[
    "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip",
    "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegStatus {
    pub installed: bool,
    pub path: Option<String>,
    pub source: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegProgress {
    pub stage: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: u8,
}

pub fn sidecar_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("bin").join("ffmpeg.exe")
}

pub fn resolve_ffmpeg(app_data_dir: &Path) -> Option<(PathBuf, &'static str)> {
    let local = sidecar_path(app_data_dir);
    if local.is_file() {
        return Some((local, "sidecar"));
    }
    if let Ok(exe) = which_ffmpeg() {
        return Some((exe, "system"));
    }
    None
}

fn which_ffmpeg() -> Result<PathBuf, String> {
    let mut cmd = Command::new("ffmpeg");
    cmd.arg("-version");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let ok = cmd.output().map(|o| o.status.success()).unwrap_or(false);
    if ok {
        Ok(PathBuf::from("ffmpeg"))
    } else {
        Err("not on PATH".into())
    }
}

pub fn status(app_data_dir: &Path) -> FfmpegStatus {
    match resolve_ffmpeg(app_data_dir) {
        Some((p, src)) => FfmpegStatus {
            installed: true,
            path: Some(p.to_string_lossy().to_string()),
            source: Some(src.to_string()),
        },
        None => FfmpegStatus {
            installed: false,
            path: None,
            source: None,
        },
    }
}

async fn download_archive_with_progress(
    app: &AppHandle,
    url: &str,
    dest_zip: &Path,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .user_agent("Mimora/0.1.0")
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(360))
        .build()
        .map_err(|e| e.to_string())?;

    let mut res = client
        .get(url)
        .header("Accept-Encoding", "identity")
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("HTTP {}", res.status()));
    }

    let total_bytes = res.content_length().unwrap_or(0);
    let part_path = dest_zip.with_extension("zip.part");
    let mut out = File::create(&part_path).map_err(|e| e.to_string())?;
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();

    let _ = app.emit(
        "ffmpeg-progress",
        FfmpegProgress {
            stage: "downloading".into(),
            downloaded_bytes: 0,
            total_bytes,
            percent: 0,
        },
    );

    while let Some(chunk) = res
        .chunk()
        .await
        .map_err(|e| format!("Stream interrupted: {e}"))?
    {
        out.write_all(&chunk).map_err(|e| e.to_string())?;
        downloaded += chunk.len() as u64;

        if last_emit.elapsed() >= Duration::from_millis(120) {
            last_emit = Instant::now();
            let pct = if total_bytes > 0 {
                ((downloaded as f64 / total_bytes as f64) * 90.0).min(90.0) as u8
            } else {
                0
            };
            let _ = app.emit(
                "ffmpeg-progress",
                FfmpegProgress {
                    stage: "downloading".into(),
                    downloaded_bytes: downloaded,
                    total_bytes,
                    percent: pct,
                },
            );
        }
    }
    out.flush().map_err(|e| e.to_string())?;
    drop(out);
    if dest_zip.exists() {
        let _ = fs::remove_file(dest_zip);
    }
    fs::rename(&part_path, dest_zip).map_err(|e| e.to_string())?;
    Ok(())
}

pub async fn install_sidecar(app: &AppHandle, app_data_dir: &Path) -> Result<String, String> {
    let dest = sidecar_path(app_data_dir);
    if dest.is_file() {
        return Ok(dest.to_string_lossy().to_string());
    }
    let bin_dir = dest.parent().unwrap();
    fs::create_dir_all(bin_dir).map_err(|e| e.to_string())?;
    let tmp_zip = bin_dir.join("ffmpeg-download.zip");

    let mut last_err = String::from("No download mirror responded");
    let mut ok = false;
    for url in FFMPEG_URLS {
        match download_archive_with_progress(app, url, &tmp_zip).await {
            Ok(()) => {
                ok = true;
                break;
            }
            Err(e) => {
                last_err = e;
                let _ = fs::remove_file(tmp_zip.with_extension("zip.part"));
            }
        }
    }
    if !ok {
        return Err(format!("FFmpeg download failed ({last_err})"));
    }

    let _ = app.emit(
        "ffmpeg-progress",
        FfmpegProgress {
            stage: "extracting".into(),
            downloaded_bytes: 0,
            total_bytes: 0,
            percent: 94,
        },
    );

    let dest_clone = dest.clone();
    let zip_clone = tmp_zip.clone();
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let file = File::open(&zip_clone).map_err(|e| e.to_string())?;
        let mut archive = ZipArchive::new(file).map_err(|e| e.to_string())?;
        let mut found = false;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            let name = entry.name().replace('\\', "/");
            if name.ends_with("/bin/ffmpeg.exe") || name == "ffmpeg.exe" {
                let tmp_exe = dest_clone.with_extension("exe.part");
                let mut out = File::create(&tmp_exe).map_err(|e| e.to_string())?;
                io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
                if dest_clone.exists() {
                    let _ = fs::remove_file(&dest_clone);
                }
                fs::rename(&tmp_exe, &dest_clone).map_err(|e| e.to_string())?;
                found = true;
                break;
            }
        }
        let _ = fs::remove_file(&zip_clone);
        if !found {
            return Err("ffmpeg.exe not found inside downloaded archive".into());
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())??;

    let _ = app.emit(
        "ffmpeg-progress",
        FfmpegProgress {
            stage: "done".into(),
            downloaded_bytes: 0,
            total_bytes: 0,
            percent: 100,
        },
    );

    Ok(dest.to_string_lossy().to_string())
}

fn run_ffmpeg(ffmpeg: &Path, args: &[&str]) -> Result<(), String> {
    let mut cmd = Command::new(ffmpeg);
    cmd.args(args);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().map_err(|e| format!("Failed to run FFmpeg: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).chars().take(240).collect())
    }
}

pub fn convert_to_gif(ffmpeg: &Path, src: &Path, dest: &Path) -> Result<(), String> {
    if let Some(p) = dest.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    let s = src.to_string_lossy();
    let d = dest.to_string_lossy();
    run_ffmpeg(
        ffmpeg,
        &[
            "-y",
            "-i",
            &s,
            "-vf",
            "fps=18,scale='min(480,iw)':-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse",
            "-loop",
            "0",
            &d,
        ],
    )
}

/// Compact 240px 12fps animated WebP solely for ultra-light grid scrolling.
pub fn make_webp_grid_preview(ffmpeg: &Path, src: &Path, dest: &Path) -> Result<(), String> {
    if let Some(p) = dest.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    let s = src.to_string_lossy();
    let d = dest.to_string_lossy();
    run_ffmpeg(
        ffmpeg,
        &[
            "-y",
            "-i",
            &s,
            "-vf",
            "fps=12,scale='min(240,iw)':-1:flags=lanczos",
            "-vcodec",
            "libwebp",
            "-lossless",
            "0",
            "-compression_level",
            "4",
            "-q:v",
            "65",
            "-loop",
            "0",
            "-preset",
            "default",
            &d,
        ],
    )
}

/// Compact 240px 12fps animated GIF fallback when libwebp is unavailable.
pub fn make_grid_preview(ffmpeg: &Path, src: &Path, dest: &Path) -> Result<(), String> {
    if let Some(p) = dest.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    let s = src.to_string_lossy();
    let d = dest.to_string_lossy();
    run_ffmpeg(
        ffmpeg,
        &[
            "-y",
            "-i",
            &s,
            "-vf",
            "fps=12,scale='min(240,iw)':-1:flags=bilinear,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer",
            "-loop",
            "0",
            &d,
        ],
    )
}

pub fn convert_to_mp4(ffmpeg: &Path, src: &Path, dest: &Path) -> Result<(), String> {
    if let Some(p) = dest.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    let s = src.to_string_lossy();
    let d = dest.to_string_lossy();
    run_ffmpeg(
        ffmpeg,
        &[
            "-y",
            "-i",
            &s,
            "-movflags",
            "faststart",
            "-pix_fmt",
            "yuv420p",
            "-vf",
            "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-an",
            &d,
        ],
    )
}

pub fn make_video_poster(ffmpeg: &Path, src: &Path, dest: &Path) -> Result<(), String> {
    if let Some(p) = dest.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    let s = src.to_string_lossy();
    let d = dest.to_string_lossy();
    run_ffmpeg(
        ffmpeg,
        &[
            "-y",
            "-i",
            &s,
            "-vframes",
            "1",
            "-vf",
            "scale='min(480,iw)':-1",
            &d,
        ],
    )
}
