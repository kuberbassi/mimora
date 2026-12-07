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

fn generate_klipy_cred_module(out_dir: &Path) {
    println!("cargo:rerun-if-env-changed=MIMORA_KLIPY_API_KEY");
    let raw = env::var("MIMORA_KLIPY_API_KEY").unwrap_or_default();
    let trimmed = raw.trim();
    let dest = out_dir.join("klipy_cred_gen.rs");

    if trimmed.is_empty() {
        let code = r#"
#[allow(dead_code)]
pub const HAS_BUILD_CREDENTIAL: bool = false;

pub fn reconstruct_embedded_key() -> Option<zeroize::Zeroizing<String>> {
    None
}
"#;
        fs::write(&dest, code).expect("failed to write empty klipy_cred_gen.rs");
        return;
    }

    // OWASP MASWE-0004 release-time obfuscation:
    // Combine a fresh per-build OS CSPRNG byte mask with a shuffled slot mapping so no
    // contiguous plaintext byte sequence of MIMORA_KLIPY_API_KEY appears in `.rdata`.
    // This defends against static inspection (`strings`, binary scanners); it is explicitly
    // deobfuscation rather than cryptographic secrecy.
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

    let code = format!(
        r#"
#[allow(dead_code)]
pub const HAS_BUILD_CREDENTIAL: bool = true;
const KLIPY_MASK_PAD: &[u8] = &[{mask_lit}];
const KLIPY_SCATTERED_DATA: &[u8] = &[{data_lit}];
const KLIPY_SLOT_ORIG_MAP: &[usize] = &[{perm_lit}];

pub fn reconstruct_embedded_key() -> Option<zeroize::Zeroizing<String>> {{
    let len = KLIPY_SLOT_ORIG_MAP.len();
    if len == 0 || KLIPY_MASK_PAD.len() != len || KLIPY_SCATTERED_DATA.len() != len {{
        return None;
    }}
    let mut raw = zeroize::Zeroizing::new(vec![0u8; len]);
    for slot in 0..len {{
        let orig = KLIPY_SLOT_ORIG_MAP[slot];
        if orig >= len {{
            return None;
        }}
        raw[orig] = KLIPY_SCATTERED_DATA[slot] ^ KLIPY_MASK_PAD[slot];
    }}
    let bytes = std::mem::take(&mut *raw);
    String::from_utf8(bytes).ok().map(zeroize::Zeroizing::new)
}}
"#
    );

    fs::write(&dest, code).expect("failed to write klipy_cred_gen.rs");
}

fn main() {
    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR missing"));
    generate_klipy_cred_module(&out_dir);
    tauri_build::build()
}
