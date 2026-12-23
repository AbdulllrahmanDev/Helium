//! Loading and saving of the small JSON files that hold user data.
//!
//! A file that can't be read or parsed must never be mistaken for an empty
//! one: the next save would replace the user's data with nothing.

use serde::{de::DeserializeOwned, Serialize};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

fn corrupt_copy_path(path: &Path) -> PathBuf {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("store.json");
    path.with_file_name(format!("{name}.corrupt-{}", crate::utils::get_now_ms()))
}

/// Reads a store. A missing file is an empty store. A damaged file is moved
/// aside first, so its contents survive the next save. Any other failure is
/// returned, and the caller must not write.
pub fn load<T: DeserializeOwned + Default>(path: &Path) -> Result<T, String> {
    let raw = match std::fs::read(path) {
        Ok(raw) => raw,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(T::default()),
        Err(e) => return Err(format!("Could not read {}: {e}", path.display())),
    };
    let json = raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&raw);
    match serde_json::from_slice(json) {
        Ok(store) => Ok(store),
        Err(parse_err) => {
            let backup = corrupt_copy_path(path);
            std::fs::rename(path, &backup).map_err(|e| {
                format!(
                    "{} is damaged ({parse_err}) and could not be set aside: {e}",
                    path.display()
                )
            })?;
            crate::diagnostics::record(
                "store_corrupt",
                &format!("kept={} error={parse_err}", backup.display()),
            );
            Ok(T::default())
        }
    }
}

/// Atomically replaces a store.
pub fn save<T: Serialize + ?Sized>(path: &Path, data: &T) -> Result<(), String> {
    let json = serde_json::to_vec_pretty(data).map_err(|e| e.to_string())?;
    crate::utils::atomic_write_file(path, &json)?;
    crate::diagnostics::rotate_auto_backup(path);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            static NEXT: AtomicU32 = AtomicU32::new(0);
            let dir = std::env::temp_dir().join(format!(
                "helium-json-store-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn missing_file_is_an_empty_store() {
        let dir = TempDir::new();
        assert_eq!(load::<Vec<u32>>(&dir.0.join("none.json")), Ok(vec![]));
    }

    #[test]
    fn round_trips_and_accepts_a_bom() {
        let dir = TempDir::new();
        let path = dir.0.join("store.json");
        save(&path, &vec![1u32, 2, 3]).unwrap();
        assert_eq!(load::<Vec<u32>>(&path), Ok(vec![1, 2, 3]));

        std::fs::write(&path, "\u{feff}[4]").unwrap();
        assert_eq!(load::<Vec<u32>>(&path), Ok(vec![4]));
    }

    #[test]
    fn damaged_file_is_kept_when_the_store_is_saved_again() {
        let dir = TempDir::new();
        let path = dir.0.join("store.json");
        std::fs::write(&path, "[1, 2, ").unwrap();

        assert_eq!(load::<Vec<u32>>(&path), Ok(vec![]));
        save(&path, &vec![9u32]).unwrap();

        let kept = std::fs::read_dir(&dir.0)
            .unwrap()
            .flatten()
            .find(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("store.json.corrupt-")
            })
            .expect("damaged file should be kept");
        assert_eq!(std::fs::read_to_string(kept.path()).unwrap(), "[1, 2, ");
    }

    #[test]
    fn unreadable_path_is_an_error_not_an_empty_store() {
        let dir = TempDir::new();
        assert!(load::<Vec<u32>>(&dir.0).is_err());
    }
}
