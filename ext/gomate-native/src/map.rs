//! Native map discovery and launching.
//!
//! Android uses a `geo:` VIEW chooser so the operating system owns provider
//! selection. iOS reports only the allowed schemes that `UIApplication` says
//! are installed, then opens the selected application.

#[cfg(target_os = "android")]
use nsh::{activity, jni::objects::JValue};
#[cfg(target_os = "ios")]
use objc2::MainThreadMarker;
#[cfg(target_os = "ios")]
use objc2_foundation::{NSString, NSURL};
#[cfg(target_os = "ios")]
use objc2_ui_kit::UIApplication;

#[cfg(target_os = "ios")]
const IOS_PROVIDERS: [(&str, &str); 3] = [
    ("apple", "maps://"),
    ("amap", "iosamap://"),
    ("baidu", "baidumap://"),
];

pub fn available_maps() -> Result<Vec<String>, String> {
    #[cfg(target_os = "ios")]
    {
        let marker =
            MainThreadMarker::new().ok_or("MapLauncher: UIKit requires the main thread")?;
        let application = UIApplication::sharedApplication(marker);
        let mut available = Vec::new();
        for (provider, probe) in IOS_PROVIDERS {
            let url = NSURL::URLWithString(&NSString::from_str(probe))
                .ok_or("MapLauncher: invalid map probe URL")?;
            if application.canOpenURL(&url) {
                available.push(provider.to_string());
            }
        }
        return Ok(available);
    }

    #[cfg(target_os = "android")]
    {
        return Ok(vec!["android".to_string()]);
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    Ok(Vec::new())
}

#[allow(deprecated)]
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
        let marker =
            MainThreadMarker::new().ok_or("MapLauncher: UIKit requires the main thread")?;
        let application = UIApplication::sharedApplication(marker);
        let url = NSURL::URLWithString(&NSString::from_str(&url))
            .ok_or("MapLauncher: invalid map URL")?;
        if !application.canOpenURL(&url) {
            return Ok(false);
        }
        return Ok(application.openURL(&url));
    }

    #[cfg(target_os = "android")]
    {
        if provider != "android" {
            return Err(format!("MapLauncher: unsupported provider `{provider}`"));
        }
        if !url.starts_with("geo:") {
            return Err("MapLauncher: Android map URL must use geo:".to_string());
        }
        return futures_open_geo(url);
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    {
        let _ = (provider, url);
        Ok(false)
    }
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

    #[cfg(target_os = "ios")]
    #[test]
    fn ios_provider_probe_schemes_are_controlled() {
        assert_eq!(IOS_PROVIDERS[0], ("apple", "maps://"));
        assert_eq!(IOS_PROVIDERS[1], ("amap", "iosamap://"));
        assert_eq!(IOS_PROVIDERS[2], ("baidu", "baidumap://"));
    }
}
