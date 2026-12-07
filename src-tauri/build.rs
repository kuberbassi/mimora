use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use uuid::Uuid;

fn next_csprng_bytes(count: usize) -> Vec<u8> {
    let mut out = Vec::with_capacity(count);
    while out.len() < count {
        out.extend_from_slice(Uuid::new_v4().as_bytes());
    }
    out.truncate(count);
    out
}

fn generate_masked_secret_fn(
    env_name: &str,
    const_prefix: &str,
    fn_name: &str,
    has_flag_name: &str,
) -> String {
    println!("cargo:rerun-if-env-changed={env_name}");
    let raw = env::var(env_name).unwrap_or_default();
    let trimmed = raw.trim();

    if trimmed.is_empty() {
        return format!(
            r#"
#[allow(dead_code)]
pub const {has_flag_name}: bool = false;

pub fn {fn_name}() -> Option<zeroize::Zeroizing<String>> {{
    None
}}
"#
        );
    }

    let secret_bytes = trimmed.as_bytes();
    let n = secret_bytes.len();
    let mask = next_csprng_bytes(n);

    let mut perm: Vec<usize> = (0..n).collect();
    if n > 1 {
        let rand_swap = next_csprng_bytes(n * 4);
        for i in (1..n).rev() {
            let chunk = u32::from_le_bytes([
                rand_swap[(i - 1) * 4],
                rand_swap[(i - 1) * 4 + 1],
                rand_swap[(i - 1) * 4 + 2],
                rand_swap[(i - 1) * 4 + 3],
            ]) as usize;
            let j = chunk % (i + 1);
            perm.swap(i, j);
        }
    }

    let mut masked_slots = Vec::with_capacity(n);
    for (slot, &orig_idx) in perm.iter().enumerate() {
        masked_slots.push(secret_bytes[orig_idx] ^ mask[slot]);
    }

    let mask_lit = mask.iter().map(|b| format!("0x{b:02x}")).collect::<Vec<_>>().join(", ");
    let data_lit = masked_slots
        .iter()
        .map(|b| format!("0x{b:02x}"))
        .collect::<Vec<_>>()
        .join(", ");
    let perm_lit = perm.iter().map(|i| i.to_string()).collect::<Vec<_>>().join(", ");

    format!(
        r#"
#[allow(dead_code)]
pub const {has_flag_name}: bool = true;
const {const_prefix}_MASK_PAD: &[u8] = &[{mask_lit}];
const {const_prefix}_SCATTERED_DATA: &[u8] = &[{data_lit}];
const {const_prefix}_SLOT_ORIG_MAP: &[usize] = &[{perm_lit}];

pub fn {fn_name}() -> Option<zeroize::Zeroizing<String>> {{
    let len = {const_prefix}_SLOT_ORIG_MAP.len();
    if len == 0 || {const_prefix}_MASK_PAD.len() != len || {const_prefix}_SCATTERED_DATA.len() != len {{
        return None;
    }}
    let mut raw = zeroize::Zeroizing::new(vec![0u8; len]);
    for slot in 0..len {{
        let orig = {const_prefix}_SLOT_ORIG_MAP[slot];
        if orig >= len {{
            return None;
        }}
        raw[orig] = {const_prefix}_SCATTERED_DATA[slot] ^ {const_prefix}_MASK_PAD[slot];
    }}
    let bytes = std::mem::take(&mut *raw);
    String::from_utf8(bytes).ok().map(zeroize::Zeroizing::new)
}}
"#
    )
}

fn generate_klipy_cred_module(out_dir: &Path) {
    // OWASP MASWE-0004 release-time obfuscation:
    // Combine a fresh per-build OS CSPRNG byte mask with a shuffled slot mapping so no
    // contiguous plaintext byte sequence appears in `.rdata`.
    let code = generate_masked_secret_fn(
        "MIMORA_KLIPY_API_KEY",
        "KLIPY",
        "reconstruct_embedded_key",
        "HAS_BUILD_CREDENTIAL",
    );
    fs::write(out_dir.join("klipy_cred_gen.rs"), code)
        .expect("failed to write klipy_cred_gen.rs");
}

fn generate_google_cred_module(out_dir: &Path) {
    let mut code = generate_masked_secret_fn(
        "MIMORA_GOOGLE_CLIENT_ID",
        "GOOGLE_ID",
        "reconstruct_google_client_id",
        "HAS_GOOGLE_CLIENT_ID",
    );
    code.push_str(&generate_masked_secret_fn(
        "MIMORA_GOOGLE_CLIENT_SECRET",
        "GOOGLE_SECRET",
        "reconstruct_google_client_secret",
        "HAS_GOOGLE_CLIENT_SECRET",
    ));
    fs::write(out_dir.join("google_cred_gen.rs"), code)
        .expect("failed to write google_cred_gen.rs");
}

fn main() {
    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR missing"));
    generate_klipy_cred_module(&out_dir);
    generate_google_cred_module(&out_dir);
    tauri_build::build()
}
