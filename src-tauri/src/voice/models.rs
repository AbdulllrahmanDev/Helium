//! The speech models that can be downloaded, and which one stands in for a
//! model this computer is too slow for.

use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::Path;

pub(super) struct Model {
    pub id: &'static str,
    pub filename: &'static str,
    pub url: &'static str,
    pub approx_mb: f64,
    /// For files from lesser known uploaders, whose address names one revision.
    pub sha256: Option<&'static str>,
    /// Trained on Arabic speech, with English words inside it.
    pub arabic: bool,
    /// Has to be timed on this computer before dictation relies on it.
    pub heavy: bool,
    /// Smaller models that take over, best first.
    pub fallbacks: &'static [&'static str],
}

const BASE: Model = Model {
    id: "base",
    filename: "ggml-base-q5_1.bin",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin",
    approx_mb: 57.0,
    sha256: None,
    arabic: false,
    heavy: false,
    fallbacks: &[],
};

pub(super) const MODELS: [Model; 6] = [
    BASE,
    Model {
        id: "small",
        filename: "ggml-small-q5_1.bin",
        url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
        approx_mb: 181.0,
        fallbacks: &["base"],
        ..BASE
    },
    Model {
        id: "turbo",
        filename: "ggml-large-v3-turbo-q5_0.bin",
        url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
        approx_mb: 547.0,
        heavy: true,
        fallbacks: &["small", "base"],
        ..BASE
    },
    // From IbrahimAmin/code-switched-egyptian-arabic-whisper-small, Apache-2.0.
    Model {
        id: "small-egy",
        filename: "ggml-whisper-small-arabic-codeswitched.bin",
        url: "https://huggingface.co/whisper-free/whisper-small-arabic-codeswitched-ggml/resolve/7618ed5fd24ab45b16c1dac9c31644a65dd857ea/ggml-whisper-small-arabic-codeswitched.bin",
        approx_mb: 465.0,
        sha256: Some("c9df8ff788d592599730caba93a3ed90a3e0e7d412a1c192566c83fcc498bc39"),
        arabic: true,
        heavy: false,
        fallbacks: &["small", "base"],
    },
    // From Seif-Eldeen-Sameh/whisper-medium-arabic-codeswitched, Apache-2.0.
    Model {
        id: "medium-egy",
        filename: "ggml-whisper-medium-arabic-codeswitched.bin",
        url: "https://huggingface.co/whisper-free/whisper-medium-arabic-codeswitched-ggml/resolve/cec0a4881aa853cbacdd13898caf34d9f5ba47d6/ggml-whisper-medium-arabic-codeswitched.bin",
        approx_mb: 1463.0,
        sha256: Some("e28a805c0a1ac8199b776727d0500634c4b44b7fbafa0bae70d3dff53288cb04"),
        arabic: true,
        heavy: true,
        fallbacks: &["small-egy", "small", "base"],
    },
    // From oddadmix/whisper-large-v3-turbo-arabic-dialectal-v2, Apache-2.0.
    Model {
        id: "turbo-ar",
        filename: "ggml-whisper-large-v3-turbo-arabic-dialectal-v2-q5_0.bin",
        url: "https://huggingface.co/JoaoZaokk/whisper-large-v3-turbo-arabic-dialectal-v2-ggml/resolve/da87605d9107bd2145166ede51fe3d7a24b1beb0/ggml-whisper-large-v3-turbo-arabic-dialectal-v2-q5_0.bin",
        approx_mb: 547.0,
        sha256: Some("325b7dc691ac04174d91abbd58af74543236a146b87ea2f2f9ecfd9b260a9b6a"),
        arabic: true,
        heavy: true,
        fallbacks: &["medium-egy", "small-egy", "small", "base"],
    },
];

/// The model with this id; Base for anything unknown.
pub(super) fn model_spec(id: &str) -> &'static Model {
    const ALL: &[Model] = &MODELS;
    ALL.iter().find(|m| m.id == id.trim()).unwrap_or(&ALL[0])
}

pub(super) fn normalize_model_id(id: &str) -> &'static str {
    model_spec(id).id
}

/// Whether the downloaded file is the expected one. Reads all of it.
pub(super) fn check_file(path: &Path, sha256: &str) -> Result<(), String> {
    let read_error = |e: std::io::Error| format!("تعذرت قراءة ملف الموديل بعد التحميل: {e}");
    let mut file = std::fs::File::open(path).map_err(read_error)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 1024 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(read_error)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    if format!("{:x}", hasher.finalize()) == sha256 {
        Ok(())
    } else {
        Err("ملف الموديل وصل تالفًا أو مختلفًا عن المتوقع فتم حذفه — حاول التحميل مرة أخرى".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_model_is_found_by_its_id_and_unknown_ones_mean_base() {
        for model in &MODELS {
            assert_eq!(normalize_model_id(model.id), model.id);
            assert!(model.url.ends_with(model.filename));
            assert_eq!(MODELS.iter().filter(|m| m.filename == model.filename).count(), 1);
        }
        assert_eq!(normalize_model_id(" medium-egy "), "medium-egy");
        assert_eq!(normalize_model_id("medium"), "base");
        assert_eq!(normalize_model_id(""), "base");
    }

    #[test]
    fn fallbacks_exist_and_end_with_base() {
        for model in &MODELS {
            assert!(model.fallbacks.iter().all(|id| normalize_model_id(id) == *id && *id != model.id));
            assert!(model.id == "base" || model.fallbacks.last() == Some(&"base"));
        }
    }

    #[test]
    fn files_from_other_uploaders_are_pinned_and_checked() {
        for model in MODELS.iter().filter(|m| m.arabic) {
            assert!(!model.url.contains("/resolve/main/"));
            assert_eq!(model.sha256.map(str::len), Some(64));
        }
    }

    #[test]
    fn a_changed_file_is_refused() {
        let path = std::env::temp_dir().join(format!("helium-model-check-{}", std::process::id()));
        std::fs::write(&path, b"abc").unwrap();
        let abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assert!(check_file(&path, abc).is_ok());
        std::fs::write(&path, b"abd").unwrap();
        assert!(check_file(&path, abc).is_err());
        std::fs::remove_file(&path).unwrap();
        assert!(check_file(&path, abc).is_err());
    }
}
