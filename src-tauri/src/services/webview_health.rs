use super::*;

static WEBVIEWS_WATCHED_AT: OnceLock<Instant> = OnceLock::new();
static RECOVERING_FROM_WEBVIEW_FAILURE: AtomicBool = AtomicBool::new(false);
/// Marks a process started by the one automatic WebView2 startup retry.
const WEBVIEW_RETRY_ENV: &str = "ZENITH_WEBVIEW_RETRY";

fn show_webview_failure_message(arabic: bool) {
    use windows::core::HSTRING;
    use windows::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, MB_ICONWARNING, MB_OK, MB_SETFOREGROUND, MB_TOPMOST,
    };
    let (title, text) = if arabic {
        (
            "Zenith",
            "تعذّر تشغيل محرك العرض (WebView2) بعد محاولتين، لذلك أُغلق Zenith وأُعيد شريط مهام ويندوز.\n\nجرّب إعادة تشغيل الجهاز، أو إصلاح Microsoft Edge WebView2 Runtime من الإعدادات > التطبيقات، ثم افتح Zenith مجدداً.",
        )
    } else {
        (
            "Zenith",
            "Zenith could not start its display engine (WebView2) after two attempts, so it closed and restored the Windows taskbar.\n\nTry restarting your PC, or repair Microsoft Edge WebView2 Runtime from Settings > Apps, then open Zenith again.",
        )
    };
    unsafe {
        let _ = MessageBoxW(
            None,
            &HSTRING::from(text),
            &HSTRING::from(title),
            MB_OK | MB_ICONWARNING | MB_TOPMOST | MB_SETFOREGROUND,
        );
    }
}

/// If a webview's browser or renderer process exits (crash, or killed), the
/// notch and dock windows stay on screen with dead content. They also stop
/// switching click-through, so they keep swallowing clicks meant for the
/// windows under them. Zenith restarts itself when that happens.
pub fn watch_webview_processes(app: &AppHandle) {
    let _ = WEBVIEWS_WATCHED_AT.set(Instant::now());
    // A launch that survives the startup window no longer counts as a retry,
    // so a later failure gets its own retry again.
    if std::env::var_os(WEBVIEW_RETRY_ENV).is_some() {
        tauri::async_runtime::spawn(async {
            tokio::time::sleep(Duration::from_secs(30)).await;
            std::env::remove_var(WEBVIEW_RETRY_ENV);
        });
    }
    for (_, window) in app.webview_windows() {
        let handle = app.clone();
        let _ = window.with_webview(move |webview| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                COREWEBVIEW2_PROCESS_FAILED_KIND,
                COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
                COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
            };
            use webview2_com::ProcessFailedEventHandler;

            let Ok(core) = webview.controller().CoreWebView2() else {
                return;
            };
            let mut token = 0i64;
            let _ = core.add_ProcessFailed(
                &ProcessFailedEventHandler::create(Box::new(move |_, args| {
                    let Some(args) = args else {
                        return Ok(());
                    };
                    let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
                    args.ProcessFailedKind(&mut kind)?;
                    if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED
                        || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
                    {
                        crate::diagnostics::record(
                            "webview_failure",
                            &format!("process_kind={kind:?}"),
                        );
                        recover_from_webview_failure(&handle);
                    }
                    Ok(())
                })),
                &mut token,
            );
        });
    }
}

fn recover_from_webview_failure(handle: &AppHandle) {
    // Quitting destroys the webviews, which ends their processes too. And
    // every window reports the same browser exit, so act once.
    if SHUTTING_DOWN.load(Ordering::Relaxed)
        || RECOVERING_FROM_WEBVIEW_FAILURE.swap(true, Ordering::SeqCst)
    {
        return;
    }
    let started = WEBVIEWS_WATCHED_AT.get().map(Instant::elapsed);
    let handle = handle.clone();
    // Leave the WebView2 callback before touching windows.
    tauri::async_runtime::spawn(async move {
        // A webview that dies right after launch would die again after a
        // restart, so give the taskbar back and exit instead of looping.
        if started.is_some_and(|elapsed| elapsed < Duration::from_secs(30)) {
            // Right after an update the previous instance's WebView2 processes
            // can still hold the user data folder, so retry once before
            // giving up. The env var is inherited by the restarted process.
            if std::env::var_os(WEBVIEW_RETRY_ENV).is_none() {
                crate::diagnostics::record("webview_recovery", "startup failure; retrying once");
                std::env::set_var(WEBVIEW_RETRY_ENV, "1");
                tokio::time::sleep(Duration::from_millis(1500)).await;
                crate::commands::restart_zenith(handle).await;
            } else {
                crate::diagnostics::record(
                    "webview_recovery",
                    "startup failure after retry; exiting with a message",
                );
                set_taskbar_visibility(true, true);
                let arabic = get_setting_str(&handle, "zenith-language").as_deref() == Some("ar");
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    show_webview_failure_message(arabic)
                })
                .await;
                crate::commands::restore_taskbar_and_exit(&handle);
            }
        } else {
            crate::diagnostics::record("webview_recovery", "restarting Zenith");
            crate::commands::restart_zenith(handle).await;
        }
    });
}
