//! Client-side KLIPY API credential handling aligned with OWASP MASWE-0004.
//!
//! Security model and residual risks:
//! - Embedding plaintext literals via `option_env!()` puts the raw API key contiguously into the
//!   compiled executable's `.rdata` section, where `strings` and binary scanners find it trivially
//!   even after symbol stripping (`strip = true`).
//! - Release builds generate a per-build OS CSPRNG byte mask and slot permutation in `build.rs`,
//!   reconstructing the key transiently inside a `zeroize::Zeroizing<String>` buffer immediately
//!   before an outbound Rust `reqwest` call and wiping it from memory on drop.
//! - Remaining risk: Because Mimora makes direct client-originated HTTPS requests to `api.klipy.com`
//!   without a backend proxy server, this design only resists casual static extraction. A user or
//!   attacker with local machine access can still inspect process memory at runtime, attach a
//!   debugger, or capture TLS traffic via a local root CA. Do not assume client-side obfuscation
//!   provides cryptographic secrecy; enforce quotas, rate limits, and key rotation at KLIPY.

use zeroize::Zeroizing;

mod generated {
    include!(concat!(env!("OUT_DIR"), "/klipy_cred_gen.rs"));
}

/// Resolves the KLIPY API key strictly in backend memory:
/// 1. Runtime `MIMORA_KLIPY_API_KEY` environment variable (development & CI override)
/// 2. Build-time masked & scattered release credential (`build.rs`)
pub fn resolve_klipy_api_key() -> Option<Zeroizing<String>> {
    if let Ok(env_key) = std::env::var("MIMORA_KLIPY_API_KEY") {
        let trimmed = env_key.trim();
        if !trimmed.is_empty() {
            return Some(Zeroizing::new(trimmed.to_string()));
        }
    }
    generated::reconstruct_embedded_key()
}

/// Removes any active KLIPY key literal or `/api/v1/<token>/` path fragment before returning an
/// error to Tauri commands, frontend UI state, or log files.
pub fn redact_klipy_secrets(input: &str, active_key: Option<&str>) -> String {
    let mut sanitized = input.to_string();
    if let Some(key) = active_key.map(str::trim).filter(|k| !k.is_empty()) {
        sanitized = sanitized.replace(key, "[redacted]");
    }
    while let Some(prefix_idx) = sanitized.find("/api/v1/") {
        let token_start = prefix_idx + "/api/v1/".len();
        let rest = &sanitized[token_start..];
        let Some(slash_rel) = rest.find('/') else {
            break;
        };
        let token = &rest[..slash_rel];
        if token == "[redacted]" {
            break;
        }
        let token_end = token_start + slash_rel;
        sanitized.replace_range(token_start..token_end, "[redacted]");
    }
    sanitized
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redact_scrubs_exact_key_and_api_path_segments() {
        let fake_key = "klipy_test_secret_12345";
        let raw = format!(
            "error sending request for url (https://api.klipy.com/api/v1/{fake_key}/gifs/search?q=hi): timed out ({fake_key})"
        );
        let scrubbed = redact_klipy_secrets(&raw, Some(fake_key));
        assert!(!scrubbed.contains(fake_key));
        assert!(scrubbed.contains("/api/v1/[redacted]/gifs/search"));
    }

    #[test]
    fn redact_scrubs_unknown_token_in_v1_url() {
        let raw = "failed at https://api.klipy.com/api/v1/another-key-999/gifs/trending";
        let scrubbed = redact_klipy_secrets(raw, None);
        assert!(!scrubbed.contains("another-key-999"));
        assert!(scrubbed.contains("/api/v1/[redacted]/gifs/trending"));
    }
}
