//! GoMate's native keychain (an nshm): the refresh token lives in the
//! platform's credential store, never in a file, `localStorage` or NSH
//! storage:
//!
//! - iOS and macOS: Keychain generic password (`security-framework`)
//! - Windows: Credential Manager generic credential (`CredWriteW` / `CredReadW`)
//! - Android: Android Keystore-backed store (`android-native-keyring-store`)
//!
//! Access tokens stay in memory on the TypeScript side; only the refresh
//! token is kept here. `get` returns `null` for a missing key and `delete`
//! succeeds when the key is already gone.

use nsh_core::prelude::*;

use local_db::{ScanOptions, ScanRecord};

mod album;
mod local_db;
mod map;

/// Platform credential store used by GoMate's sign-in flow.
#[module]
pub struct SecureStore;

#[module]
impl SecureStore {
    /// Reads the secret stored under `key`; resolves with `null` when none is stored.
    pub async fn get(key: String) -> Result<Option<String>, String> {
        blocking(move || keychain::get(&key))
            .await
            .map_err(|err| format!("SecureStore: task failed ({err})"))?
    }

    /// Stores `value` under `key`, replacing any earlier value.
    pub async fn set(key: String, value: String) -> Result<(), String> {
        blocking(move || keychain::set(&key, &value))
            .await
            .map_err(|err| format!("SecureStore: task failed ({err})"))?
    }

    /// Removes the secret stored under `key`; removing a missing key succeeds.
    pub async fn delete(key: String) -> Result<(), String> {
        blocking(move || keychain::delete(&key))
            .await
            .map_err(|err| format!("SecureStore: task failed ({err})"))?
    }
}

/// System photo library access for poster images.
#[module]
pub struct PosterAlbum;

#[module]
impl PosterAlbum {
    /// Saves a PNG poster (a `data:image/png;base64,...` data URL) to the
    /// system photo library. Fails with a stable code prefix
    /// (`permission-denied`, `invalid-image`, `invalid-filename`, `save-failed`,
    /// `timeout`, `unsupported-platform`) followed by a readable reason.
    pub async fn save_image_to_album(data_url: String, file_name: String) -> Result<(), String> {
        blocking(move || album::save_image(&data_url, &file_name))
            .await
            .map_err(|err| format!("save-failed: task failed ({err})"))?
    }
}

/// Native map discovery and opening. Android returns a system geo chooser,
/// while iOS exposes only installed and explicitly supported map applications.
#[module]
pub struct MapLauncher;

#[module]
impl MapLauncher {
    /// Returns installed supported map providers. Android returns the system geo chooser entry.
    pub async fn available_maps() -> Result<Vec<String>, String> {
        map::available_maps()
    }

    /// Opens the selected provider URL and reports whether the platform accepted it.
    pub async fn open(provider: String, url: String) -> Result<bool, String> {
        map::open_map(provider, url)
    }
}

/// Per-user local cache database (SQLite) for the shared local-store layer.
/// One file per signed-in user under an app-private directory; it stores
/// ordered key/value records grouped by logical table (`namespace`) and keeps
/// no credentials.
#[module]
pub struct LocalDb;

#[module]
impl LocalDb {
    /// Opens `<dir>/<user_id>.sqlite`, creating it when needed and removing
    /// other users' database files from `dir`. `dir` must be app-private.
    pub async fn open(dir: String, user_id: String) -> Result<(), String> {
        run(move || local_db::open(&dir, &user_id)).await
    }

    /// Closes the database connection; the file stays for the next launch.
    pub async fn close() -> Result<(), String> {
        run(local_db::close).await
    }

    /// Reads the JSON text stored under `key` in `namespace`; `null` when absent.
    pub async fn get(namespace: String, key: String) -> Result<Option<String>, String> {
        run(move || local_db::get(&namespace, &key)).await
    }

    /// Stores `value` (a JSON document) under `key` in `namespace`.
    pub async fn put(namespace: String, key: String, value: String) -> Result<(), String> {
        run(move || local_db::put(&namespace, &key, &value)).await
    }

    /// Deletes `key` from `namespace`; deleting a missing key succeeds.
    pub async fn delete(namespace: String, key: String) -> Result<(), String> {
        run(move || local_db::delete(&namespace, &key)).await
    }

    /// Returns one page of records of `namespace` ordered by key (ascending
    /// unless `options.reverse`), filtered and limited by `options` (at most
    /// 500 without an explicit `limit`, capped at 50000).
    pub async fn scan(namespace: String, options: ScanOptions) -> Result<Vec<ScanRecord>, String> {
        run(move || local_db::scan(&namespace, &options)).await
    }

    /// Applies a JSON array of put/delete operations in one transaction.
    pub async fn batch(ops: String) -> Result<(), String> {
        run(move || local_db::batch(&ops)).await
    }

    /// Deletes every record of the current user's partition.
    pub async fn clear() -> Result<(), String> {
        run(local_db::clear).await
    }

    /// Closes the connection and deletes the current user's database file.
    pub async fn destroy() -> Result<(), String> {
        run(local_db::destroy).await
    }
}

async fn run<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    blocking(work)
        .await
        .map_err(|err| format!("LocalDb: task failed ({err})"))?
}

#[native_module("gomate-native")]
fn native(registry: &mut Registry) {
    registry.module::<SecureStore>();
    registry.module::<PosterAlbum>();
    registry.module::<MapLauncher>();
    registry.module::<LocalDb>();
}

/// Service name under which GoMate's secrets are grouped in the OS store.
pub const SERVICE: &str = "com.gomate.native";

/// Checks the key before it reaches a platform store: non-empty, at most 128
/// characters, no control characters. The key is an identifier, never a secret.
fn check_key(key: &str) -> Result<(), String> {
    if key.is_empty() {
        return Err("SecureStore: key is empty".to_string());
    }
    if key.len() > 128 {
        return Err("SecureStore: key is too long".to_string());
    }
    if key.chars().any(char::is_control) {
        return Err("SecureStore: key has control characters".to_string());
    }
    Ok(())
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
mod keychain {
    use super::check_key;
    use crate::SERVICE;
    use security_framework::passwords::{
        PasswordOptions, delete_generic_password, generic_password, set_generic_password,
    };

    /// `errSecItemNotFound`: no item matches the query.
    const ERR_SEC_ITEM_NOT_FOUND: i32 = -25300;

    pub fn get(key: &str) -> Result<Option<String>, String> {
        check_key(key)?;
        match generic_password(PasswordOptions::new_generic_password(SERVICE, key)) {
            Ok(bytes) => String::from_utf8(bytes)
                .map(Some)
                .map_err(|_| "SecureStore: stored value is not UTF-8".to_string()),
            Err(err) if err.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(None),
            Err(err) => Err(format!(
                "SecureStore: keychain read failed ({})",
                err.code()
            )),
        }
    }

    pub fn set(key: &str, value: &str) -> Result<(), String> {
        check_key(key)?;
        set_generic_password(SERVICE, key, value.as_bytes())
            .map_err(|err| format!("SecureStore: keychain write failed ({})", err.code()))
    }

    pub fn delete(key: &str) -> Result<(), String> {
        check_key(key)?;
        match delete_generic_password(SERVICE, key) {
            Ok(()) => Ok(()),
            Err(err) if err.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(()),
            Err(err) => Err(format!(
                "SecureStore: keychain delete failed ({})",
                err.code()
            )),
        }
    }
}

#[cfg(target_os = "windows")]
mod keychain {
    use super::check_key;
    use crate::SERVICE;
    use std::ptr::null_mut;
    use windows_sys::Win32::Foundation::{ERROR_NOT_FOUND, GetLastError};
    use windows_sys::Win32::Security::Credentials::{
        CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree,
        CredReadW, CredWriteW,
    };

    fn target_name(key: &str) -> Result<Vec<u16>, String> {
        check_key(key)?;
        let mut name: Vec<u16> = format!("{SERVICE}:{key}").encode_utf16().collect();
        if name.len() >= 2560 {
            return Err("SecureStore: key is too long".to_string());
        }
        name.push(0);
        Ok(name)
    }

    pub fn get(key: &str) -> Result<Option<String>, String> {
        let target = target_name(key)?;
        let mut credential: *mut CREDENTIALW = null_mut();
        // SAFETY: `target` is NUL-terminated and lives through the call; on
        // success Windows allocates `credential`, released with `CredFree`.
        let ok = unsafe {
            CredReadW(
                target.as_ptr(),
                CRED_TYPE_GENERIC,
                0,
                &mut credential as *mut *mut CREDENTIALW,
            )
        };
        if ok == 0 {
            // SAFETY: no arguments; reads the calling thread's last error.
            let code = unsafe { GetLastError() };
            if code == ERROR_NOT_FOUND {
                return Ok(None);
            }
            return Err(format!("SecureStore: credential read failed ({code})"));
        }
        if credential.is_null() {
            return Err("SecureStore: credential read returned no data".to_string());
        }
        // SAFETY: `credential` was allocated by `CredReadW` and is non-null.
        let blob = unsafe {
            let cred = &*credential;
            let blob = if cred.CredentialBlobSize == 0 || cred.CredentialBlob.is_null() {
                Vec::new()
            } else {
                std::slice::from_raw_parts(cred.CredentialBlob, cred.CredentialBlobSize as usize)
                    .to_vec()
            };
            CredFree(credential as *const _);
            blob
        };
        String::from_utf8(blob)
            .map(Some)
            .map_err(|_| "SecureStore: stored value is not UTF-8".to_string())
    }

    pub fn set(key: &str, value: &str) -> Result<(), String> {
        let mut target = target_name(key)?;
        let mut user: Vec<u16> = "gomate".encode_utf16().chain(std::iter::once(0)).collect();
        let mut blob = value.as_bytes().to_vec();
        let size =
            u32::try_from(blob.len()).map_err(|_| "SecureStore: value is too long".to_string())?;
        let credential = CREDENTIALW {
            Flags: 0,
            Type: CRED_TYPE_GENERIC,
            TargetName: target.as_mut_ptr(),
            Comment: null_mut(),
            LastWritten: Default::default(),
            CredentialBlobSize: size,
            CredentialBlob: blob.as_mut_ptr(),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            AttributeCount: 0,
            Attributes: null_mut(),
            TargetAlias: null_mut(),
            UserName: user.as_mut_ptr(),
        };
        // SAFETY: every pointer in `credential` points to a live local buffer
        // for the duration of the call; `CredWriteW` copies the data.
        let ok = unsafe { CredWriteW(&credential, 0) };
        if ok == 0 {
            // SAFETY: reads the calling thread's last error.
            let code = unsafe { GetLastError() };
            return Err(format!("SecureStore: credential write failed ({code})"));
        }
        Ok(())
    }

    pub fn delete(key: &str) -> Result<(), String> {
        let target = target_name(key)?;
        // SAFETY: `target` is NUL-terminated and lives through the call.
        let ok = unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) };
        if ok != 0 {
            return Ok(());
        }
        // SAFETY: reads the calling thread's last error.
        let code = unsafe { GetLastError() };
        if code == ERROR_NOT_FOUND {
            Ok(())
        } else {
            Err(format!("SecureStore: credential delete failed ({code})"))
        }
    }
}

#[cfg(target_os = "android")]
mod keychain {
    use super::check_key;
    use crate::SERVICE;
    use android_native_keyring_store::Store;
    use keyring_core::api::CredentialStoreApi;

    /// Opens the named store: reads and writes go through SharedPreferences,
    /// the encryption key through Android Keystore.
    fn open(key: &str) -> Result<keyring_core::Entry, String> {
        check_key(key)?;
        let store = Store::new()
            .map_err(|err| format!("SecureStore: Android keystore unavailable ({err})"))?;
        store
            .build(SERVICE, key, None)
            .map_err(|err| format!("SecureStore: Android credential unavailable ({err})"))
    }

    pub fn get(key: &str) -> Result<Option<String>, String> {
        let entry = open(key)?;
        match entry.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring_core::Error::NoEntry) => Ok(None),
            Err(err) => Err(format!("SecureStore: Android keystore read failed ({err})")),
        }
    }

    pub fn set(key: &str, value: &str) -> Result<(), String> {
        let entry = open(key)?;
        entry
            .set_password(value)
            .map_err(|err| format!("SecureStore: Android keystore write failed ({err})"))
    }

    pub fn delete(key: &str) -> Result<(), String> {
        let entry = open(key)?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring_core::Error::NoEntry) => Ok(()),
            Err(err) => Err(format!(
                "SecureStore: Android keystore delete failed ({err})"
            )),
        }
    }
}

#[cfg(not(any(
    target_os = "macos",
    target_os = "ios",
    target_os = "windows",
    target_os = "android"
)))]
mod keychain {
    use super::check_key;

    pub fn get(key: &str) -> Result<Option<String>, String> {
        check_key(key)?;
        Err("SecureStore: no OS credential store on this platform".to_string())
    }

    pub fn set(key: &str, value: &str) -> Result<(), String> {
        check_key(key)?;
        let _ = value;
        Err("SecureStore: no OS credential store on this platform".to_string())
    }

    pub fn delete(key: &str) -> Result<(), String> {
        check_key(key)?;
        Err("SecureStore: no OS credential store on this platform".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_are_checked_before_reaching_the_store() {
        assert!(check_key("").is_err());
        assert!(check_key("refresh_token").is_ok());
        assert!(check_key(&"k".repeat(129)).is_err());
        assert!(check_key("bad\nkey").is_err());
    }

    #[cfg(any(target_os = "macos", target_os = "ios"))]
    #[test]
    fn keychain_roundtrip_missing_and_idempotent_delete() {
        // A per-run account so parallel runs or earlier failures never collide.
        let key = format!(
            "gomate-native-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        );
        assert_eq!(keychain::get(&key).unwrap(), None);
        keychain::set(&key, "first").unwrap();
        assert_eq!(keychain::get(&key).unwrap().as_deref(), Some("first"));
        keychain::set(&key, "second ✓").unwrap();
        assert_eq!(keychain::get(&key).unwrap().as_deref(), Some("second ✓"));
        keychain::delete(&key).unwrap();
        assert_eq!(keychain::get(&key).unwrap(), None);
        // Deleting again is not an error.
        keychain::delete(&key).unwrap();
    }
}
