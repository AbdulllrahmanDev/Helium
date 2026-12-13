use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager};
use windows::core::Interface;
use windows::Win32::Foundation::HWND;

use crate::services::unregister_appbar_native;
use crate::state::*;
use crate::types::AudioSessionInfo;
use crate::utils::*;
use std::collections::HashMap;
#[allow(unused_imports)]
use super::{window::*, apps::*, overlay::*, system::*, integrations::*};

#[tauri::command]
pub fn media_play_pause() {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaPlayPause);
    }
}

#[tauri::command]
pub fn media_next() {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaNext);
    }
}

#[tauri::command]
pub fn media_previous() {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaPrevious);
    }
}

#[tauri::command]
pub fn media_seek(position_ms: f64) {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::MediaSeek(position_ms as i64));
    }
}

#[tauri::command]
pub fn set_volume(volume: f32) {
    if let Some(sender) = COMMAND_SENDER.get() {
        let _ = sender.send(crate::types::SystemCommand::SetVolume(volume));
    }
}

/// Full path of a running process, or `None` when it can't be opened.
pub(crate) unsafe fn process_image_path(pid: u32) -> Option<String> {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
    let mut buf = [0u16; 1024];
    let mut size = buf.len() as u32;
    let res = QueryFullProcessImageNameW(
        handle,
        PROCESS_NAME_WIN32,
        windows::core::PWSTR(buf.as_mut_ptr()),
        &mut size,
    );
    let _ = CloseHandle(handle);
    res.ok()?;
    Some(String::from_utf16_lossy(&buf[..size as usize]))
}

/// The name an app goes by in the Start menu, from the installed-apps scan:
/// a packaged app by its AppUserModelID or package family, a desktop app by
/// its executable. Programs often leave their own description unset or set it
/// to an internal name ("WhatsApp.Root", "localsend_app"), so this is the
/// preferred label for running and tray apps. `None` when the scan has no
/// single answer, e.g. a browser executable shared by several web apps.
pub(crate) fn installed_app_name(path_or_aumid: &str) -> Option<String> {
    let apps = INSTALLED_APPS_CACHE.get()?.lock().ok()?;
    let unique = |names: Vec<&str>| -> Option<String> {
        let (first, rest) = names.split_first()?;
        rest.iter()
            .all(|n| n.eq_ignore_ascii_case(first))
            .then(|| first.to_string())
    };

    if path_or_aumid.contains('!') && !path_or_aumid.contains('\\') {
        return apps
            .iter()
            .find(|app| app.path.eq_ignore_ascii_case(path_or_aumid))
            .map(|app| app.name.clone());
    }
    if let Some(family) = package_family_from_windows_apps_path(path_or_aumid) {
        let prefix = format!("{}!", family.to_lowercase());
        if let Some(name) = unique(
            apps.iter()
                .filter(|app| app.path.to_lowercase().starts_with(&prefix))
                .map(|app| app.name.as_str())
                .collect(),
        ) {
            return Some(name);
        }
    }
    let exe = std::path::Path::new(path_or_aumid).file_name()?.to_str()?;
    unique(
        apps.iter()
            .filter(|app| {
                app.executable
                    .as_deref()
                    .is_some_and(|e| e.eq_ignore_ascii_case(exe))
            })
            .map(|app| app.name.as_str())
            .collect(),
    )
}

/// Label for a running or tray app: its Start menu name when known, else the
/// executable's own description, else its file name.
pub(crate) fn app_display_name(exe_path: &str, aumid: Option<&str>) -> String {
    aumid
        .filter(|id| id.contains('!'))
        .and_then(installed_app_name)
        .or_else(|| installed_app_name(exe_path))
        .unwrap_or_else(|| unsafe { friendly_process_name(exe_path) })
}

/// Friendly name for an executable: the shell's `FileDescription` from version
/// info ("Google Chrome"), falling back to the prettified file stem. Results are
/// cached by path because the mixer polls while it is open.
pub(crate) unsafe fn friendly_process_name(path: &str) -> String {
    let cache = PROCESS_NAME_CACHE.get_or_init(|| std::sync::Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some(name) = guard.get(path) {
            return name.clone();
        }
    }
    let name = friendly_process_name_uncached(path);
    if let Ok(mut guard) = cache.lock() {
        guard.insert(path.to_string(), name.clone());
    }
    name
}

pub(super) unsafe fn friendly_process_name_uncached(path: &str) -> String {
    use windows::Win32::Storage::FileSystem::{
        GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
    };

    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
    let filename = windows::core::PCWSTR(wide.as_ptr());

    'description: {
        let size = GetFileVersionInfoSizeW(filename, None);
        if size == 0 {
            break 'description;
        }
        let mut data = vec![0u8; size as usize];
        if GetFileVersionInfoW(filename, None, size, data.as_mut_ptr() as *mut _).is_err() {
            break 'description;
        }

        // FileDescription lives under a language/codepage pair taken from the
        // translation table; the first entry is what Explorer shows.
        let mut trans_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
        let mut trans_len = 0u32;
        if !VerQueryValueW(
            data.as_ptr() as *const _,
            windows::core::w!("\\VarFileInfo\\Translation"),
            &mut trans_ptr,
            &mut trans_len,
        )
        .as_bool()
            || trans_len < 4
            || trans_ptr.is_null()
        {
            break 'description;
        }
        // Translation entries are (LANGID, codepage) u16 pairs. Require a full
        // four-byte pair, then read it byte-wise so the pointer can't be
        // dereferenced short or with an alignment assumption.
        let translation = std::slice::from_raw_parts(trans_ptr as *const u8, 4);
        let lang = u16::from_le_bytes([translation[0], translation[1]]);
        let codepage = u16::from_le_bytes([translation[2], translation[3]]);

        let query = format!("\\StringFileInfo\\{lang:04x}{codepage:04x}\\FileDescription");
        let query_wide: Vec<u16> = query.encode_utf16().chain(std::iter::once(0)).collect();
        let mut value_ptr: *mut core::ffi::c_void = std::ptr::null_mut();
        let mut value_len = 0u32;
        if !VerQueryValueW(
            data.as_ptr() as *const _,
            windows::core::PCWSTR(query_wide.as_ptr()),
            &mut value_ptr,
            &mut value_len,
        )
        .as_bool()
            || value_len == 0
            || value_ptr.is_null()
        {
            break 'description;
        }

        let chars = std::slice::from_raw_parts(value_ptr as *const u16, value_len as usize);
        let description = String::from_utf16_lossy(chars)
            .trim_end_matches('\0')
            .trim()
            .to_string();
        if !description.is_empty() {
            return description;
        }
    }

    std::path::Path::new(path)
        .file_stem()
        .and_then(|s| s.to_str())
        .map(|stem| {
            let mut chars = stem.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => stem.to_string(),
            }
        })
        .unwrap_or_else(|| "Unknown app".to_string())
}

/// Calls `f` for every live audio session on every active render endpoint.
/// Initializes COM on the calling thread and balances it before returning.
pub(super) unsafe fn for_each_audio_session<F: FnMut(&windows::Win32::Media::Audio::IAudioSessionControl2)>(
    mut f: F,
) -> Result<(), String> {
    use windows::Win32::Media::Audio::{
        eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
        DEVICE_STATE_ACTIVE,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };

    let com_initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
    let result = (|| -> Result<(), String> {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(
            &windows::Win32::Media::Audio::MMDeviceEnumerator,
            None,
            CLSCTX_ALL,
        )
        .map_err(|e| e.to_string())?;
        // Windows' volume mixer lists sessions per output device, and per-app
        // output routing (Windows 11) can put an app on a non-default device,
        // so scan every active render endpoint instead of only the default one.
        let devices = enumerator
            .EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)
            .map_err(|e| e.to_string())?;
        let device_count = devices.GetCount().map_err(|e| e.to_string())?;
        for i in 0..device_count {
            let Ok(device) = devices.Item(i) else {
                continue;
            };
            let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else {
                continue;
            };
            let Ok(sessions) = manager.GetSessionEnumerator() else {
                continue;
            };
            let Ok(count) = sessions.GetCount() else {
                continue;
            };
            for j in 0..count {
                let Ok(control) = sessions.GetSession(j) else {
                    continue;
                };
                let Ok(control) = control.cast::<IAudioSessionControl2>() else {
                    continue;
                };
                f(&control);
            }
        }
        Ok(())
    })();
    if com_initialized {
        CoUninitialize();
    }
    result
}

/// Active windows with an audio session on the default output device,
/// de-duplicated by process and sorted with currently-playing apps first.
#[tauri::command]
pub async fn get_audio_sessions() -> Result<Vec<AudioSessionInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| unsafe {
        use std::collections::HashSet;
        use windows::Win32::Media::Audio::{
            AudioSessionStateActive, AudioSessionStateExpired, ISimpleAudioVolume,
        };

        let own_pid = std::process::id();
        let mut seen: HashSet<u32> = HashSet::new();
        let mut found: Vec<(AudioSessionInfo, bool)> = Vec::new();

        for_each_audio_session(|control| {
            // Only S_OK marks the system-sounds session; S_FALSE is an ordinary app.
            if control.IsSystemSoundsSession() == windows::Win32::Foundation::S_OK {
                return;
            }
            let Ok(pid) = control.GetProcessId() else {
                return;
            };
            if pid == 0 || pid == own_pid || !seen.insert(pid) {
                return;
            }
            let state = control.GetState().unwrap_or_default();
            if state == AudioSessionStateExpired {
                seen.remove(&pid);
                return;
            }
            let Ok(volume_ctl) = control.cast::<ISimpleAudioVolume>() else {
                return;
            };
            let process_path = process_image_path(pid);
            let name = match process_path.as_deref() {
                Some(path) => friendly_process_name(path),
                None => format!("Process {pid}"),
            };
            found.push((
                AudioSessionInfo {
                    pid,
                    name,
                    process_path,
                    volume: volume_ctl.GetMasterVolume().unwrap_or(1.0),
                    is_muted: volume_ctl.GetMute().map(|m| m.as_bool()).unwrap_or(false),
                },
                state == AudioSessionStateActive,
            ));
        })?;

        found.sort_by(|a, b| {
            b.1.cmp(&a.1)
                .then_with(|| a.0.name.to_lowercase().cmp(&b.0.name.to_lowercase()))
        });
        Ok(found.into_iter().map(|(info, _)| info).collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_app_volume(pid: u32, volume: f32) -> Result<(), String> {
    let volume = volume.clamp(0.0, 1.0);
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::Media::Audio::ISimpleAudioVolume;

        for_each_audio_session(|control| {
            if control.GetProcessId().ok() != Some(pid) {
                return;
            }
            if let Ok(volume_ctl) = control.cast::<ISimpleAudioVolume>() {
                let _ = volume_ctl.SetMasterVolume(volume, std::ptr::null());
                if volume > 0.0 {
                    let _ = volume_ctl.SetMute(false, std::ptr::null());
                }
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_app_mute(pid: u32, muted: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::Media::Audio::ISimpleAudioVolume;

        for_each_audio_session(|control| {
            if control.GetProcessId().ok() != Some(pid) {
                return;
            }
            if let Ok(volume_ctl) = control.cast::<ISimpleAudioVolume>() {
                let _ = volume_ctl.SetMute(muted, std::ptr::null());
            }
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Reports the on-screen bounds of the expanded mixer panel (overlay CSS px)
/// so the mouse hook keeps forwarding cursor events while it is open.
#[tauri::command]
pub fn set_volume_mixer_rect(x: f64, y: f64, width: f64, height: f64) {
    if let Ok(mut rect) = VOLUME_MIXER_RECT.lock() {
        *rect = Some((x, y, width, height));
    }
}

#[tauri::command]
pub fn clear_volume_mixer_rect() {
    if let Ok(mut rect) = VOLUME_MIXER_RECT.lock() {
        *rect = None;
    }
}

/// Unregisters the notch and dock AppBars so Windows gives their work area back.
pub fn release_appbars(handle: &AppHandle) {
    if let Some(w) = handle.get_webview_window("main") {
        if let Ok(hwnd) = w.hwnd() {
            unregister_appbar_native(hwnd);
        }
    }
    crate::services::unregister_all_dock_appbars(handle);
    MAIN_APPBAR_REGISTERED.store(false, Ordering::Relaxed);
}

/// Restore the native taskbar, unregister Zenith's appbars, and exit gracefully.
/// Shared by the tray menu, the in-app Quit button, and the window CloseRequested
/// handlers so that any shutdown path (including Task Manager's WM_CLOSE) behaves
/// identically.
pub fn restore_taskbar_and_exit(handle: &AppHandle) {
    crate::diagnostics::record("shutdown", "restoring taskbar and releasing AppBars");
    SHUTTING_DOWN.store(true, Ordering::Relaxed);
    crate::cleanup_win32_tray_icon();
    crate::notifications::set_native_toast_suppressed(false);
    crate::notifications::unhook_toast_win_event_hooks();
    crate::converter::shutdown_converter();
    crate::translator::shutdown();
    crate::voice::shutdown();
    crate::lan_drop::shutdown();
    release_appbars(handle);
    set_taskbar_visibility(true, true);
    NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
    crate::services::set_native_osd_suppressed(false);
    crate::side_huds::restore_screen_warmth();
    crate::commands::set_keep_awake_native(false);
    // Destroy all webview windows before exiting so Chromium's UnregisterClass for
    // Chrome_WidgetWin_0 finds no open windows (avoids the harmless Error=1412 log).
    for (_, w) in handle.webview_windows() {
        let _ = w.destroy();
    }
    handle.exit(0);
}

#[tauri::command]
pub async fn quit_zenith(handle: AppHandle) {
    restore_taskbar_and_exit(&handle);
}

#[tauri::command]
pub async fn restart_zenith(handle: AppHandle) {
    crate::diagnostics::record("restart", "restoring taskbar and releasing AppBars");
    SHUTTING_DOWN.store(true, Ordering::Relaxed);
    crate::cleanup_win32_tray_icon();
    crate::notifications::set_native_toast_suppressed(false);
    crate::notifications::unhook_toast_win_event_hooks();
    crate::converter::shutdown_converter();
    crate::translator::shutdown();
    crate::voice::shutdown();
    crate::lan_drop::shutdown();
    release_appbars(&handle);
    if let Some(w) = handle.get_webview_window("settings") {
        let _ = w.destroy();
    }
    set_taskbar_visibility(true, true);
    NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
    crate::services::set_native_osd_suppressed(false);
    crate::side_huds::restore_screen_warmth();
    crate::commands::set_keep_awake_native(false);
    close_single_instance_handles();
    handle.restart();
}

#[tauri::command]
pub async fn close_window(hwnd: isize) {
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CLOSE};
        let hwnd = HWND(hwnd as *mut _);
        let _ = PostMessageW(
            Some(hwnd),
            WM_CLOSE,
            windows::Win32::Foundation::WPARAM(0),
            windows::Win32::Foundation::LPARAM(0),
        );
    })
    .await
    .unwrap_or_default();
}

pub(super) fn re_register_appbars(app: &AppHandle, settings: &HashMap<String, serde_json::Value>) {
    // Offload AppBar lock + Win32 calls off the UI thread so synchronous callers
    // like save_setting / import_settings never ABBA-deadlock against worker threads.
    let app_clone = app.clone();
    let dock_is_fixed = settings
        .get("zenith-dock-mode")
        .map(|v| v.as_str() == Some("fixed"))
        .unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || {
        // Reconcile the notch from the live mode: a scale change alters the
        // reserved strip height, and peek/smart/work must never hold a reservation.
        crate::services::reconcile_main_appbar(&app_clone);
        if dock_is_fixed && crate::utils::dock_enabled() {
            crate::services::register_all_dock_appbars(&app_clone);
        } else {
            crate::services::unregister_all_dock_appbars(&app_clone);
        }
    });
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct AudioOutputDevice {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

fn sort_audio_output_devices(devices: &mut [AudioOutputDevice]) {
    devices.sort_by(|a, b| {
        b.is_default
            .cmp(&a.is_default)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
}

unsafe fn pwstr_to_string_and_free(pwstr: windows::core::PWSTR) -> String {
    if pwstr.is_null() {
        return String::new();
    }
    let len = (0..).take_while(|&i| *pwstr.0.add(i) != 0).count();
    let slice = std::slice::from_raw_parts(pwstr.0, len);
    let out = String::from_utf16_lossy(slice);
    windows::Win32::System::Com::CoTaskMemFree(Some(pwstr.0 as *const core::ffi::c_void));
    out
}

#[tauri::command]
pub async fn list_audio_output_devices() -> Result<Vec<AudioOutputDevice>, String> {
    tauri::async_runtime::spawn_blocking(|| unsafe {
        use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
        use windows::Win32::Media::Audio::{
            eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
        };
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
            STGM_READ,
        };

        let com_initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let result = (|| -> Result<Vec<AudioOutputDevice>, String> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(|e| e.to_string())?;

            let default_id = enumerator
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .ok()
                .and_then(|dev| dev.GetId().ok())
                .map(|pw| pwstr_to_string_and_free(pw))
                .unwrap_or_default();

            let devices = enumerator
                .EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)
                .map_err(|e| e.to_string())?;
            let count = devices.GetCount().map_err(|e| e.to_string())?;
            let mut list = Vec::with_capacity(count as usize);

            for i in 0..count {
                let Ok(device) = devices.Item(i) else {
                    continue;
                };
                let Ok(pw_id) = device.GetId() else {
                    continue;
                };
                let id = pwstr_to_string_and_free(pw_id);
                if id.is_empty() {
                    continue;
                }
                let name = device
                    .OpenPropertyStore(STGM_READ)
                    .ok()
                    .and_then(|store| store.GetValue(&PKEY_Device_FriendlyName).ok())
                    .map(|prop| prop.to_string().trim().to_string())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| "Audio Output".to_string());
                let is_default = !default_id.is_empty() && id == default_id;
                list.push(AudioOutputDevice {
                    id,
                    name,
                    is_default,
                });
            }

            sort_audio_output_devices(&mut list);
            Ok(list)
        })();
        if com_initialized {
            CoUninitialize();
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn set_default_audio_output(device_id: String) -> Result<(), String> {
    if device_id.trim().is_empty() {
        return Err("Empty device id".into());
    }
    tauri::async_runtime::spawn_blocking(move || unsafe {
        use windows::core::{GUID, HRESULT, IUnknown, Interface, PCWSTR};
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
        };

        const CLSID_POLICY_CONFIG_CLIENT: GUID =
            GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);
        const IID_IPOLICY_CONFIG: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);

        let com_initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
        let result = (|| -> Result<(), String> {
            let unk: IUnknown =
                CoCreateInstance(&CLSID_POLICY_CONFIG_CLIENT, None, CLSCTX_ALL)
                    .map_err(|e| e.to_string())?;
            let mut raw: *mut core::ffi::c_void = core::ptr::null_mut();
            let hr = unk.query(&IID_IPOLICY_CONFIG, &mut raw);
            if hr.is_err() || raw.is_null() {
                return Err(format!("IPolicyConfig query failed: {hr:?}"));
            }
            let _guard = IUnknown::from_raw(raw);

            // IPolicyConfig::SetDefaultEndpoint lives at vtable slot 13.
            let vtable = *(raw as *const *const *const core::ffi::c_void);
            let set_default_endpoint: unsafe extern "system" fn(
                *mut core::ffi::c_void,
                PCWSTR,
                u32,
            ) -> HRESULT = core::mem::transmute(*vtable.add(13));

            let wide: Vec<u16> = device_id.encode_utf16().chain(std::iter::once(0)).collect();
            let pcw = PCWSTR(wide.as_ptr());
            let hr_console = set_default_endpoint(raw, pcw, 0);
            if hr_console.is_err() {
                return Err(format!("SetDefaultEndpoint failed: {hr_console:?}"));
            }
            let _ = set_default_endpoint(raw, pcw, 1);
            let _ = set_default_endpoint(raw, pcw, 2);
            Ok(())
        })();
        if com_initialized {
            CoUninitialize();
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{sort_audio_output_devices, AudioOutputDevice};

    #[test]
    fn sorts_default_audio_output_first_then_by_name() {
        let mut devices = vec![
            AudioOutputDevice {
                id: "2".into(),
                name: "Speakers (Realtek)".into(),
                is_default: false,
            },
            AudioOutputDevice {
                id: "1".into(),
                name: "Headphones".into(),
                is_default: false,
            },
            AudioOutputDevice {
                id: "3".into(),
                name: "USB DAC".into(),
                is_default: true,
            },
        ];
        sort_audio_output_devices(&mut devices);
        assert_eq!(devices[0].id, "3");
        assert_eq!(devices[1].id, "1");
        assert_eq!(devices[2].id, "2");
    }
}

