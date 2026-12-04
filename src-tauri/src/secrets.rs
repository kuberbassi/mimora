//! Windows DPAPI secret protection at rest with transparent legacy plaintext migration.

const DPAPI_PREFIX: &str = "dpapi:";

#[cfg(windows)]
mod imp {
    use super::DPAPI_PREFIX;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    pub fn protect(plain: &str) -> String {
        if plain.is_empty() {
            return String::new();
        }
        let mut raw = plain.as_bytes().to_vec();
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: raw.len() as u32,
            pbData: raw.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB::default();
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                windows::core::PCWSTR::null(),
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok.is_err() || out_blob.pbData.is_null() {
            return plain.to_string();
        }
        let encrypted = unsafe {
            let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
            let copy = slice.to_vec();
            let _ = LocalFree(Some(HLOCAL(out_blob.pbData as _)));
            copy
        };
        format!("{DPAPI_PREFIX}{}", hex::encode(encrypted))
    }

    pub fn unprotect(stored: &str) -> String {
        let Some(hex_body) = stored.strip_prefix(DPAPI_PREFIX) else {
            return stored.to_string();
        };
        let Ok(mut cipher) = hex::decode(hex_body) else {
            return String::new();
        };
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: cipher.len() as u32,
            pbData: cipher.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB::default();
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok.is_err() || out_blob.pbData.is_null() {
            return String::new();
        }
        let plain_bytes = unsafe {
            let slice = std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize);
            let copy = slice.to_vec();
            let _ = LocalFree(Some(HLOCAL(out_blob.pbData as _)));
            copy
        };
        String::from_utf8(plain_bytes).unwrap_or_default()
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn protect(plain: &str) -> String {
        plain.to_string()
    }
    pub fn unprotect(stored: &str) -> String {
        stored.to_string()
    }
}

pub use imp::{protect, unprotect};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpapi_roundtrip_and_plaintext_compat() {
        assert_eq!(protect(""), "");
        assert_eq!(unprotect("plain-legacy-key"), "plain-legacy-key");

        let enc = protect("secret-klipy-api-key-123");
        if cfg!(windows) {
            assert!(enc.starts_with(DPAPI_PREFIX));
            assert!(!enc.contains("secret-klipy-api-key-123"));
        }
        assert_eq!(unprotect(&enc), "secret-klipy-api-key-123");
    }
}
