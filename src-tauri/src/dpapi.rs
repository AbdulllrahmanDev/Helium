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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_sensitive_setting_keys() {
        assert!(is_sensitive_setting_key("zenith-translator-api-key"));
        assert!(is_sensitive_setting_key("zenith-translator-groq-api-key"));
        assert!(is_sensitive_setting_key("zenith-telegram-bot-token"));
        assert!(is_sensitive_setting_key("zenith-webhook-secret"));
        assert!(!is_sensitive_setting_key("zenith-dock-mode"));
        assert!(!is_sensitive_setting_key("zenith-excluded-apps"));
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
            "zenith-translator-openai-api-key".to_string(),
            serde_json::json!("sk-openai-xyz"),
        );
        map.insert(
            "zenith-dock-mode".to_string(),
            serde_json::json!("smart"),
        );

        let mut on_disk = encrypt_sensitive_settings(&map);
        let stored_key = on_disk["zenith-translator-openai-api-key"]
            .as_str()
            .unwrap();
        assert!(stored_key.starts_with(DPAPI_PREFIX));
        assert_eq!(on_disk["zenith-dock-mode"], serde_json::json!("smart"));

        decrypt_sensitive_settings(&mut on_disk);
        assert_eq!(
            on_disk["zenith-translator-openai-api-key"],
            serde_json::json!("sk-openai-xyz")
        );
    }
}
