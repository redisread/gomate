//! Native map discovery and launching.
//!
//! Android uses a `geo:` VIEW chooser so the operating system owns provider
//! selection. iOS reports only the allowed schemes that `UIApplication` says
//! are installed, then opens the selected application.

#[cfg(target_os = "ios")]
use block2::RcBlock;
#[cfg(target_os = "ios")]
use dispatch2::DispatchQueue;
#[cfg(target_os = "android")]
use nsh::{activity, jni::objects::JValue};
#[cfg(target_os = "ios")]
use objc2::{MainThreadMarker, runtime::Bool};
#[cfg(target_os = "ios")]
use objc2_foundation::{NSDictionary, NSString, NSURL};
#[cfg(target_os = "ios")]
use objc2_ui_kit::UIApplication;
#[cfg(target_os = "ios")]
use std::sync::mpsc;
#[cfg(target_os = "ios")]
use std::time::Duration;

#[cfg(target_os = "ios")]
const IOS_PROVIDERS: [(&str, &str); 3] = [
    ("apple", "maps://"),
    ("amap", "iosamap://"),
    ("baidu", "baidumap://"),
];

pub fn available_maps() -> Result<Vec<String>, String> {
    #[cfg(target_os = "ios")]
    {
        return on_main(|marker| {
            let application = UIApplication::sharedApplication(marker);
            let mut available = Vec::new();
            for (provider, probe) in IOS_PROVIDERS {
                let url = NSURL::URLWithString(&NSString::from_str(probe))
                    .ok_or("MapLauncher: invalid map probe URL")?;
                if application.canOpenURL(&url) {
                    available.push(provider.to_string());
                }
            }
            Ok(available)
        });
    }

    #[cfg(target_os = "android")]
    {
        return Ok(vec!["android".to_string()]);
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    Ok(Vec::new())
}

#[cfg(not(target_os = "android"))]
pub fn open_map(provider: String, url: String) -> Result<bool, String> {
    #[cfg(target_os = "ios")]
    {
        let expected_prefix = IOS_PROVIDERS
            .iter()
            .find(|(candidate, _)| *candidate == provider)
            .map(|(_, prefix)| *prefix)
            .ok_or_else(|| format!("MapLauncher: unsupported provider `{provider}`"))?;
        if !url.starts_with(expected_prefix) {
            return Err("MapLauncher: URL does not match provider".to_string());
        }
        return open_ios_url(url);
    }

    #[cfg(target_os = "android")]
    {
        if provider != "android" {
            return Err(format!("MapLauncher: unsupported provider `{provider}`"));
        }
        if !url.starts_with("geo:") {
            return Err("MapLauncher: Android map URL must use geo:".to_string());
        }
        return Err("MapLauncher: Android map opening must be awaited".to_string());
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    {
        let _ = (provider, url);
        Ok(false)
    }
}

#[cfg(target_os = "android")]
pub async fn open_map(provider: String, url: String) -> Result<bool, String> {
    if provider != "android" {
        return Err(format!("MapLauncher: unsupported provider `{provider}`"));
    }
    if !url.starts_with("geo:") {
        return Err("MapLauncher: Android map URL must use geo:".to_string());
    }
    futures_open_geo(url).await
}

#[cfg(target_os = "ios")]
fn open_ios_url(url: String) -> Result<bool, String> {
    let (sender, receiver) = mpsc::sync_channel(1);
    DispatchQueue::main().exec_async(move || {
        let result = (|| {
            let marker = MainThreadMarker::new()
                .ok_or_else(|| "MapLauncher: UIKit requires the main thread".to_string())?;
            let application = UIApplication::sharedApplication(marker);
            let url = NSURL::URLWithString(&NSString::from_str(&url))
                .ok_or("MapLauncher: invalid map URL")?;
            if !application.canOpenURL(&url) {
                return Ok(false);
            }
            let completion_sender = sender.clone();
            let completion = RcBlock::new(move |opened: Bool| {
                let _ = completion_sender.send(Ok(opened.as_bool()));
            });
            // SAFETY: an empty dictionary is a valid options object. UIKit retains
            // the completion block and invokes it asynchronously on the main thread.
            unsafe {
                application.openURL_options_completionHandler(
                    &url,
                    &NSDictionary::new(),
                    Some(&completion),
                );
            }
            Ok::<_, String>(true)
        })();
        match result {
            Ok(false) => {
                let _ = sender.send(Ok(false));
            }
            Ok(true) => {}
            Err(error) => {
                let _ = sender.send(Err(error));
            }
        }
    });
    receiver
        .recv_timeout(Duration::from_secs(10))
        .map_err(|_| "MapLauncher: timed out waiting for openURL completion".to_string())?
}

#[cfg(target_os = "ios")]
fn on_main<T: Send + 'static>(
    work: impl FnOnce(MainThreadMarker) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    if let Some(marker) = MainThreadMarker::new() {
        return work(marker);
    }
    let (sender, receiver) = mpsc::sync_channel(1);
    DispatchQueue::main().exec_async(move || {
        let result = MainThreadMarker::new()
            .ok_or_else(|| "MapLauncher: UIKit requires the main thread".to_string())
            .and_then(work);
        let _ = sender.send(result);
    });
    receiver
        .recv_timeout(Duration::from_secs(10))
        .map_err(|_| "MapLauncher: timed out waiting for the main thread".to_string())?
}

#[cfg(target_os = "android")]
async fn futures_open_geo(url: String) -> Result<bool, String> {
    let started = nsh::with_env(|env| {
        let action = env.new_string("android.intent.action.VIEW")?;
        let intent = env.new_object(
            "android/content/Intent",
            "(Ljava/lang/String;)V",
            &[JValue::Object(&action)],
        )?;
        let uri_text = env.new_string(&url)?;
        let uri = env
            .call_static_method(
                "android/net/Uri",
                "parse",
                "(Ljava/lang/String;)Landroid/net/Uri;",
                &[JValue::Object(&uri_text)],
            )?
            .l()?;
        env.call_method(
            &intent,
            "setData",
            "(Landroid/net/Uri;)Landroid/content/Intent;",
            &[JValue::Object(&uri)],
        )?;
        let title = JObject::null();
        let chooser = env
            .call_static_method(
                "android/content/Intent",
                "createChooser",
                "(Landroid/content/Intent;Ljava/lang/CharSequence;)Landroid/content/Intent;",
                &[JValue::Object(&intent), JValue::Object(&title)],
            )?
            .l()?;
        if !activity::can_start(env, &chooser) {
            return Ok(None);
        }
        Ok(Some(activity::start_for_result(env, &chooser)))
    })
    .map_err(|error| format!("MapLauncher: Android intent failed ({error})"))?;

    let Some(started) = started else {
        return Ok(false);
    };
    started
        .await
        .map(|_| true)
        .map_err(|error| format!("MapLauncher: Android chooser failed ({error})"))
}

#[cfg(target_os = "android")]
use nsh::jni::objects::JObject;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unsupported_host_has_no_map_providers() {
        #[cfg(not(any(target_os = "ios", target_os = "android")))]
        assert!(
            available_maps()
                .expect("map discovery should succeed")
                .is_empty()
        );
    }

    #[test]
    fn ios_open_uses_async_uikit_api() {
        let source = include_str!("map.rs");
        let deprecated = ["#[", "allow(deprecated)]"].concat();
        assert!(!source.contains(&deprecated));
        let legacy_call = ["openURL", "(&"].concat();
        assert!(!source.contains(&legacy_call));
        assert!(source.contains("openURL_options_completionHandler"));
    }

    #[cfg(target_os = "ios")]
    #[test]
    fn ios_provider_probe_schemes_are_controlled() {
        assert_eq!(IOS_PROVIDERS[0], ("apple", "maps://"));
        assert_eq!(IOS_PROVIDERS[1], ("amap", "iosamap://"));
        assert_eq!(IOS_PROVIDERS[2], ("baidu", "baidumap://"));
    }
}
