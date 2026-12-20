use base64::{engine::general_purpose::STANDARD, Engine as _};
use std::collections::HashMap;

const DPAPI_PREFIX: &str = "dpapi:v1:";

/// Returns true for setting keys that hold API keys, bot tokens, or secrets
/// which must be encrypted at rest on disk via Windows DPAPI.
pub fn is_sensitive_setting_key(key: &str) -> bool {
    let lower = key.to_ascii_lowercase();
    lower.ends_with("-api-key")
        || lower.ends_with("-bot-token")
        || lower.ends_with("-secret")
        || lower.ends_with("-token")
}

/// Encrypts a plaintext secret for the current Windows user account using DPAPI.
/// Empty strings and already-protected values are returned unchanged.
pub fn protect_secret(plaintext: &str) -> Result<String, String> {
    if plaintext.is_empty() || plaintext.starts_with(DPAPI_PREFIX) {
        return Ok(plaintext.to_string());
    }

    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let mut data = plaintext.as_bytes().to_vec();
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_mut_ptr(),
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

        let encrypted = if out_blob.pbData.is_null() || out_blob.cbData == 0 {
            Vec::new()
        } else {
            std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize).to_vec()
        };
        if !out_blob.pbData.is_null() {
            let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut core::ffi::c_void)));
        }
        Ok(format!("{DPAPI_PREFIX}{}", STANDARD.encode(encrypted)))
    }
}

/// Decrypts a DPAPI-protected secret, or passes through legacy plaintext values unchanged.
pub fn unprotect_secret(stored: &str) -> Result<String, String> {
    let Some(encoded) = stored.strip_prefix(DPAPI_PREFIX) else {
        return Ok(stored.to_string());
    };

    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let mut cipher = STANDARD
        .decode(encoded)
        .map_err(|e| format!("Invalid DPAPI base64 payload: {e}"))?;
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: cipher.len() as u32,
        pbData: cipher.as_mut_ptr(),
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

        let plain_bytes = if out_blob.pbData.is_null() || out_blob.cbData == 0 {
            Vec::new()
        } else {
            std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize).to_vec()
        };
        if !out_blob.pbData.is_null() {
            let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut core::ffi::c_void)));
        }
        String::from_utf8(plain_bytes).map_err(|e| format!("DPAPI UTF-8 decode failed: {e}"))
    }
}

/// Returns a copy of `settings` with sensitive string values encrypted via DPAPI.
pub fn encrypt_sensitive_settings(
    settings: &HashMap<String, serde_json::Value>,
) -> HashMap<String, serde_json::Value> {
    let mut out = settings.clone();
    for (key, value) in out.iter_mut() {
        if !is_sensitive_setting_key(key) {
            continue;
        }
        if let serde_json::Value::String(s) = value {
            if !s.is_empty() {
                if let Ok(protected) = protect_secret(s) {
                    *s = protected;
                }
            }
        }
    }
    out
}

/// Decrypts any DPAPI-protected string values in `settings` in-place.
pub fn decrypt_sensitive_settings(settings: &mut HashMap<String, serde_json::Value>) {
    for value in settings.values_mut() {
        if let serde_json::Value::String(s) = value {
            if s.starts_with(DPAPI_PREFIX) {
                if let Ok(plain) = unprotect_secret(s) {
                    *s = plain;
                }
            }
        }
    }
}

pub fn random_hex(num_bytes: usize) -> String {
    use windows::Win32::Security::Cryptography::{BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG};
    let mut buf = vec![0u8; num_bytes];
    if !buf.is_empty() {
        let status = unsafe {
            BCryptGenRandom(None, &mut buf, BCRYPT_USE_SYSTEM_PREFERRED_RNG)
        };
        if status.is_err() {
            panic!("BCryptGenRandom failed: {:?}", status);
        }
    }
    let mut out = String::with_capacity(num_bytes * 2);
    for b in buf {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_sensitive_setting_keys() {
        assert!(is_sensitive_setting_key("helium-translator-api-key"));
        assert!(is_sensitive_setting_key("helium-translator-groq-api-key"));
        assert!(is_sensitive_setting_key("helium-telegram-bot-token"));
        assert!(is_sensitive_setting_key("helium-webhook-secret"));
        assert!(!is_sensitive_setting_key("helium-dock-mode"));
        assert!(!is_sensitive_setting_key("helium-excluded-apps"));
    }

    #[test]
    fn round_trips_dpapi_secret_and_passes_through_plaintext() {
        assert_eq!(unprotect_secret("legacy-plain-key").unwrap(), "legacy-plain-key");
        assert_eq!(protect_secret("").unwrap(), "");

        let secret = "sk-test-12345-secret-value";
        let protected = protect_secret(secret).expect("DPAPI encrypt should succeed");
        assert!(protected.starts_with(DPAPI_PREFIX));
        assert_ne!(protected, secret);
        assert_eq!(protect_secret(&protected).unwrap(), protected);
        assert_eq!(unprotect_secret(&protected).unwrap(), secret);
    }

    #[test]
    fn encrypts_and_decrypts_only_sensitive_keys_in_map() {
        let mut map = HashMap::new();
        map.insert(
            "helium-translator-openai-api-key".to_string(),
            serde_json::json!("sk-openai-xyz"),
        );
        map.insert(
            "helium-dock-mode".to_string(),
            serde_json::json!("smart"),
        );

        let mut on_disk = encrypt_sensitive_settings(&map);
        let stored_key = on_disk["helium-translator-openai-api-key"]
            .as_str()
            .unwrap();
        assert!(stored_key.starts_with(DPAPI_PREFIX));
        assert_eq!(on_disk["helium-dock-mode"], serde_json::json!("smart"));

        decrypt_sensitive_settings(&mut on_disk);
        assert_eq!(
            on_disk["helium-translator-openai-api-key"],
            serde_json::json!("sk-openai-xyz")
        );
    }

    #[test]
    fn random_hex_and_constant_time_eq_work() {
        let a = random_hex(16);
        let b = random_hex(16);
        assert_eq!(a.len(), 32);
        assert_eq!(b.len(), 32);
        assert_ne!(a, b);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));

        assert!(constant_time_eq(b"secret-token", b"secret-token"));
        assert!(!constant_time_eq(b"secret-token", b"secret-tokeN"));
        assert!(!constant_time_eq(b"short", b"longer"));
    }
}
