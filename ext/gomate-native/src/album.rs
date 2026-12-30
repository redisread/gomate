//! Saves poster PNGs to the system photo library:
//!
//! - iOS: Photos framework, add-only authorization (`PHPhotoLibrary`) and
//!   `PHAssetCreationRequest`
//! - Android: MediaStore (`ContentResolver.insert` into
//!   `MediaStore.Images.Media.EXTERNAL_CONTENT_URI`, `Pictures/GoMate`),
//!   which needs no permission on Android 10 (API 29) and newer
//!
//! Errors carry a stable code prefix
//! (`permission-denied`, `invalid-image`, `invalid-filename`, `save-failed`,
//! `timeout`, `unsupported-platform`) that the TypeScript host maps to
//! readable messages.

use base64::Engine as _;

/// Largest poster PNG accepted (decoded bytes). NSH's `fs.writeFile` limit is
/// 8 MiB; posters are expected to be a few hundred KiB.
pub(crate) const MAX_DECODED_BYTES: usize = 32 * 1024 * 1024;

const DATA_URL_PREFIX: &str = "data:image/png;base64,";
const PNG_SIGNATURE: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
const FALLBACK_FILE_NAME: &str = "gomate-poster.png";
const MAX_FILE_NAME_LEN: usize = 120;

/// Decodes a `data:image/png;base64,...` poster and saves it to the photo
/// library under `file_name`.
pub(crate) fn save_image(data_url: &str, file_name: &str) -> Result<(), String> {
    let bytes = decode_png_data_url(data_url)?;
    let file_name = sanitize_file_name(file_name);
    #[cfg(target_os = "ios")]
    {
        ios::save(&bytes, &file_name)
    }
    #[cfg(target_os = "android")]
    {
        android::save(&bytes, &file_name)
    }
    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    {
        let _ = (bytes, file_name);
        Err(
            "unsupported-platform: saving to the photo library is only available on iOS and Android"
                .to_string(),
        )
    }
}

/// Validates and decodes a PNG data URL. Only `data:image/png;base64,` is
/// accepted; the decoded bytes must carry the PNG signature and an IHDR chunk.
pub(crate) fn decode_png_data_url(data_url: &str) -> Result<Vec<u8>, String> {
    let encoded = data_url
        .strip_prefix(DATA_URL_PREFIX)
        .ok_or_else(|| "invalid-image: expected a PNG data URL".to_string())?;
    if encoded.is_empty() {
        return Err("invalid-image: the data URL is empty".to_string());
    }
    // Base64 expands 3 bytes into 4 characters; check before allocating.
    let max_encoded = MAX_DECODED_BYTES.div_ceil(3) * 4 + 8;
    if encoded.len() > max_encoded {
        return Err("invalid-image: the image is too large".to_string());
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|_| "invalid-image: the data URL is not valid base64".to_string())?;
    if bytes.is_empty() || bytes.len() > MAX_DECODED_BYTES {
        return Err("invalid-image: the image is empty or too large".to_string());
    }
    if !bytes.starts_with(PNG_SIGNATURE) || bytes.len() < 33 || &bytes[12..16] != b"IHDR" {
        return Err("invalid-image: the data URL is not a PNG image".to_string());
    }
    Ok(bytes)
}

/// Keeps only the last path component, ASCII letters/digits, `.`, `_` and
/// `-`; appends `.png` when missing and falls back to `gomate-poster.png`.
pub(crate) fn sanitize_file_name(file_name: &str) -> String {
    let base = file_name.rsplit(['/', '\\']).next().unwrap_or("");
    let mapped: String = base
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '-') {
                ch
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = mapped.trim_matches(['.', '-', '_']);
    if trimmed.is_empty() {
        return FALLBACK_FILE_NAME.to_string();
    }
    let mut name = trimmed.to_string();
    if !name.to_ascii_lowercase().ends_with(".png") {
        name.push_str(".png");
    }
    if name.len() > MAX_FILE_NAME_LEN {
        let stem_limit = MAX_FILE_NAME_LEN - 4;
        let stem = &name[..name.len() - 4];
        let mut truncated = stem[..stem.len().min(stem_limit)]
            .trim_end_matches(['.', '-', '_'])
            .to_string();
        if truncated.is_empty() {
            return FALLBACK_FILE_NAME.to_string();
        }
        truncated.push_str(".png");
        name = truncated;
    }
    name
}

#[cfg(target_os = "ios")]
mod ios {
    use block2::RcBlock;
    use dispatch2::DispatchQueue;
    use objc2::rc::autoreleasepool;
    use objc2_foundation::{NSData, NSError, NSString};
    use objc2_photos::{
        PHAccessLevel, PHAssetCreationRequest, PHAssetResourceCreationOptions, PHAssetResourceType,
        PHAuthorizationStatus, PHPhotoLibrary,
    };
    use std::sync::mpsc;
    use std::time::Duration;

    /// How long to wait for the system permission prompt or the save.
    const TIMEOUT: Duration = Duration::from_secs(180);

    pub(super) fn save(bytes: &[u8], file_name: &str) -> Result<(), String> {
        ensure_add_access()?;
        let bytes = bytes.to_vec();
        let file_name = file_name.to_string();
        autoreleasepool(|_| perform_save(&bytes, &file_name))
    }

    /// Asks for add-only Photos access when the status is not determined.
    /// The permission prompt is system UI: ask for it on the main queue.
    fn ensure_add_access() -> Result<(), String> {
        let (tx, rx) = mpsc::channel::<PHAuthorizationStatus>();
        DispatchQueue::main().exec_async(move || {
            // SAFETY: Photos' documented class method, callable from any thread.
            let status = unsafe {
                PHPhotoLibrary::authorizationStatusForAccessLevel(PHAccessLevel::AddOnly)
            };
            if status != PHAuthorizationStatus::NotDetermined {
                let _ = tx.send(status);
                return;
            }
            let handler = RcBlock::new(move |status: PHAuthorizationStatus| {
                let _ = tx.send(status);
            });
            // SAFETY: Photos' documented class method; the handler is copied by
            // Photos and called once on one of its queues.
            unsafe {
                PHPhotoLibrary::requestAuthorizationForAccessLevel_handler(
                    PHAccessLevel::AddOnly,
                    &*handler,
                );
            }
        });
        let status = rx
            .recv_timeout(TIMEOUT)
            .map_err(|_| "timeout: timed out waiting for photo library permission".to_string())?;
        match status {
            PHAuthorizationStatus::Authorized | PHAuthorizationStatus::Limited => Ok(()),
            PHAuthorizationStatus::Denied | PHAuthorizationStatus::Restricted => {
                Err("permission-denied: photo library access was denied".to_string())
            }
            _ => Err("permission-denied: photo library access was not granted".to_string()),
        }
    }

    fn perform_save(bytes: &[u8], file_name: &str) -> Result<(), String> {
        let bytes = bytes.to_vec();
        let file_name = file_name.to_string();
        let change: RcBlock<dyn Fn()> = RcBlock::new(move || {
            let data = NSData::with_bytes(&bytes);
            // SAFETY: Photos' documented initializer and setter; the options
            // object is only used inside this change block.
            let options = unsafe { PHAssetResourceCreationOptions::new() };
            // SAFETY: the string and options object stay alive for the call,
            // which copies the filename.
            unsafe { options.setOriginalFilename(Some(&NSString::from_str(&file_name))) };
            // SAFETY: Photos' documented class methods, on the calling thread.
            let request = unsafe { PHAssetCreationRequest::creationRequestForAsset() };
            // SAFETY: `data` and `options` are valid for the duration of the
            // call, which copies the resource's data.
            unsafe {
                request.addResourceWithType_data_options(
                    PHAssetResourceType::Photo,
                    &data,
                    Some(&options),
                );
            }
        });
        // SAFETY: Photos' documented class method, callable from any thread.
        let library = unsafe { PHPhotoLibrary::sharedPhotoLibrary() };
        let block = RcBlock::as_ptr(&change);
        // SAFETY: `change` is a valid block for the duration of the synchronous
        // call; Photos copies it while running.
        match unsafe { library.performChangesAndWait_error(block) } {
            Ok(()) => Ok(()),
            Err(error) => Err(format!("save-failed: {}", describe_error(&error))),
        }
    }

    fn describe_error(error: &NSError) -> String {
        let description = error.localizedDescription().to_string();
        if description.is_empty() {
            "the photo library rejected the image".to_string()
        } else {
            description
        }
    }
}

#[cfg(target_os = "android")]
mod android {
    use nsh::jni::{
        JNIEnv,
        errors::Error as JniError,
        objects::{JObject, JValue},
    };

    const MIN_SDK: i32 = 29;

    pub(super) fn save(bytes: &[u8], file_name: &str) -> Result<(), String> {
        match nsh::with_env(|env| Ok(save_in_env(env, bytes, file_name))) {
            Ok(result) => result,
            Err(error) => Err(map_jni_error(error)),
        }
    }

    /// The application `Context`.
    fn context() -> JObject<'static> {
        // SAFETY: NSH sets the process's application context, a global
        // reference it never deletes, before an app's or a module's code runs.
        unsafe { JObject::from_raw(ndk_context::android_context().context().cast()) }
    }

    fn map_jni_error(error: JniError) -> String {
        let text = error.to_string();
        let lower = text.to_ascii_lowercase();
        if lower.contains("securityexception") || lower.contains("permission") {
            format!("permission-denied: {text}")
        } else {
            format!("save-failed: {text}")
        }
    }

    fn jni_failed(error: JniError) -> String {
        map_jni_error(error)
    }

    fn save_in_env(env: &mut JNIEnv<'_>, bytes: &[u8], file_name: &str) -> Result<(), String> {
        let sdk = env
            .get_static_field("android/os/Build$VERSION", "SDK_INT", "I")
            .and_then(|value| value.i())
            .map_err(jni_failed)?;
        if sdk < MIN_SDK {
            let permission: JObject = env
                .new_string("android.permission.WRITE_EXTERNAL_STORAGE")
                .map_err(jni_failed)?
                .into();
            let context = context();
            let granted = env
                .call_method(
                    &context,
                    "checkSelfPermission",
                    "(Ljava/lang/String;)I",
                    &[JValue::Object(&permission)],
                )
                .and_then(|value| value.i())
                .map_err(jni_failed)?;
            if granted != 0 {
                return Err(
                    "permission-denied: storage permission is required to save to the gallery on Android 9 and older"
                        .to_string(),
                );
            }
            return Err(
                "unsupported-platform: saving to the gallery requires Android 10 or newer"
                    .to_string(),
            );
        }
        let context = context();
        let resolver = env
            .call_method(
                &context,
                "getContentResolver",
                "()Landroid/content/ContentResolver;",
                &[],
            )
            .and_then(|value| value.l())
            .map_err(jni_failed)?;
        let values = env
            .new_object("android/content/ContentValues", "()V", &[])
            .map_err(jni_failed)?;
        put_string(env, &values, "DISPLAY_NAME", file_name)?;
        put_string(env, &values, "MIME_TYPE", "image/png")?;
        put_string(env, &values, "RELATIVE_PATH", "Pictures/GoMate")?;
        let collection = env
            .get_static_field(
                "android/provider/MediaStore$Images$Media",
                "EXTERNAL_CONTENT_URI",
                "Landroid/net/Uri;",
            )
            .and_then(|value| value.l())
            .map_err(jni_failed)?;
        let uri = env
            .call_method(
                &resolver,
                "insert",
                "(Landroid/net/Uri;Landroid/content/ContentValues;)Landroid/net/Uri;",
                &[JValue::Object(&collection), JValue::Object(&values)],
            )
            .and_then(|value| value.l())
            .map_err(jni_failed)?;
        if uri.is_null() {
            return Err("save-failed: the gallery refused the image".to_string());
        }
        let array = env.byte_array_from_slice(bytes).map_err(jni_failed)?;
        let bytes_obj: JObject = array.into();
        if let Err(error) = write_stream(env, &resolver, &uri, &bytes_obj) {
            delete_row(env, &resolver, &uri);
            return Err(error);
        }
        Ok(())
    }

    fn put_string(
        env: &mut JNIEnv<'_>,
        values: &JObject<'_>,
        key: &str,
        value: &str,
    ) -> Result<(), String> {
        let key: JObject = env.new_string(key).map_err(jni_failed)?.into();
        let value: JObject = env.new_string(value).map_err(jni_failed)?.into();
        env.call_method(
            values,
            "put",
            "(Ljava/lang/String;Ljava/lang/String;)V",
            &[JValue::Object(&key), JValue::Object(&value)],
        )
        .map_err(jni_failed)?;
        Ok(())
    }

    fn write_stream(
        env: &mut JNIEnv<'_>,
        resolver: &JObject<'_>,
        uri: &JObject<'_>,
        bytes: &JObject<'_>,
    ) -> Result<(), String> {
        let stream = env
            .call_method(
                resolver,
                "openOutputStream",
                "(Landroid/net/Uri;)Ljava/io/OutputStream;",
                &[JValue::Object(uri)],
            )
            .and_then(|value| value.l())
            .map_err(jni_failed)?;
        if stream.is_null() {
            return Err("save-failed: cannot open the gallery file".to_string());
        }
        let written = env.call_method(&stream, "write", "([B)V", &[JValue::Object(bytes)]);
        if let Err(error) = written {
            // Clear a pending Java exception so closing and cleanup can run;
            // `with_env` would clear it only after returning.
            let _ = env.exception_clear();
            let _ = env.call_method(&stream, "close", "()V", &[]);
            let _ = env.exception_clear();
            return Err(jni_failed(error));
        }
        let closed = env.call_method(&stream, "close", "()V", &[]);
        if let Err(error) = closed {
            let _ = env.exception_clear();
            return Err(jni_failed(error));
        }
        Ok(())
    }

    fn delete_row(env: &mut JNIEnv<'_>, resolver: &JObject<'_>, uri: &JObject<'_>) {
        let null = JObject::null();
        let _ = env.call_method(
            resolver,
            "delete",
            "(Landroid/net/Uri;Ljava/lang/String;[Ljava/lang/String;)I",
            &[
                JValue::Object(uri),
                JValue::Object(&null),
                JValue::Object(&null),
            ],
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG_1X1: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==";

    fn png_url() -> String {
        format!("{DATA_URL_PREFIX}{PNG_1X1}")
    }

    #[test]
    fn decodes_a_png_data_url() {
        let bytes = decode_png_data_url(&png_url()).unwrap();
        assert!(bytes.starts_with(PNG_SIGNATURE));
        assert_eq!(&bytes[12..16], b"IHDR");
        assert_eq!(bytes.len(), 70);
    }

    #[test]
    fn rejects_invalid_data_urls() {
        assert!(
            decode_png_data_url("")
                .unwrap_err()
                .starts_with("invalid-image:")
        );
        assert!(
            decode_png_data_url("data:image/jpeg;base64,AAAA")
                .unwrap_err()
                .starts_with("invalid-image:")
        );
        assert!(
            decode_png_data_url("data:image/png;base64,")
                .unwrap_err()
                .starts_with("invalid-image:")
        );
        assert!(
            decode_png_data_url("data:image/png;base64,not base64!")
                .unwrap_err()
                .starts_with("invalid-image:")
        );
        let not_png = base64::engine::general_purpose::STANDARD.encode(b"not a png file");
        assert!(
            decode_png_data_url(&format!("{DATA_URL_PREFIX}{not_png}"))
                .unwrap_err()
                .starts_with("invalid-image:")
        );
    }

    #[test]
    fn rejects_an_oversized_image_before_decoding() {
        let huge = "A".repeat(MAX_DECODED_BYTES.div_ceil(3) * 4 + 16);
        assert!(
            decode_png_data_url(&format!("{DATA_URL_PREFIX}{huge}"))
                .unwrap_err()
                .starts_with("invalid-image:")
        );
    }

    #[test]
    fn sanitizes_file_names() {
        assert_eq!(
            sanitize_file_name("gomate-activity-act-1-poster.png"),
            "gomate-activity-act-1-poster.png"
        );
        assert_eq!(sanitize_file_name("../../secret.png"), "secret.png");
        assert_eq!(sanitize_file_name("a\\b\\poster.png"), "poster.png");
        assert_eq!(sanitize_file_name("poster"), "poster.png");
        assert_eq!(sanitize_file_name("..png"), "png.png");
        assert_eq!(sanitize_file_name(".."), FALLBACK_FILE_NAME);
        assert_eq!(sanitize_file_name(""), FALLBACK_FILE_NAME);
        assert_eq!(sanitize_file_name("海报.png"), "png.png");
        assert_eq!(sanitize_file_name(".hidden.png"), "hidden.png");
        let long = format!("{}-poster.png", "a".repeat(200));
        let sanitized = sanitize_file_name(&long);
        assert!(sanitized.len() <= MAX_FILE_NAME_LEN);
        assert!(sanitized.ends_with(".png"));
        assert!(sanitized.starts_with('a'));
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    #[test]
    fn reports_unsupported_platform_without_touching_the_image() {
        assert_eq!(
            save_image("not a data url", "poster.png").unwrap_err(),
            "invalid-image: expected a PNG data URL"
        );
        assert!(
            save_image(&png_url(), "poster.png")
                .unwrap_err()
                .starts_with("unsupported-platform:")
        );
    }
}
