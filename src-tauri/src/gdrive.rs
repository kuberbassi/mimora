//! Google Drive `appDataFolder` OAuth2 PKCE + Windows DPAPI backup sync.
//!
//! Uses only the non-sensitive `drive.appdata` and `userinfo.email` scopes so Mimora can
//! back up and restore its portable ZIP archive (`manifest.json` + local `media/` files +
//! KLIPY CDN bookmark references) inside the user's hidden Google Drive app folder.

use crate::backup::{self, BackupManifest, RestoreSummary};
use crate::db::Database;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use uuid::Uuid;
use zeroize::Zeroizing;

const DRIVE_SCOPE: &str = "https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email";
const CLOUD_ZIP_NAME: &str = "mimora-cloud-backup.zip";
const CLOUD_MANIFEST_NAME: &str = "mimora-cloud-manifest.json";
const SESSION_FILE: &str = "gdrive-session.dat";
static DRIVE_SYNC_LOCK: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();

mod generated {
    include!(concat!(env!("OUT_DIR"), "/google_cred_gen.rs"));
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredSession {
    refresh_token: Option<String>,
    account_email: Option<String>,
    account_name: Option<String>,
    cloud_sync_enabled: bool,
    last_sync_at: Option<String>,
    last_sync_error: Option<String>,
    last_media_sig: Option<String>,
    last_manifest_sig: Option<String>,
    cloud_item_count: usize,
    cloud_archive_bytes: u64,
    custom_client_id: Option<String>,
    custom_client_secret: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleDriveStatus {
    pub configured: bool,
    pub has_bundled_client: bool,
    pub has_custom_client: bool,
    pub connected: bool,
    pub account_email: Option<String>,
    pub account_name: Option<String>,
    pub cloud_sync_enabled: bool,
    pub last_sync_at: Option<String>,
    pub last_sync_error: Option<String>,
    pub cloud_item_count: usize,
    pub cloud_archive_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudSyncResult {
    pub uploaded_zip: bool,
    pub uploaded_manifest: bool,
    pub total_items: usize,
    pub local_media_files: usize,
    pub local_media_unavailable: usize,
    pub synced_at: String,
}

fn session_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(SESSION_FILE)
}

#[cfg(windows)]
fn dpapi_protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(plain.len()).map_err(|_| "Session payload too large".to_string())?,
        pbData: plain.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptProtectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
        .map_err(|e| format!("DPAPI protect failed: {e}"))?;
        let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
        let out = slice.to_vec();
        let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut core::ffi::c_void)));
        Ok(out)
    }
}

#[cfg(windows)]
fn dpapi_unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(cipher.len()).map_err(|_| "Cipher payload too large".to_string())?,
        pbData: cipher.as_ptr() as *mut u8,
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptUnprotectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
        .map_err(|e| format!("DPAPI unprotect failed: {e}"))?;
        let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
        let out = slice.to_vec();
        let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut core::ffi::c_void)));
        Ok(out)
    }
}

#[cfg(not(windows))]
fn dpapi_protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    Ok(plain.to_vec())
}

#[cfg(not(windows))]
fn dpapi_unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
    Ok(cipher.to_vec())
}

fn load_session(app_data_dir: &Path) -> StoredSession {
    let path = session_path(app_data_dir);
    let Ok(bytes) = fs::read(&path) else {
        return StoredSession::default();
    };
    let Ok(plain) = dpapi_unprotect(&bytes) else {
        return StoredSession::default();
    };
    serde_json::from_slice(&plain).unwrap_or_default()
}

fn save_session(app_data_dir: &Path, session: &StoredSession) -> Result<(), String> {
    let path = session_path(app_data_dir);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = Zeroizing::new(serde_json::to_vec(session).map_err(|e| e.to_string())?);
    let protected = dpapi_protect(&json)?;
    let tmp = path.with_extension("dat.tmp");
    fs::write(&tmp, protected).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

fn resolve_oauth_client(session: &StoredSession) -> Option<(Zeroizing<String>, Option<Zeroizing<String>>)> {
    let env_id = std::env::var("MIMORA_GOOGLE_CLIENT_ID")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let env_secret = std::env::var("MIMORA_GOOGLE_CLIENT_SECRET")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    if let Some(id) = env_id {
        return Some((Zeroizing::new(id), env_secret.map(Zeroizing::new)));
    }

    if let Some(id) = session
        .custom_client_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let sec = session
            .custom_client_secret
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| Zeroizing::new(s.to_string()));
        return Some((Zeroizing::new(id.to_string()), sec));
    }

    let bundled_id = generated::reconstruct_google_client_id()?;
    let bundled_secret = generated::reconstruct_google_client_secret();
    Some((bundled_id, bundled_secret))
}

pub fn get_status(app_data_dir: &Path) -> GoogleDriveStatus {
    let session = load_session(app_data_dir);
    let has_bundled_client = generated::HAS_GOOGLE_CLIENT_ID;
    let has_custom_client = session
        .custom_client_id
        .as_deref()
        .is_some_and(|s| !s.trim().is_empty());
    let configured = resolve_oauth_client(&session).is_some();
    let connected = session
        .refresh_token
        .as_deref()
        .is_some_and(|t| !t.trim().is_empty());

    GoogleDriveStatus {
        configured,
        has_bundled_client,
        has_custom_client,
        connected,
        account_email: session.account_email,
        account_name: session.account_name,
        cloud_sync_enabled: session.cloud_sync_enabled,
        last_sync_at: session.last_sync_at,
        last_sync_error: session.last_sync_error,
        cloud_item_count: session.cloud_item_count,
        cloud_archive_bytes: session.cloud_archive_bytes,
    }
}

pub fn save_custom_oauth_client(
    app_data_dir: &Path,
    client_id: Option<&str>,
    client_secret: Option<&str>,
) -> Result<GoogleDriveStatus, String> {
    let mut session = load_session(app_data_dir);
    session.custom_client_id = client_id
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    session.custom_client_secret = client_secret
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    save_session(app_data_dir, &session)?;
    Ok(get_status(app_data_dir))
}

pub fn set_cloud_sync_enabled(app_data_dir: &Path, enabled: bool) -> Result<GoogleDriveStatus, String> {
    let mut session = load_session(app_data_dir);
    session.cloud_sync_enabled = enabled;
    save_session(app_data_dir, &session)?;
    Ok(get_status(app_data_dir))
}

pub fn disconnect(app_data_dir: &Path) -> Result<GoogleDriveStatus, String> {
    let mut session = load_session(app_data_dir);
    session.refresh_token = None;
    session.account_email = None;
    session.account_name = None;
    session.cloud_sync_enabled = false;
    session.last_sync_error = None;
    session.last_media_sig = None;
    session.last_manifest_sig = None;
    save_session(app_data_dir, &session)?;
    Ok(get_status(app_data_dir))
}

pub fn is_auto_sync_ready(app_data_dir: &Path) -> bool {
    let session = load_session(app_data_dir);
    session.cloud_sync_enabled
        && session
            .refresh_token
            .as_deref()
            .is_some_and(|t| !t.trim().is_empty())
        && resolve_oauth_client(&session).is_some()
}

fn base64_url_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity((input.len() * 4).div_ceil(3));
    let mut i = 0;
    while i + 3 <= input.len() {
        let n = ((input[i] as u32) << 16) | ((input[i + 1] as u32) << 8) | (input[i + 2] as u32);
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(TABLE[((n >> 6) & 63) as usize] as char);
        out.push(TABLE[(n & 63) as usize] as char);
        i += 3;
    }
    let rem = input.len() - i;
    if rem == 1 {
        let n = (input[i] as u32) << 16;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
    } else if rem == 2 {
        let n = ((input[i] as u32) << 16) | ((input[i + 1] as u32) << 8);
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(TABLE[((n >> 6) & 63) as usize] as char);
    }
    out
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for &b in input.as_bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
        } else if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            ) {
                out.push(((h << 4) | l) as u8);
                i += 3;
                continue;
            }
            out.push(bytes[i]);
            i += 1;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

fn form_body(pairs: &[(&str, &str)]) -> String {
    pairs
        .iter()
        .map(|(k, v)| format!("{}={}", percent_encode(k), percent_encode(v)))
        .collect::<Vec<_>>()
        .join("&")
}

fn parse_query_params(query: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            map.insert(percent_decode(k), percent_decode(v));
        }
    }
    map
}

pub async fn connect_google_drive(
    app_data_dir: &Path,
    http: &reqwest::Client,
) -> Result<GoogleDriveStatus, String> {
    let mut session = load_session(app_data_dir);
    let (client_id, client_secret) = resolve_oauth_client(&session).ok_or_else(|| {
        "Google Drive OAuth client is not configured yet. Add your Desktop OAuth Client ID and Secret in Settings."
            .to_string()
    })?;

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to start OAuth callback listener: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed to read listener port: {e}"))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/oauth2/callback");

    let mut verifier_bytes = [0u8; 32];
    verifier_bytes[..16].copy_from_slice(Uuid::new_v4().as_bytes());
    verifier_bytes[16..].copy_from_slice(Uuid::new_v4().as_bytes());
    let code_verifier = Zeroizing::new(base64_url_encode(&verifier_bytes));
    let challenge_hash = Sha256::digest(code_verifier.as_bytes());
    let code_challenge = base64_url_encode(&challenge_hash);
    let state = Uuid::new_v4().simple().to_string();

    let auth_url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&access_type=offline&prompt=consent&code_challenge={}&code_challenge_method=S256&state={}",
        percent_encode(&client_id),
        percent_encode(&redirect_uri),
        percent_encode(DRIVE_SCOPE),
        percent_encode(&code_challenge),
        percent_encode(&state),
    );

    crate::updater::open_external_url(&auth_url)?;

    let (mut stream, _) = tokio::time::timeout(
        std::time::Duration::from_secs(180),
        listener.accept(),
    )
    .await
    .map_err(|_| "Google sign-in timed out after 3 minutes".to_string())?
    .map_err(|e| format!("OAuth callback failed: {e}"))?;

    let mut req_buf = [0u8; 4096];
    let n = stream
        .read(&mut req_buf)
        .await
        .map_err(|e| format!("Failed to read OAuth callback: {e}"))?;
    let req_text = String::from_utf8_lossy(&req_buf[..n]);
    let first_line = req_text.lines().next().unwrap_or("");
    let path_and_query = first_line.split_whitespace().nth(1).unwrap_or("/");
    let query = path_and_query.split_once('?').map(|(_, q)| q).unwrap_or("");
    let params = parse_query_params(query);

    let send_html = |ok: bool, title: &str, msg: &str| -> String {
        let accent = if ok { "#a78bfa" } else { "#fb7185" };
        let body = format!(
            "<!doctype html><html><body style=\"margin:0;background:#080612;color:#fff;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;\"><div style=\"max-width:420px;padding:28px;border-radius:20px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);text-align:center;\"><h2 style=\"margin:0 0 8px;color:{accent};\">{title}</h2><p style=\"margin:0;color:rgba(255,255,255,0.72);font-size:14px;\">{msg}</p></div></body></html>"
        );
        format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        )
    };

    if let Some(err) = params.get("error") {
        let html = send_html(false, "Sign-in cancelled", "You can close this tab and return to Mimora.");
        let _ = stream.write_all(html.as_bytes()).await;
        return Err(format!("Google sign-in denied: {err}"));
    }
    if params.get("state").map(String::as_str) != Some(state.as_str()) {
        let html = send_html(false, "Invalid OAuth state", "Please try connecting again from Mimora Settings.");
        let _ = stream.write_all(html.as_bytes()).await;
        return Err("Google OAuth state verification failed".into());
    }
    let Some(code) = params.get("code").filter(|c| !c.is_empty()) else {
        let html = send_html(false, "Missing authorization code", "Please try connecting again from Mimora Settings.");
        let _ = stream.write_all(html.as_bytes()).await;
        return Err("Google OAuth callback did not return an authorization code".into());
    };

    let html = send_html(
        true,
        "Mimora connected to Google Drive",
        "Your hidden app backup folder is authorized. You can close this tab now.",
    );
    let _ = stream.write_all(html.as_bytes()).await;
    drop(stream);
    drop(listener);

    let mut form = vec![
        ("client_id", client_id.as_str()),
        ("code", code.as_str()),
        ("code_verifier", code_verifier.as_str()),
        ("redirect_uri", redirect_uri.as_str()),
        ("grant_type", "authorization_code"),
    ];
    if let Some(ref sec) = client_secret {
        form.push(("client_secret", sec.as_str()));
    }

    let token_res = http
        .post("https://oauth2.googleapis.com/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form_body(&form))
        .send()
        .await
        .map_err(|e| format!("Google token exchange failed: {e}"))?;
    let status = token_res.status();
    let token_json: serde_json::Value = token_res
        .json()
        .await
        .map_err(|e| format!("Invalid Google token response: {e}"))?;
    if !status.is_success() {
        let desc = token_json
            .get("error_description")
            .or_else(|| token_json.get("error"))
            .and_then(|v| v.as_str())
            .unwrap_or("Token exchange rejected");
        return Err(format!("Google OAuth error: {desc}"));
    }

    let refresh_token = token_json
        .get("refresh_token")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .or_else(|| session.refresh_token.clone())
        .ok_or_else(|| "Google did not return a refresh token; revoke app access and try again".to_string())?;

    let access_token = token_json
        .get("access_token")
        .and_then(|v| v.as_str())
        .unwrap_or("");

    let mut email: Option<String> = None;
    let mut name: Option<String> = None;
    if !access_token.is_empty() {
        if let Ok(resp) = http
            .get("https://www.googleapis.com/oauth2/v2/userinfo")
            .bearer_auth(access_token)
            .send()
            .await
        {
            if let Ok(info) = resp.json::<serde_json::Value>().await {
                email = info.get("email").and_then(|v| v.as_str()).map(|s| s.to_string());
                name = info.get("name").and_then(|v| v.as_str()).map(|s| s.to_string());
            }
        }
    }

    session.refresh_token = Some(refresh_token);
    session.account_email = email;
    session.account_name = name;
    session.cloud_sync_enabled = true;
    session.last_sync_error = None;
    save_session(app_data_dir, &session)?;
    Ok(get_status(app_data_dir))
}

async fn refresh_access_token(
    session: &StoredSession,
    http: &reqwest::Client,
) -> Result<Zeroizing<String>, String> {
    let refresh = session
        .refresh_token
        .as_deref()
        .filter(|t| !t.trim().is_empty())
        .ok_or_else(|| "Google Drive is not connected".to_string())?;
    let (client_id, client_secret) = resolve_oauth_client(session)
        .ok_or_else(|| "Google OAuth client is not configured".to_string())?;

    let mut form = vec![
        ("client_id", client_id.as_str()),
        ("refresh_token", refresh),
        ("grant_type", "refresh_token"),
    ];
    if let Some(ref sec) = client_secret {
        form.push(("client_secret", sec.as_str()));
    }

    let res = http
        .post("https://oauth2.googleapis.com/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form_body(&form))
        .send()
        .await
        .map_err(|e| format!("Google token refresh failed: {e}"))?;
    let status = res.status();
    let json: serde_json::Value = res
        .json()
        .await
        .map_err(|e| format!("Invalid token refresh response: {e}"))?;
    if !status.is_success() {
        let msg = json
            .get("error_description")
            .or_else(|| json.get("error"))
            .and_then(|v| v.as_str())
            .unwrap_or("Refresh rejected");
        return Err(format!("Google Drive session expired ({msg}); please reconnect."));
    }
    let token = json
        .get("access_token")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Missing access token from Google".to_string())?;
    Ok(Zeroizing::new(token.to_string()))
}

#[derive(Debug, Clone)]
struct DriveFileEntry {
    id: String,
    name: String,
    size: u64,
}

async fn list_app_data_files(
    http: &reqwest::Client,
    token: &str,
) -> Result<Vec<DriveFileEntry>, String> {
    let res = http
        .get("https://www.googleapis.com/drive/v3/files")
        .query(&[
            ("spaces", "appDataFolder"),
            ("fields", "files(id,name,size,modifiedTime)"),
            ("pageSize", "100"),
        ])
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("Drive file list failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("Google Drive returned HTTP {} listing appDataFolder", res.status()));
    }
    let json: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
    let mut entries = Vec::new();
    if let Some(arr) = json.get("files").and_then(|v| v.as_array()) {
        for f in arr {
            let Some(id) = f.get("id").and_then(|v| v.as_str()) else {
                continue;
            };
            let Some(name) = f.get("name").and_then(|v| v.as_str()) else {
                continue;
            };
            let size = f
                .get("size")
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(0);
            entries.push(DriveFileEntry {
                id: id.to_string(),
                name: name.to_string(),
                size,
            });
        }
    }
    Ok(entries)
}

async fn upload_resumable_file(
    http: &reqwest::Client,
    token: &str,
    existing_id: Option<&str>,
    name: &str,
    mime_type: &str,
    file_path: &Path,
) -> Result<u64, String> {
    let mut file = File::open(file_path).map_err(|e| e.to_string())?;
    let total = file.metadata().map_err(|e| e.to_string())?.len();

    let meta = if existing_id.is_some() {
        serde_json::json!({ "name": name })
    } else {
        serde_json::json!({ "name": name, "parents": ["appDataFolder"] })
    };

    let init_req = if let Some(fid) = existing_id {
        http.patch(format!(
            "https://www.googleapis.com/upload/drive/v3/files/{fid}?uploadType=resumable"
        ))
    } else {
        http.post("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable")
    };

    let init_res = init_req
        .bearer_auth(token)
        .header("X-Upload-Content-Type", mime_type)
        .header("X-Upload-Content-Length", total.to_string())
        .json(&meta)
        .send()
        .await
        .map_err(|e| format!("Failed to initiate Drive upload: {e}"))?;
    if !init_res.status().is_success() {
        return Err(format!("Drive resumable init failed (HTTP {})", init_res.status()));
    }
    let session_uri = init_res
        .headers()
        .get("location")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| "Drive resumable response missing upload location".to_string())?
        .to_string();

    const CHUNK_SIZE: usize = 8 * 1024 * 1024;
    if total == 0 {
        let put_res = http
            .put(&session_uri)
            .header("Content-Type", mime_type)
            .body(Vec::<u8>::new())
            .send()
            .await
            .map_err(|e| format!("Drive upload failed: {e}"))?;
        if !put_res.status().is_success() {
            return Err(format!("Drive upload returned HTTP {}", put_res.status()));
        }
        return Ok(0);
    }

    let mut offset = 0_u64;
    while offset < total {
        let chunk_len = (total - offset).min(CHUNK_SIZE as u64) as usize;
        let mut chunk = vec![0_u8; chunk_len];
        file.read_exact(&mut chunk)
            .map_err(|e| format!("Failed to read cloud backup during upload: {e}"))?;
        let end = offset + chunk_len as u64;
        let range = format!("bytes {}-{}/{}", offset, end - 1, total);
        let put_res = http
            .put(&session_uri)
            .header("Content-Type", mime_type)
            .header("Content-Range", range)
            .body(chunk)
            .send()
            .await
            .map_err(|e| format!("Drive chunk upload failed: {e}"))?;
        let st = put_res.status();
        if end < total {
            if st.as_u16() != 308 && !st.is_success() {
                return Err(format!("Drive chunk upload rejected (HTTP {st})"));
            }
        } else if !st.is_success() {
            return Err(format!("Drive upload failed (HTTP {st})"));
        }
        offset = end;
    }
    Ok(total)
}

async fn upload_json_file(
    http: &reqwest::Client,
    token: &str,
    existing_id: Option<&str>,
    name: &str,
    json_bytes: Vec<u8>,
) -> Result<(), String> {
    let boundary = format!("mimora_boundary_{}", Uuid::new_v4().simple());
    let meta = if existing_id.is_some() {
        serde_json::json!({ "name": name })
    } else {
        serde_json::json!({ "name": name, "parents": ["appDataFolder"] })
    };
    let meta_str = serde_json::to_string(&meta).map_err(|e| e.to_string())?;

    let mut body = Vec::with_capacity(meta_str.len() + json_bytes.len() + 256);
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta_str}\r\n--{boundary}\r\nContent-Type: application/json\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(&json_bytes);
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

    let req = if let Some(fid) = existing_id {
        http.patch(format!(
            "https://www.googleapis.com/upload/drive/v3/files/{fid}?uploadType=multipart"
        ))
    } else {
        http.post("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart")
    };

    let res = req
        .bearer_auth(token)
        .header("Content-Type", format!("multipart/related; boundary={boundary}"))
        .body(body)
        .send()
        .await
        .map_err(|e| format!("Drive manifest upload failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("Drive manifest upload returned HTTP {}", res.status()));
    }
    Ok(())
}

async fn download_drive_file(
    http: &reqwest::Client,
    token: &str,
    file_id: &str,
    dest: &Path,
) -> Result<(), String> {
    let res = http
        .get(format!("https://www.googleapis.com/drive/v3/files/{file_id}?alt=media"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("Drive download failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("Drive download returned HTTP {}", res.status()));
    }
    if let Some(p) = dest.parent() {
        fs::create_dir_all(p).map_err(|e| e.to_string())?;
    }
    let tmp = dest.with_file_name(format!(
        ".{}.{}.part",
        dest.file_name().and_then(|name| name.to_str()).unwrap_or("cloud-backup"),
        Uuid::new_v4()
    ));
    let result = async {
        let mut output = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp)
            .map_err(|e| e.to_string())?;
        let mut response = res;
        while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
            output.write_all(&chunk).map_err(|e| e.to_string())?;
        }
        output.sync_all().map_err(|e| e.to_string())?;
        fs::rename(&tmp, dest).map_err(|e| e.to_string())
    }
    .await;
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn compute_signatures(manifest: &BackupManifest) -> (String, String, usize) {
    let mut media_keys: Vec<String> = Vec::new();
    for g in &manifest.gifs {
        if let Some(rel) = &g.archived_rel_path {
            media_keys.push(format!("{}:{}:{}", g.id, g.content_hash, rel));
        }
    }
    media_keys.sort();
    let local_media_files = media_keys.len();

    let mut media_hasher = Sha256::new();
    for k in &media_keys {
        media_hasher.update(k.as_bytes());
        media_hasher.update(b"\n");
    }
    let media_sig = hex::encode(media_hasher.finalize());

    let mut stable_manifest = manifest.clone();
    stable_manifest.exported_at.clear();
    let stable_bytes = serde_json::to_vec(&stable_manifest).unwrap_or_default();
    let manifest_sig = hex::encode(Sha256::digest(&stable_bytes));
    (media_sig, manifest_sig, local_media_files)
}

pub async fn sync_to_drive(
    db: &Database,
    app_data_dir: &Path,
    http: &reqwest::Client,
    force: bool,
) -> Result<CloudSyncResult, String> {
    let _sync_guard = DRIVE_SYNC_LOCK
        .get_or_init(|| tokio::sync::Mutex::new(()))
        .lock()
        .await;
    let result = sync_to_drive_locked(db, app_data_dir, http, force).await;
    if let Err(err) = &result {
        let mut session = load_session(app_data_dir);
        session.last_sync_error = Some(err.clone());
        let _ = save_session(app_data_dir, &session);
    }
    result
}

async fn sync_to_drive_locked(
    db: &Database,
    app_data_dir: &Path,
    http: &reqwest::Client,
    force: bool,
) -> Result<CloudSyncResult, String> {
    let mut session = load_session(app_data_dir);
    let token = match refresh_access_token(&session, http).await {
        Ok(t) => t,
        Err(err) => {
            session.last_sync_error = Some(err.clone());
            let _ = save_session(app_data_dir, &session);
            return Err(err);
        }
    };

    let manifest = backup::build_manifest(db, true)?;
    let total_items = manifest.gifs.len();
    let (media_sig, manifest_sig, local_media_files) = compute_signatures(&manifest);
    let local_media_unavailable = manifest
        .gifs
        .iter()
        .filter(|gif| gif.source_type == "local" && gif.archived_rel_path.is_none())
        .count();

    let remote_files = list_app_data_files(http, &token).await?;
    let remote_zip = remote_files.iter().find(|f| f.name == CLOUD_ZIP_NAME);
    let remote_manifest = remote_files.iter().find(|f| f.name == CLOUD_MANIFEST_NAME);

    if session.last_sync_at.is_none() && (remote_zip.is_some() || remote_manifest.is_some()) {
        return Err("An existing Google Drive backup was found. Restore it before syncing this installation to avoid replacing it.".into());
    }

    let need_zip = force
        || remote_zip.is_none()
        || session.last_media_sig.as_deref() != Some(media_sig.as_str());
    let need_manifest = force
        || need_zip
        || remote_manifest.is_none()
        || session.last_manifest_sig.as_deref() != Some(manifest_sig.as_str());

    if need_zip && local_media_unavailable > 0 && remote_zip.is_some() {
        return Err(format!(
            "Google Drive backup was preserved because {local_media_unavailable} local media files are unavailable. Restore or repair those files before syncing again."
        ));
    }

    let mut uploaded_zip = false;
    let mut uploaded_manifest = false;
    let mut archive_bytes = remote_zip.map(|f| f.size).unwrap_or(session.cloud_archive_bytes);

    if need_zip {
        let staging = app_data_dir.join("backups").join("mimora-cloud-staging.zip");
        backup::write_zip_backup(&manifest, &staging)?;
        let res = upload_resumable_file(
            http,
            &token,
            remote_zip.map(|f| f.id.as_str()),
            CLOUD_ZIP_NAME,
            "application/zip",
            &staging,
        )
        .await;
        let _ = fs::remove_file(&staging);
        archive_bytes = res?;
        uploaded_zip = true;
    }

    if need_manifest {
        let json_bytes = serde_json::to_vec(&manifest).map_err(|e| e.to_string())?;
        upload_json_file(
            http,
            &token,
            remote_manifest.map(|f| f.id.as_str()),
            CLOUD_MANIFEST_NAME,
            json_bytes,
        )
        .await?;
        uploaded_manifest = true;
    }

    let synced_at = Utc::now().to_rfc3339();
    session.last_sync_at = Some(synced_at.clone());
    session.last_sync_error = None;
    session.last_media_sig = Some(media_sig);
    session.last_manifest_sig = Some(manifest_sig);
    session.cloud_item_count = total_items;
    session.cloud_archive_bytes = archive_bytes;
    save_session(app_data_dir, &session)?;

    Ok(CloudSyncResult {
        uploaded_zip,
        uploaded_manifest,
        total_items,
        local_media_files,
        local_media_unavailable,
        synced_at,
    })
}

pub async fn restore_from_drive(
    db: &Database,
    app_data_dir: &Path,
    http: &reqwest::Client,
) -> Result<RestoreSummary, String> {
    let _sync_guard = DRIVE_SYNC_LOCK
        .get_or_init(|| tokio::sync::Mutex::new(()))
        .lock()
        .await;
    let session = load_session(app_data_dir);
    let token = refresh_access_token(&session, http).await?;
    let remote_files = list_app_data_files(http, &token).await?;

    let remote_zip = remote_files.iter().find(|f| f.name == CLOUD_ZIP_NAME);
    let remote_manifest = remote_files.iter().find(|f| f.name == CLOUD_MANIFEST_NAME);
    if remote_zip.is_none() && remote_manifest.is_none() {
        return Err("No Mimora backup was found in your Google Drive appDataFolder yet.".into());
    }

    let staging_dir = app_data_dir.join("backups").join("_cloud_restore");
    fs::create_dir_all(&staging_dir).map_err(|e| e.to_string())?;

    let mut zip_manifest: Option<BackupManifest> = None;
    if let Some(zf) = remote_zip {
        let zip_path = staging_dir.join(CLOUD_ZIP_NAME);
        download_drive_file(http, &token, &zf.id, &zip_path).await?;
        let extracted = backup::extract_zip_manifest(db, &zip_path);
        let _ = fs::remove_file(&zip_path);
        zip_manifest = Some(extracted?);
    }

    let mut cloud_manifest: Option<BackupManifest> = None;
    if let Some(mf) = remote_manifest {
        let mf_path = staging_dir.join(CLOUD_MANIFEST_NAME);
        download_drive_file(http, &token, &mf.id, &mf_path).await?;
        let raw = fs::read_to_string(&mf_path).map_err(|e| e.to_string())?;
        let _ = fs::remove_file(&mf_path);
        cloud_manifest = serde_json::from_str::<BackupManifest>(&raw).ok();
    }

    let final_manifest = match (zip_manifest, cloud_manifest) {
        (Some(zm), Some(mut cm)) if cm.exported_at > zm.exported_at => {
            let mut path_by_hash: HashMap<String, String> = HashMap::new();
            for g in &zm.gifs {
                if !g.local_path.trim().is_empty() && Path::new(&g.local_path).is_file() {
                    path_by_hash.insert(g.content_hash.clone(), g.local_path.clone());
                }
            }
            for g in &mut cm.gifs {
                if let Some(lp) = path_by_hash.get(&g.content_hash) {
                    g.local_path = lp.clone();
                }
            }
            cm
        }
        (Some(zm), _) => zm,
        (None, Some(cm)) => cm,
        (None, None) => return Err("Failed to parse Google Drive backup manifest.".into()),
    };

    let summary = backup::restore_manifest_into_db(db, &final_manifest)?;
    let mut session = load_session(app_data_dir);
    if session.last_sync_at.is_none() {
        session.last_sync_at = Some(Utc::now().to_rfc3339());
        session.last_sync_error = None;
        save_session(app_data_dir, &session)?;
    }
    Ok(summary)
}
