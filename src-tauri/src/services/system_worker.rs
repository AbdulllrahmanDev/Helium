use super::*;

pub fn setup_system_worker(app_handle: AppHandle) -> Sender<SystemCommand> {
    let (tx, rx) = channel::<SystemCommand>();
    let handle_system = app_handle.clone();
    std::thread::spawn(move || {
        use base64::{engine::general_purpose, Engine as _};
        use windows::Media::Control::{
            GlobalSystemMediaTransportControlsSessionManager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus,
        };
        use windows::Storage::Streams::DataReader;
        use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
        use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator};
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
        };

        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let enumerator = CoCreateInstance::<_, IMMDeviceEnumerator>(
                &windows::Win32::Media::Audio::MMDeviceEnumerator,
                None,
                CLSCTX_ALL,
            )
            .ok();
            let mut device = enumerator
                .as_ref()
                .and_then(|e| e.GetDefaultAudioEndpoint(eRender, eConsole).ok());
            let mut audio_endpoint_volume: Option<IAudioEndpointVolume> = device
                .as_ref()
                .and_then(|d| d.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None).ok());

            let mut current_device_id = String::new();
            if let Some(ref d) = device {
                if let Ok(id) = d.GetId() {
                    current_device_id = windows::core::PCWSTR::from_raw(id.0)
                        .to_string()
                        .unwrap_or_default();
                    CoTaskMemFree(Some(id.0 as *const _));
                }
            }

            let mut manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .and_then(|op| op.get())
                .ok();
            let mut last_processed_media = std::time::Instant::now();
            let mut last_device_check = std::time::Instant::now();
            #[allow(clippy::type_complexity)]
            let mut last_emitted_info: Option<(
                String,
                String,
                bool,
                bool,
                Option<String>,
                i64,
                i64,
            )> = None;
            let mut last_volume: f32 = -1.0;
            let mut last_muted: bool = false;

            // Only hide the native flyout when Helium's matching overlay replaces it.
            let hide_osd = |overlay_key: &str| {
                if !overlay_enabled(&handle_system, overlay_key) {
                    return;
                }
                use windows::Win32::UI::WindowsAndMessaging::{FindWindowA, ShowWindow, SW_HIDE};
                let class1 = windows::core::PCSTR(c"NativeHWNDHost".as_ptr() as *const u8);
                if let Ok(hwnd1) = FindWindowA(class1, windows::core::PCSTR::null()) {
                    let _ = ShowWindow(hwnd1, SW_HIDE);
                }
            };

            loop {
                // Check for device change
                if last_device_check.elapsed().as_secs() >= 2 {
                    last_device_check = std::time::Instant::now();
                    if let Some(ref enum_ref) = enumerator {
                        if let Ok(new_device) = enum_ref.GetDefaultAudioEndpoint(eRender, eConsole)
                        {
                            if let Ok(id) = new_device.GetId() {
                                let new_id = windows::core::PCWSTR::from_raw(id.0)
                                    .to_string()
                                    .unwrap_or_default();
                                CoTaskMemFree(Some(id.0 as *const _));
                                if new_id != current_device_id || audio_endpoint_volume.is_none() {
                                    current_device_id = new_id;
                                    device = Some(new_device);
                                    audio_endpoint_volume = device.as_ref().and_then(|d| {
                                        d.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None).ok()
                                    });
                                    // Reset last_volume to force an update event
                                    last_volume = -1.0;
                                }
                            }
                        }
                    }
                }

                if manager.is_none() {
                    manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                        .and_then(|op| op.get())
                        .ok();
                }
                while let Ok(cmd) = rx.try_recv() {
                    // Only the volume commands need the audio endpoint. Media, brightness and
                    // visibility commands must keep working when there is no output device.
                    match (cmd, audio_endpoint_volume.as_ref()) {
                        (SystemCommand::SetVolume(volume), Some(aev)) => {
                            let _ = aev.SetMasterVolumeLevelScalar(
                                volume.clamp(0.0, 1.0),
                                std::ptr::null(),
                            );
                            if volume > 0.0 {
                                let _ = aev.SetMute(false, std::ptr::null());
                            }
                            hide_osd("helium-volume-overlay-enabled");
                        }
                        (SystemCommand::SetVolume(_), None) => {}
                        (SystemCommand::MediaPlayPause, _) => {
                            if let Some(ref mgr) = manager {
                                if let Ok(session) = mgr.GetCurrentSession() {
                                    let _ = session.TryTogglePlayPauseAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaNext, _) => {
                            if let Some(ref mgr) = manager {
                                if let Ok(session) = mgr.GetCurrentSession() {
                                    let _ = session.TrySkipNextAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaPrevious, _) => {
                            if let Some(ref mgr) = manager {
                                if let Ok(session) = mgr.GetCurrentSession() {
                                    let _ = session.TrySkipPreviousAsync();
                                }
                            }
                        }
                        (SystemCommand::MediaSeek(position_ms), _) => {
                            if let Some(ref mgr) = manager {
                                if let Ok(session) = mgr.GetCurrentSession() {
                                    let ticks = position_ms * 10_000;
                                    let _ = session.TryChangePlaybackPositionAsync(ticks);
                                }
                            }
                        }
                        (SystemCommand::ToggleVisibility(visible), _) => {
                            let _ = handle_system.emit("visibility-change", visible);
                            if let Some(w) = handle_system.get_webview_window("bottom-corners") {
                                if visible {
                                    let _ = w.show();
                                } else {
                                    let _ = w.hide();
                                }
                            }
                        }
                    }
                }
                if let Some(ref aev) = audio_endpoint_volume {
                    if let (Ok(vol), Ok(muted)) = (aev.GetMasterVolumeLevelScalar(), aev.GetMute())
                    {
                        let is_muted: bool = muted.into();
                        if (vol - last_volume).abs() > 0.001 || is_muted != last_muted {
                            last_volume = vol;
                            last_muted = is_muted;
                            crate::state::CURRENT_VOLUME
                                .store((vol * 100.0) as u32, Ordering::Relaxed);
                            let _ = handle_system.emit(
                                "volume-change",
                                VolumeChangeEvent {
                                    volume: vol,
                                    is_muted,
                                },
                            );
                            hide_osd("helium-volume-overlay-enabled");
                        }
                    }
                }
                if last_processed_media.elapsed().as_millis() >= 2000 {
                    last_processed_media = std::time::Instant::now();
                    let mut best_info: Option<MediaInfo> = None;
                    if let Some(ref mgr) = manager {
                        if let Ok(sessions) = mgr.GetSessions() {
                            for i in 0..sessions.Size().unwrap_or(0) {
                                if let Ok(session) = sessions.GetAt(i) {
                                    if let Ok(app_id) = session.SourceAppUserModelId() {
                                        let app_id_str = app_id.to_string().to_lowercase();
                                        if app_id_str.contains("helium") || app_id_str.contains("zenith") {
                                            continue;
                                        }
                                    }
                                    let is_playing = session
										.GetPlaybackInfo()
										.ok()
										.and_then(|p| p.PlaybackStatus().ok())
										== Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing);
                                    if let Ok(props) =
                                        session.TryGetMediaPropertiesAsync().and_then(|op| op.get())
                                    {
                                        let title = props.Title().unwrap_or_default().to_string();
                                        let title_lower = title.to_lowercase();
                                        if title_lower.contains("helium") || title_lower.contains("zenith") || title_lower.contains("athan") {
                                            continue;
                                        }
                                        if !title.is_empty() {
                                            let artist =
                                                props.Artist().unwrap_or_default().to_string();
                                            if artist.to_lowercase().contains("helium") || artist.to_lowercase().contains("zenith") {
                                                continue;
                                            }
                                            let mut artwork = None;
                                            let mut got_art_from_cache = false;
                                            if let Some((
                                                ref last_title,
                                                ref last_artist,
                                                _,
                                                _,
                                                ref last_art,
                                                _,
                                                _,
                                            )) = last_emitted_info
                                            {
                                                if last_title == &title && last_artist == &artist {
                                                    artwork = last_art
                                                        .as_ref()
                                                        .map(|art| vec![art.clone()]);
                                                    got_art_from_cache = true;
                                                }
                                            }

                                            if !got_art_from_cache {
                                                artwork = (|| -> Option<Vec<String>> {
                                                    let stream = props
                                                        .Thumbnail()
                                                        .ok()?
                                                        .OpenReadAsync()
                                                        .ok()?
                                                        .get()
                                                        .ok()?;
                                                    let content_type = stream
                                                        .ContentType()
                                                        .ok()?
                                                        .to_string()
                                                        .split(',')
                                                        .next()
                                                        .unwrap_or("image/jpeg")
                                                        .trim()
                                                        .to_string();
                                                    let reader =
                                                        DataReader::CreateDataReader(&stream)
                                                            .ok()?;
                                                    let mut all_bytes = Vec::new();
                                                    let chunk_size = 65536u32;
                                                    loop {
                                                        let loaded = reader
                                                            .LoadAsync(chunk_size)
                                                            .ok()?
                                                            .get()
                                                            .ok()?;
                                                        if loaded == 0 {
                                                            break;
                                                        }
                                                        let mut chunk = vec![0u8; loaded as usize];
                                                        reader.ReadBytes(&mut chunk).ok()?;
                                                        all_bytes.extend_from_slice(&chunk);
                                                    }
                                                    if all_bytes.is_empty() {
                                                        return None;
                                                    }
                                                    Some(vec![format!(
                                                        "data:{};base64,{}",
                                                        content_type,
                                                        general_purpose::STANDARD.encode(all_bytes)
                                                    )])
                                                })(
                                                );
                                            }

                                            // Extract timeline properties for progress bar
                                            let (position_ms, duration_ms, seek_enabled) = {
                                                let defaults = (0i64, 0i64, false);
                                                match session.GetTimelineProperties() {
                                                    Ok(timeline) => {
                                                        let start = timeline
                                                            .StartTime()
                                                            .map(|t| t.Duration / 10_000)
                                                            .unwrap_or(0);
                                                        let end = timeline
                                                            .EndTime()
                                                            .map(|t| t.Duration / 10_000)
                                                            .unwrap_or(0);
                                                        let pos = timeline
                                                            .Position()
                                                            .map(|t| t.Duration / 10_000)
                                                            .unwrap_or(0);
                                                        let dur = (end - start).max(0);
                                                        // If duration is 0 but position > 0, some players don't report start/end
                                                        // but still track position — use position as fallback duration indicator
                                                        let effective_dur =
                                                            if dur > 0 { dur } else { 0 };
                                                        // Check if seeking is supported
                                                        let seek = session
                                                            .GetPlaybackInfo()
                                                            .ok()
                                                            .and_then(|pi| pi.Controls().ok())
                                                            .map(|c| {
                                                                c.IsPlaybackPositionEnabled()
                                                                    .unwrap_or(false)
                                                            })
                                                            .unwrap_or(false);
                                                        (pos, effective_dur, seek)
                                                    }
                                                    Err(_) => defaults,
                                                }
                                            };

                                            let now_ms = std::time::SystemTime::now()
                                                .duration_since(std::time::UNIX_EPOCH)
                                                .map(|d| d.as_millis() as u64)
                                                .unwrap_or(0);
                                            let info = MediaInfo {
                                                title,
                                                artist,
                                                is_playing,
                                                has_media: true,
                                                artwork,
                                                position_ms,
                                                duration_ms,
                                                seek_enabled,
                                                position_updated_at: now_ms,
                                            };
                                            if is_playing {
                                                best_info = Some(info);
                                                break;
                                            } else if best_info.is_none() {
                                                best_info = Some(info);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    let current = best_info.unwrap_or(MediaInfo {
                        title: "".into(),
                        artist: "".into(),
                        is_playing: false,
                        has_media: false,
                        artwork: None,
                        position_ms: 0,
                        duration_ms: 0,
                        seek_enabled: false,
                        position_updated_at: 0,
                    });
                    let art_str = current.artwork.as_ref().and_then(|a| a.first()).cloned();
                    if last_emitted_info.as_ref().is_none_or(|(t, a, p, h, art, pos, _dur)| {
                        t != &current.title || a != &current.artist || p != &current.is_playing || h != &current.has_media || art != &art_str ||
                        // For position: emit if >1s difference (avoid spamming on every poll)
                        (*pos - current.position_ms).abs() > 1000
                    }) {
                        let _ = handle_system.emit("media-update", current.clone());
                        ANY_MEDIA_PLAYING.store(current.is_playing, Ordering::Relaxed);
                        last_emitted_info = Some((current.title, current.artist, current.is_playing, current.has_media, art_str, current.position_ms, current.duration_ms));
                    }
                }
                std::thread::sleep(std::time::Duration::from_millis(64));
            }
        }
    });

    let handle_brightness = app_handle.clone();
    std::thread::spawn(move || {
        let com_lib = match COMLibrary::new() {
            Ok(lib) => lib,
            Err(_) => return,
        };
        let wmi_con = match WMIConnection::with_namespace_path("root\\WMI", com_lib) {
            Ok(con) => con,
            Err(_) => return,
        };
        let mut last_brightness = match wmi_con.query::<WmiMonitorBrightness>() {
            Ok(res) => res
                .first()
                .map(|b| b.current_brightness as u32)
                .unwrap_or(50),
            Err(_) => 50,
        };
        CURRENT_BRIGHTNESS.store(last_brightness, Ordering::Relaxed);
        // Brightness keys are handled by Windows or the firmware, so follow the
        // resulting changes as they happen; the overlay then appears at once.
        // Changes Helium made itself (its slider) are skipped like the poll did.
        if let Ok(events) = wmi_con.raw_notification::<WmiMonitorBrightnessEvent>(
            "SELECT * FROM WmiMonitorBrightnessEvent",
        ) {
            for event in events {
                let Ok(event) = event else { break };
                let brightness = event.brightness as u32;
                if get_now_ms() - LAST_BRIGHTNESS_CHANGE.load(Ordering::Relaxed) < 2000
                    || brightness == last_brightness
                {
                    continue;
                }
                last_brightness = brightness;
                CURRENT_BRIGHTNESS.store(brightness, Ordering::Relaxed);
                let _ = handle_brightness
                    .emit("brightness-change", BrightnessChangeEvent { brightness });
            }
        }
        // Fall back to polling when the subscription is unavailable or ends.
        loop {
            if get_now_ms() - LAST_BRIGHTNESS_CHANGE.load(Ordering::Relaxed) < 2000 {
                std::thread::sleep(std::time::Duration::from_millis(500));
                continue;
            }
            if let Ok(results) = wmi_con.query::<WmiMonitorBrightness>() {
                if let Some(b) = results.first() {
                    let brightness = b.current_brightness as u32;
                    if brightness != last_brightness {
                        last_brightness = brightness;
                        CURRENT_BRIGHTNESS.store(brightness, Ordering::Relaxed);
                        let _ = handle_brightness
                            .emit("brightness-change", BrightnessChangeEvent { brightness });
                    }
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(compute_brightness_poll_ms(
                is_battery_saver_active(),
            )));
        }
    });

    let tx_clone = tx.clone();
    let handle_visibility = app_handle.clone();
    std::thread::spawn(move || {
        use windows::Win32::Foundation::{POINT, RECT};
        use windows::Win32::Graphics::Gdi::ClientToScreen;
        use windows::Win32::UI::WindowsAndMessaging::{
            GetClientRect, GetForegroundWindow, GetWindowLongW, GetWindowRect,
            GetWindowThreadProcessId, IsIconic, IsWindow, IsZoomed, GWL_STYLE, WS_CAPTION,
            WS_MAXIMIZE,
        };
        let mut last_visible = true;
        let mut last_notch_hidden = false;
        let mut last_dock_hidden = false;
        let mut cached_rules_raw = String::new();
        let mut cached_rules: Vec<AppSuppressionRule> = Vec::new();
        let mut last_fg_exe_for_auto = String::new();
        let mut last_dock_overlap: Option<bool> = None;
        let mut last_notch_overlap: Option<bool> = None;
        let mut notch_overlap_per_window: std::collections::HashMap<String, bool> = std::collections::HashMap::new();
        let mut dock_overlap_per_window: std::collections::HashMap<String, bool> = std::collections::HashMap::new();
        let mut dock_maximized_per_window: std::collections::HashMap<String, bool> = std::collections::HashMap::new();
        let mut last_dock_maximized: Option<bool> = None;
        let mut last_fg_maximized = false;
        let mut last_hwnd = HWND(std::ptr::null_mut());
        let mut last_emit = Instant::now();
        let mut is_known_shell = false;
        let my_process_id = std::process::id();
        let mut last_monitor_update = Instant::now() - Duration::from_secs(5);
        let mut cached_scale = 1.0f64;
        // Re-check the native flyout every ~1.5s: picks up setting changes and
        // a host window recreated by an Explorer restart.
        let mut osd_sync_ticks = 0u32;
        let mut power_check_ticks = 0u32;
        let mut battery_saver = is_battery_saver_active();

        loop {
            if SHUTTING_DOWN.load(Ordering::Relaxed) {
                std::thread::sleep(std::time::Duration::from_millis(150));
                continue;
            }
            if MOUSE_RADIAL_MENU_OPEN.load(Ordering::Relaxed) {
                std::thread::sleep(std::time::Duration::from_millis(100));
                continue;
            }
            let workstation_locked;
            unsafe {
                let now = Instant::now();
                if now.duration_since(last_monitor_update) > Duration::from_millis(1000) {
                    if let Some(m) = handle_visibility.primary_monitor().ok().flatten() {
                        cached_scale = m.scale_factor();
                        last_monitor_update = now;
                    }
                }
                use windows::Win32::Graphics::Gdi::{
                    GetMonitorInfoA, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
                };
                let mut hwnd = GetForegroundWindow();

                // Helium's HUD and menus can briefly become the foreground
                // window while the user drags a control or right-clicks the
                // dock. Walking the Z-order from that window may select a
                // different app on every tick, making the smart dock flash.
                // Keep evaluating the last real foreground window until an
                // external app actually takes focus. Native popup menus use
                // the #32768 class and need the same treatment.
                let mut foreground_pid = 0u32;
                if !hwnd.is_invalid() {
                    GetWindowThreadProcessId(hwnd, Some(&mut foreground_pid));
                }
                if foreground_pid != 0 {
                    CURRENT_FOREGROUND_ELEVATED.store(is_pid_elevated(foreground_pid), Ordering::Relaxed);
                    let fg_exe = crate::utils::query_process_exe_name(foreground_pid)
                        .unwrap_or_default()
                        .to_ascii_lowercase();
                    let is_start_fg = matches!(
                        fg_exe.as_str(),
                        "startmenuexperiencehost.exe"
                            | "searchhost.exe"
                            | "searchapp.exe"
                            | "shellexperiencehost.exe"
                    );
                    CURRENT_START_MENU_OPEN.store(is_start_fg, Ordering::Relaxed);
                    if let Ok(mut guard) = CURRENT_FOREGROUND_EXE
                        .get_or_init(|| Mutex::new(String::new()))
                        .lock()
                    {
                        *guard = fg_exe;
                    }
                } else {
                    CURRENT_FOREGROUND_ELEVATED.store(false, Ordering::Relaxed);
                    CURRENT_START_MENU_OPEN.store(false, Ordering::Relaxed);
                    if let Ok(mut guard) = CURRENT_FOREGROUND_EXE
                        .get_or_init(|| Mutex::new(String::new()))
                        .lock()
                    {
                        guard.clear();
                    }
                }

                let mut foreground_class = [0u8; 256];
                let foreground_class_len = if hwnd.is_invalid() {
                    0
                } else {
                    windows::Win32::UI::WindowsAndMessaging::GetClassNameA(
                        hwnd,
                        &mut foreground_class,
                    )
                };
                let is_popup_menu = &foreground_class[..foreground_class_len as usize] == b"#32768";
                if (foreground_pid == my_process_id || is_popup_menu)
                    && !last_hwnd.is_invalid()
                    && IsWindow(Some(last_hwnd)).as_bool()
                    && IsWindowVisible(last_hwnd).as_bool()
                    && !IsIconic(last_hwnd).as_bool()
                {
                    hwnd = last_hwnd;
                }

                // Find the first meaningful window for overlap detection.
                // We skip Helium windows, invisible windows, minimized windows, and 'cloaked' system ghosts.
                // On systems with many top-level shell/helper windows, the app can be
                // far down the Z-order. Keep a generous bound, but never treat the
                // unchecked window at the bound as a valid foreground window.
                let mut check_count = 0;
                let mut found_window = false;
                while !hwnd.is_invalid() && check_count < 512 {
                    let mut process_id = 0u32;
                    GetWindowThreadProcessId(hwnd, Some(&mut process_id));

                    let mut class_name = [0u8; 256];
                    let len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(
                        hwnd,
                        &mut class_name,
                    );
                    let class_str = std::str::from_utf8(&class_name[..len as usize]).unwrap_or("");

                    let is_helium = process_id == my_process_id
                        || class_str.contains("Helium");
                    let is_popup_menu = class_str == "#32768";
                    let is_visible = IsWindowVisible(hwnd).as_bool();
                    let is_iconic = IsIconic(hwnd).as_bool();

                    let mut cloaked = 0u32;
                    let is_cloaked = DwmGetWindowAttribute(
                        hwnd,
                        windows::Win32::Graphics::Dwm::DWMWA_CLOAKED,
                        &mut cloaked as *mut _ as *mut _,
                        4,
                    )
                    .is_ok()
                        && cloaked != 0;

                    let mut rect = RECT::default();
                    let has_valid_rect = GetWindowRect(hwnd, &mut rect).is_ok()
                        && (rect.right - rect.left) > 0
                        && (rect.bottom - rect.top) > 0;

                    if is_helium
                        || is_popup_menu
                        || !is_visible
                        || is_iconic
                        || is_cloaked
                        || !has_valid_rect
                    {
                        hwnd = windows::Win32::UI::WindowsAndMessaging::GetWindow(
                            hwnd,
                            windows::Win32::UI::WindowsAndMessaging::GW_HWNDNEXT,
                        )
                        .unwrap_or_default();
                        check_count += 1;
                    } else {
                        found_window = true;
                        break;
                    }
                }
                if !found_window {
                    hwnd = HWND(std::ptr::null_mut());
                }

                let mut should_overlap = false;
                let mut should_notch_overlap = false;
                let mut should_maximized = false;
                let mut current_is_fs = false;

                // Cheap check every tick: the foreground hwnd doesn't change when
                // the user clicks maximize, so without this the adaptive dock
                // would wait for the 3s fallback recompute to react.
                let fg_is_maximized = !hwnd.is_invalid() && IsZoomed(hwnd).as_bool();

                if !hwnd.is_invalid()
                    && (hwnd != last_hwnd
                        || fg_is_maximized != last_fg_maximized
                        || last_emit.elapsed() >= Duration::from_secs(3))
                {
                    last_hwnd = hwnd;
                    last_fg_maximized = fg_is_maximized;
                    let mut class_name = [0u8; 256];
                    let len = windows::Win32::UI::WindowsAndMessaging::GetClassNameA(
                        hwnd,
                        &mut class_name,
                    );
                    let class_str = std::str::from_utf8(&class_name[..len as usize]).unwrap_or("");
                    let mut text = [0u16; 512];
                    let text_len =
                        windows::Win32::UI::WindowsAndMessaging::GetWindowTextW(hwnd, &mut text);
                    let title = String::from_utf16_lossy(&text[..text_len as usize]);

                    let is_desktop = class_str == "Progman" || class_str == "WorkerW";
                    let is_start_class =
                        class_str == "Windows.UI.Core.CoreWindow" || class_str == "SimpleWindow";
                    let mut process_id = 0u32;
                    GetWindowThreadProcessId(hwnd, Some(&mut process_id));
                    let is_start = is_start_class
                        && ((title == "Start" || title == "Search")
                            || is_start_menu_process(process_id));
                    let is_shell = class_str == "Shell_TrayWnd"
                        || class_str == "Shell_SecondaryTrayWnd"
                        || is_start;

                    is_known_shell = is_desktop || is_shell;
                }

                if !hwnd.is_invalid() {
                    if is_known_shell {
                        should_overlap = false;
                        current_is_fs = false;
                        let shell_hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
                        if let Ok(notch_hwnds) = crate::state::NOTCH_HWNDS.lock() {
                            for (label, hwnd_val) in notch_hwnds.iter() {
                                let notch_hwnd = HWND(*hwnd_val as *mut _);
                                let notch_hmon = MonitorFromWindow(notch_hwnd, MONITOR_DEFAULTTONEAREST);
                                if shell_hmon == notch_hmon {
                                    let prev = notch_overlap_per_window.get(label).copied();
                                    if prev != Some(false) || last_emit.elapsed() >= Duration::from_secs(3) {
                                        notch_overlap_per_window.insert(label.clone(), false);
                                        let _ = handle_visibility.emit_to(label, "notch-overlap", serde_json::json!({
                                            "target": label,
                                            "overlapped": false
                                        }));
                                    }
                                }
                            }
                        }
                        if let Ok(dock_hwnds) = crate::state::DOCK_HWNDS.lock() {
                            for (label, hwnd_val) in dock_hwnds.iter() {
                                let dock_hwnd = HWND(*hwnd_val as *mut _);
                                let dock_hmon = MonitorFromWindow(dock_hwnd, MONITOR_DEFAULTTONEAREST);
                                if shell_hmon == dock_hmon {
                                    let prev_ov = dock_overlap_per_window.get(label).copied();
                                    if prev_ov != Some(false) || last_emit.elapsed() >= Duration::from_secs(3) {
                                        dock_overlap_per_window.insert(label.clone(), false);
                                        let _ = handle_visibility.emit_to(label, "dock-overlap", serde_json::json!({
                                            "target": label,
                                            "overlapped": false
                                        }));
                                    }
                                    let prev_max = dock_maximized_per_window.get(label).copied();
                                    if prev_max != Some(false) || last_emit.elapsed() >= Duration::from_secs(3) {
                                        dock_maximized_per_window.insert(label.clone(), false);
                                        let _ = handle_visibility.emit_to(label, "dock-maximized", serde_json::json!({
                                            "target": label,
                                            "maximized": false
                                        }));
                                    }
                                }
                            }
                        }
                    } else {
                        // Current hwnd is now guaranteed to be visible, non-iconic and non-cloaked
                        use windows::Win32::UI::WindowsAndMessaging::{
                            GWL_EXSTYLE, WS_EX_TOOLWINDOW,
                        };
                        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
                        let style = GetWindowLongW(hwnd, GWL_STYLE) as u32;

                        let is_transient = (ex_style & WS_EX_TOOLWINDOW.0) != 0;

                        if !is_transient {
                            let mut rect = RECT::default();
                            let dwm_res = DwmGetWindowAttribute(
                                hwnd,
                                DWMWA_EXTENDED_FRAME_BOUNDS,
                                &mut rect as *mut _ as *mut _,
                                std::mem::size_of::<RECT>() as u32,
                            );
                            let has_rect =
                                dwm_res.is_ok() || GetWindowRect(hwnd, &mut rect).is_ok();

                            if has_rect {
                                let h_monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
                                let mut mi = MONITORINFO {
                                    cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                                    ..Default::default()
                                };

                                if GetMonitorInfoA(h_monitor, &mut mi).as_bool() {
                                    let screen_rect = mi.rcMonitor;
                                    let is_primary = is_primary_monitor(mi.dwFlags);
                                    let is_maximized =
                                        IsZoomed(hwnd).as_bool() || (style & WS_MAXIMIZE.0) != 0;
                                    let is_maximized_standard =
                                        is_maximized && (style & WS_CAPTION.0) != 0;

                                    let mut is_client_fullscreen = false;
                                    let mut client_rect = RECT::default();
                                    if GetClientRect(hwnd, &mut client_rect).is_ok() {
                                        let mut top_left = POINT {
                                            x: client_rect.left,
                                            y: client_rect.top,
                                        };
                                        let mut bottom_right = POINT {
                                            x: client_rect.right,
                                            y: client_rect.bottom,
                                        };
                                        let _ = ClientToScreen(hwnd, &mut top_left);
                                        let _ = ClientToScreen(hwnd, &mut bottom_right);

                                        is_client_fullscreen = top_left.x <= screen_rect.left
                                            && top_left.y <= screen_rect.top
                                            && bottom_right.x >= screen_rect.right
                                            && bottom_right.y >= screen_rect.bottom;
                                    }

                                    let is_matches_screen = rect.left <= screen_rect.left
                                        && rect.top <= screen_rect.top
                                        && rect.right >= screen_rect.right
                                        && rect.bottom >= screen_rect.bottom;

                                    // Truly fullscreen means client covers screen, OR window matches screen but is not just a standard maximized window
                                    current_is_fs = is_primary
                                        && (is_client_fullscreen || is_matches_screen)
                                        && !is_maximized_standard;

                                    if is_primary && (current_is_fs || is_maximized) {
                                        should_overlap = true;
                                        should_notch_overlap = true;
                                        // Standard maximized windows leave the dock's
                                        // reserved strip empty on both sides, so the dock
                                        // can stretch to a full taskbar. True fullscreen
                                        // windows cover the screen and should not.
                                        should_maximized = is_maximized && !current_is_fs;
                                    } else if is_primary {
                                        should_overlap = false;
                                        if let Ok(dock_rect_lock) = DOCK_RECT.lock() {
                                            if let Some(dr) = *dock_rect_lock {
                                                let scale = cached_scale;
                                                let d_left = (dr.x as f64 * scale) as i32;
                                                let d_right =
                                                    d_left + (dr.width as f64 * scale) as i32;
                                                let res_h = (crate::utils::get_dock_reserved_logical_height(&handle_visibility) * (scale / cached_scale.max(0.1))) as i32;
                                                let trigger_y = screen_rect.bottom - res_h;

                                                if rect.left < d_right - 4
                                                    && rect.right > d_left + 4
                                                    && rect.bottom > trigger_y + 4
                                                {
                                                    should_overlap = true;
                                                }
                                            }
                                        }

                                        if let Ok(notch_rect_lock) = NOTCH_RECT.lock() {
                                            if let Some(nr) = *notch_rect_lock {
                                                let scale = cached_scale;
                                                let n_left = (nr.x as f64 * scale) as i32;
                                                let n_right =
                                                    n_left + (nr.width as f64 * scale) as i32;
                                                let res_h = (36.0 * scale) as i32;
                                                let trigger_y = screen_rect.top + res_h;

                                                if rect.left < n_right - 4
                                                    && rect.right > n_left + 4
                                                    && rect.top < trigger_y - 4
                                                {
                                                    should_notch_overlap = true;
                                                }
                                            }
                                        }
                                    }

                                    // Multi-monitor notch overlap: evaluate overlap per monitor
                                    if let Ok(notch_hwnds) = crate::state::NOTCH_HWNDS.lock() {
                                        for (label, hwnd_val) in notch_hwnds.iter() {
                                            let notch_hwnd = HWND(*hwnd_val as *mut _);
                                            let notch_hmon = MonitorFromWindow(notch_hwnd, MONITOR_DEFAULTTONEAREST);

                                            if h_monitor == notch_hmon {
                                                let mut this_notch_overlap = false;
                                                if is_maximized || is_matches_screen || is_client_fullscreen {
                                                    this_notch_overlap = true;
                                                } else {
                                                    let mut notch_win_rect = RECT::default();
                                                    let _ = GetWindowRect(notch_hwnd, &mut notch_win_rect);
                                                    let notch_scale = windows::Win32::UI::HiDpi::GetDpiForWindow(notch_hwnd) as f64 / 96.0;
                                                    let nr_opt = crate::state::NOTCH_RECTS
                                                        .lock()
                                                        .ok()
                                                        .and_then(|m| m.get(label).copied())
                                                        .or_else(|| NOTCH_RECT.lock().ok().and_then(|g| *g));

                                                    if let Some(nr) = nr_opt {
                                                        let n_left = notch_win_rect.left + (nr.x as f64 * notch_scale) as i32;
                                                        let n_right = n_left + (nr.width as f64 * notch_scale) as i32;
                                                        let res_h = (36.0 * notch_scale) as i32;
                                                        let trigger_y = screen_rect.top + res_h;

                                                        if rect.left < n_right - 4
                                                            && rect.right > n_left + 4
                                                            && rect.top < trigger_y - 4
                                                        {
                                                            this_notch_overlap = true;
                                                        }
                                                    }
                                                }

                                                let prev = notch_overlap_per_window.get(label).copied();
                                                if prev != Some(this_notch_overlap) || last_emit.elapsed() >= Duration::from_secs(3) {
                                                    notch_overlap_per_window.insert(label.clone(), this_notch_overlap);
                                                    let _ = handle_visibility.emit_to(label, "notch-overlap", serde_json::json!({
                                                        "target": label,
                                                        "overlapped": this_notch_overlap
                                                    }));
                                                    if label == "main" {
                                                        should_notch_overlap = this_notch_overlap;
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    // Multi-monitor dock overlap & maximized: evaluate per monitor
                                    if let Ok(dock_hwnds) = crate::state::DOCK_HWNDS.lock() {
                                        for (label, hwnd_val) in dock_hwnds.iter() {
                                            let dock_hwnd = HWND(*hwnd_val as *mut _);
                                            let dock_hmon = MonitorFromWindow(dock_hwnd, MONITOR_DEFAULTTONEAREST);
                                            if h_monitor != dock_hmon {
                                                continue;
                                            }
                                            let this_dock_visible = handle_visibility
                                                .get_webview_window(label)
                                                .is_some_and(|w| w.is_visible().unwrap_or(false));
                                            let this_is_fs =
                                                (is_client_fullscreen || is_matches_screen) && !is_maximized_standard;
                                            let this_dock_maximized = is_maximized && !this_is_fs;
                                            let mut this_dock_overlap = false;
                                            if this_dock_visible {
                                                if this_is_fs || is_maximized {
                                                    this_dock_overlap = true;
                                                } else {
                                                    let mut dock_win_rect = RECT::default();
                                                    let _ = GetWindowRect(dock_hwnd, &mut dock_win_rect);
                                                    let dock_scale = windows::Win32::UI::HiDpi::GetDpiForWindow(dock_hwnd) as f64 / 96.0;
                                                    let dr_opt = crate::state::DOCK_RECTS
                                                        .lock()
                                                        .ok()
                                                        .and_then(|m| m.get(label).copied())
                                                        .or_else(|| DOCK_RECT.lock().ok().and_then(|g| *g));
                                                    if let Some(dr) = dr_opt {
                                                        let res = (crate::utils::get_dock_reserved_logical_height(&handle_visibility) * dock_scale) as i32;
                                                        let d_left = dock_win_rect.left + (dr.x as f64 * dock_scale) as i32;
                                                        let d_top = dock_win_rect.top + (dr.y as f64 * dock_scale) as i32;
                                                        let d_right = d_left + (dr.width as f64 * dock_scale) as i32;
                                                        let d_bottom = d_top + (dr.height as f64 * dock_scale) as i32;
                                                        match crate::utils::dock_position(&handle_visibility) {
                                                            "left" => {
                                                                if rect.top < d_bottom - 4
                                                                    && rect.bottom > d_top + 4
                                                                    && rect.left < screen_rect.left + res - 4
                                                                {
                                                                    this_dock_overlap = true;
                                                                }
                                                            }
                                                            "right" => {
                                                                if rect.top < d_bottom - 4
                                                                    && rect.bottom > d_top + 4
                                                                    && rect.right > screen_rect.right - res + 4
                                                                {
                                                                    this_dock_overlap = true;
                                                                }
                                                            }
                                                            _ => {
                                                                let trigger_y = screen_rect.bottom - res;
                                                                if rect.left < d_right - 4
                                                                    && rect.right > d_left + 4
                                                                    && rect.bottom > trigger_y + 4
                                                                {
                                                                    this_dock_overlap = true;
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                            let prev_ov = dock_overlap_per_window.get(label).copied();
                                            if prev_ov != Some(this_dock_overlap) || last_emit.elapsed() >= Duration::from_secs(3) {
                                                dock_overlap_per_window.insert(label.clone(), this_dock_overlap);
                                                let _ = handle_visibility.emit_to(label, "dock-overlap", serde_json::json!({
                                                    "target": label,
                                                    "overlapped": this_dock_overlap
                                                }));
                                            }
                                            let prev_max = dock_maximized_per_window.get(label).copied();
                                            if prev_max != Some(this_dock_maximized) || last_emit.elapsed() >= Duration::from_secs(3) {
                                                dock_maximized_per_window.insert(label.clone(), this_dock_maximized);
                                                let _ = handle_visibility.emit_to(label, "dock-maximized", serde_json::json!({
                                                    "target": label,
                                                    "maximized": this_dock_maximized
                                                }));
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            should_overlap = false;
                            current_is_fs = false;
                        }
                    }
                } else {
                    last_hwnd = hwnd;
                    should_overlap = false;
                    current_is_fs = false;
                    is_known_shell = false;
                }

                let fg_exe_lower = if !hwnd.0.is_null() {
                    let mut fg_pid = 0u32;
                    GetWindowThreadProcessId(hwnd, Some(&mut fg_pid));
                    if fg_pid != 0 && fg_pid != my_process_id {
                        super::mouse_interaction::process_name_for_pid(fg_pid)
                            .map(|s| s.to_ascii_lowercase())
                            .unwrap_or_default()
                    } else {
                        String::new()
                    }
                } else {
                    String::new()
                };

                let raw_is_fs = current_is_fs;
                let (suppress_notch, suppress_dock, suppress_overlays, suppress_mouse) =
                    if !fg_exe_lower.is_empty() {
                        if let Some(raw) =
                            crate::utils::get_setting_str(&handle_visibility, "helium-app-rules")
                        {
                            if raw != cached_rules_raw {
                                cached_rules = parse_app_rules(&raw);
                                cached_rules_raw = raw;
                            }
                            evaluate_parsed_app_rules(&cached_rules, &fg_exe_lower, raw_is_fs)
                        } else {
                            (false, false, false, false)
                        }
                    } else {
                        (false, false, false, false)
                    };
                crate::state::APP_RULE_SUPPRESS_NOTCH.store(suppress_notch, Ordering::Relaxed);
                crate::state::APP_RULE_SUPPRESS_DOCK.store(suppress_dock, Ordering::Relaxed);
                crate::state::APP_RULE_SUPPRESS_OVERLAYS
                    .store(suppress_overlays, Ordering::Relaxed);
                crate::state::APP_RULE_SUPPRESS_MOUSE.store(suppress_mouse, Ordering::Relaxed);
                if suppress_notch {
                    should_notch_overlap = true;
                }
                if suppress_dock {
                    should_overlap = true;
                }

                if fg_exe_lower != last_fg_exe_for_auto {
                    last_fg_exe_for_auto = fg_exe_lower.clone();
                    crate::automations::on_foreground_app_changed(&handle_visibility, &fg_exe_lower);
                }

                if !fg_exe_lower.is_empty() {
                    if let Some(raw_excluded) =
                        crate::utils::get_setting_str(&handle_visibility, "helium-excluded-apps")
                    {
                        let excluded = parse_excluded_apps(&raw_excluded);
                        if !excluded.is_empty() && is_exe_excluded(&fg_exe_lower, &excluded) {
                            current_is_fs = true;
                            should_overlap = true;
                            should_notch_overlap = true;
                        }
                    }
                }

                power_check_ticks += 1;
                if power_check_ticks >= 20 {
                    power_check_ticks = 0;
                    battery_saver = is_battery_saver_active();
                }
                workstation_locked = is_lock_screen_exe(&fg_exe_lower, hwnd.0.is_null());

                // Only report dock overlap when the dock window is actually visible.
                // On autostart, the overlap thread starts before init_dock shows the window,
                // and without this guard it emits dock-overlap:true which hides the dock
                // right after init_dock emits dock-overlap:false.
                let dock_visible = handle_visibility
                    .get_webview_window("dock")
                    .is_some_and(|w| w.is_visible().unwrap_or(false));
                let effective_dock_overlap = should_overlap && dock_visible;

                // Update overlap state
                CURRENT_DOCK_OVERLAP.store(
                    if effective_dock_overlap { 1 } else { 0 },
                    Ordering::Relaxed,
                );
                CURRENT_NOTCH_OVERLAP
                    .store(if should_notch_overlap { 1 } else { 0 }, Ordering::Relaxed);
                CURRENT_FOREGROUND_FULLSCREEN.store(current_is_fs, Ordering::Relaxed);

                let no_dock_hwnds = crate::state::DOCK_HWNDS
                    .lock()
                    .map(|g| g.is_empty())
                    .unwrap_or(true);
                let periodic_emit = last_emit.elapsed() >= Duration::from_secs(3);
                if no_dock_hwnds && (Some(effective_dock_overlap) != last_dock_overlap || periodic_emit) {
                    let _ = handle_visibility.emit("dock-overlap", effective_dock_overlap);
                    last_dock_overlap = Some(effective_dock_overlap);
                }

                let no_notch_hwnds = crate::state::NOTCH_HWNDS
                    .lock()
                    .map(|g| g.is_empty())
                    .unwrap_or(true);
                if no_notch_hwnds && (Some(should_notch_overlap) != last_notch_overlap || periodic_emit) {
                    let _ = handle_visibility.emit("notch-overlap", should_notch_overlap);
                    last_notch_overlap = Some(should_notch_overlap);
                }
                // Adaptive dock signal: a standard maximized foreground window.
                // Unlike dock-overlap this is not guarded by dock visibility, so
                // init_dock can emit the current value when the dock is enabled.
                CURRENT_FOREGROUND_MAXIMIZED.store(should_maximized, Ordering::Relaxed);
                if no_dock_hwnds && (Some(should_maximized) != last_dock_maximized || periodic_emit) {
                    let _ = handle_visibility.emit("dock-maximized", should_maximized);
                    last_dock_maximized = Some(should_maximized);
                }
                if periodic_emit {
                    last_emit = Instant::now();
                }

                // Independent per-feature visibility for Notch & Dock
                let hide_notch = current_is_fs
                    || suppress_notch
                    || CAPTURE_UI_ACTIVE.load(Ordering::Relaxed);
                if hide_notch != last_notch_hidden {
                    let _ = handle_visibility.emit("notch-visibility-change", !hide_notch);
                    last_notch_hidden = hide_notch;
                }
                let hide_dock = current_is_fs || suppress_dock;
                if hide_dock != last_dock_hidden {
                    let _ = handle_visibility.emit("dock-visibility-change", !hide_dock);
                    last_dock_hidden = hide_dock;
                }

                // Update full-screen visibility (hides TopBar/Corners)
                if current_is_fs && last_visible {
                    let _ = tx_clone.send(SystemCommand::ToggleVisibility(false));
                    last_visible = false;
                } else if !current_is_fs && !last_visible {
                    let _ = tx_clone.send(SystemCommand::ToggleVisibility(true));
                    last_visible = true;
                }

                osd_sync_ticks += 1;
                if osd_sync_ticks >= 10 {
                    osd_sync_ticks = 0;
                    sync_native_osd(&handle_visibility);
                }

                // Enforce native taskbar hiding (periodic check)
                if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
                    && (refresh_taskbar_owner() || any_native_taskbar_visible())
                {
                    set_taskbar_visibility(false, false);
                }
            }

            // Capture UI state is event-driven: WinEvent callbacks set the
            // recheck flag on top-level window show/hide/destroy and foreground
            // changes, so the scan below only runs when something changed
            // (throttled to coalesce bursts of window events).
            let scan_now = now_ms();
            if CAPTURE_RECHECK.load(Ordering::Relaxed)
                && scan_now - CAPTURE_LAST_SCAN_MS.load(Ordering::Relaxed) >= 80
            {
                CAPTURE_RECHECK.store(false, Ordering::Relaxed);
                CAPTURE_LAST_SCAN_MS.store(scan_now, Ordering::Relaxed);
                let active = is_capture_ui_present();
                if active != CAPTURE_UI_ACTIVE.load(Ordering::Relaxed) {
                    CAPTURE_UI_ACTIVE.store(active, Ordering::Relaxed);
                    apply_capture_ui_state(&handle_visibility, active);
                }
            }
            let poll_ms = compute_visibility_poll_ms(workstation_locked, battery_saver);
            std::thread::sleep(std::time::Duration::from_millis(poll_ms));
        }
    });

    tx
}

fn set_physical_monitors_brightness(brightness: u32) {
    unsafe {
        use windows::core::BOOL;
        use windows::Win32::Foundation::{LPARAM, RECT};
        use windows::Win32::Graphics::Gdi::{EnumDisplayMonitors, HDC, HMONITOR};

        unsafe extern "system" fn monitor_enum_proc(
            hmonitor: HMONITOR,
            _: HDC,
            _: *mut RECT,
            lparam: LPARAM,
        ) -> BOOL {
            let brightness = lparam.0 as u32;
            #[repr(C)]
            #[derive(Clone, Copy)]
            struct PHYSICAL_MONITOR {
                h_physical_monitor: usize,
                sz_physical_monitor_description: [u16; 128],
            }
            #[link(name = "dxva2")]
            extern "system" {
                fn GetNumberOfPhysicalMonitorsFromHMONITOR(
                    hMonitor: HMONITOR,
                    pdwNumberOfPhysicalMonitors: *mut u32,
                ) -> BOOL;
                fn GetPhysicalMonitorsFromHMONITOR(
                    hMonitor: HMONITOR,
                    dwPhysicalMonitorArraySize: u32,
                    pPhysicalMonitorArray: *mut PHYSICAL_MONITOR,
                ) -> BOOL;
                fn DestroyPhysicalMonitors(
                    dwPhysicalMonitorArraySize: u32,
                    pPhysicalMonitorArray: *mut PHYSICAL_MONITOR,
                ) -> BOOL;
                fn SetMonitorBrightness(hMonitor: usize, dwNewBrightness: u32) -> BOOL;
            }

            let mut count = 0u32;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(hmonitor, &mut count).as_bool() && count > 0
            {
                let mut monitors = vec![std::mem::zeroed::<PHYSICAL_MONITOR>(); count as usize];
                if GetPhysicalMonitorsFromHMONITOR(hmonitor, count, monitors.as_mut_ptr()).as_bool()
                {
                    for mon in &monitors {
                        if mon.h_physical_monitor != 0 {
                            let _ = SetMonitorBrightness(mon.h_physical_monitor, brightness);
                        }
                    }
                    let _ = DestroyPhysicalMonitors(count, monitors.as_mut_ptr());
                }
            }
            true.into()
        }

        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(monitor_enum_proc),
            LPARAM(brightness as isize),
        );
    }
}

/// Explorer-owned windows that host the Windows 11 volume/brightness flyout.
/// The flyout lives in a small, non-activating `XamlExplorerHostIslandWindow`;
/// the same class also hosts full-screen surfaces (Alt+Tab, Task View), which
/// the size check excludes.
fn native_osd_windows() -> Vec<HWND> {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowA, FindWindowExW, GetSystemMetrics, GetWindowRect, SM_CXSCREEN, SM_CYSCREEN,
        WS_EX_NOACTIVATE,
    };
    let mut found = Vec::new();
    unsafe {
        let tray_class = windows::core::PCSTR(c"Shell_TrayWnd".as_ptr() as *const u8);
        let Ok(tray) = FindWindowA(tray_class, windows::core::PCSTR::null()) else {
            return found;
        };
        let mut explorer_pid = 0u32;
        GetWindowThreadProcessId(tray, Some(&mut explorer_pid));
        let (screen_w, screen_h) = (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));

        let mut after: Option<HWND> = None;
        while let Ok(hwnd) = FindWindowExW(
            None,
            after,
            windows::core::w!("XamlExplorerHostIslandWindow"),
            windows::core::PCWSTR::null(),
        ) {
            after = Some(hwnd);
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            let mut rect = RECT::default();
            let small = GetWindowRect(hwnd, &mut rect).is_ok()
                && (rect.right - rect.left) < screen_w / 2
                && (rect.bottom - rect.top) < screen_h / 2;
            if pid == explorer_pid && (ex_style & WS_EX_NOACTIVATE.0) != 0 && small {
                found.push(hwnd);
            }
        }
    }
    found
}

/// Laptop brightness keys bypass input hooks (the firmware changes brightness
/// and notifies the display driver directly), so unlike the volume keys they
/// cannot be swallowed to keep Windows from drawing its own flyout. While
/// Helium's overlay replaces it, the flyout host is kept fully transparent and
/// click-through instead; Explorer may still show it, but nothing is visible.
pub fn set_native_osd_suppressed(suppress: bool) {
    use windows::Win32::Foundation::COLORREF;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetLayeredWindowAttributes, SetLayeredWindowAttributes, SetWindowLongW, LWA_ALPHA,
        WS_EX_LAYERED, WS_EX_TRANSPARENT,
    };
    for hwnd in native_osd_windows() {
        unsafe {
            let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            let mut alpha = 255u8;
            // Explorer never makes this window layered itself, so a layered
            // window at alpha 0 is Helium's doing, including from a crashed run.
            let suppressed = (ex_style & WS_EX_LAYERED.0) != 0
                && GetLayeredWindowAttributes(hwnd, None, Some(&mut alpha), None).is_ok()
                && alpha == 0;
            if suppress && !suppressed {
                SetWindowLongW(
                    hwnd,
                    GWL_EXSTYLE,
                    (ex_style | WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0) as i32,
                );
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 0, LWA_ALPHA);
            } else if !suppress && suppressed {
                let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
                SetWindowLongW(
                    hwnd,
                    GWL_EXSTYLE,
                    (ex_style & !(WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0)) as i32,
                );
            }
        }
    }
}

/// The volume and brightness flyouts share one host window, so it is only
/// suppressed while Helium replaces both. With either overlay turned off, the
/// user asked for the native flyout and it must stay visible.
fn sync_native_osd(app_handle: &AppHandle) {
    let enabled = |key: &str| {
        get_setting_str(app_handle, key)
            .map(|v| v != "false")
            .unwrap_or(true)
    };
    set_native_osd_suppressed(
        enabled("helium-brightness-overlay-enabled") && enabled("helium-volume-overlay-enabled"),
    );
}

pub fn setup_brightness_worker() {
    let (tx, rx) = channel::<u32>();
    let _ = BRIGHTNESS_SENDER.set(tx);
    std::thread::spawn(move || unsafe {
        // Direct WMI COM + DXVA2 implementation (zero child processes spawned).
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoSetProxyBlanket, CoUninitialize, CLSCTX_ALL,
            COINIT_MULTITHREADED, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL, RPC_C_IMP_LEVEL_IMPERSONATE,
        };
        use windows::Win32::System::Variant::{VariantClear, VARENUM, VARIANT};
        use windows::Win32::System::Wmi::{
            IWbemClassObject, IWbemLocator, WbemLocator, WBEM_GENERIC_FLAG_TYPE,
        };

        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);

        let locator: IWbemLocator = match CoCreateInstance(&WbemLocator, None, CLSCTX_ALL) {
            Ok(l) => l,
            Err(_) => {
                CoUninitialize();
                return;
            }
        };
        let ns = windows::core::BSTR::from("root\\WMI");
        let empty_bstr = windows::core::BSTR::new();
        let services = match locator.ConnectServer(
            &ns,
            &empty_bstr,
            &empty_bstr,
            &empty_bstr,
            0,
            &empty_bstr,
            None,
        ) {
            Ok(s) => s,
            Err(_) => {
                CoUninitialize();
                return;
            }
        };

        // Without impersonation on the proxy, WMI rejects the query with
        // WBEM_E_ACCESS_DENIED whenever process-wide COM security was not
        // initialized for it, so every write was silently dropped.
        // 10 = RPC_C_AUTHN_WINNT, 0 = RPC_C_AUTHZ_NONE (Win32_System_Rpc is not enabled).
        let _ = CoSetProxyBlanket(
            &services,
            10,
            0,
            windows::core::PCWSTR::null(),
            RPC_C_AUTHN_LEVEL_CALL,
            RPC_C_IMP_LEVEL_IMPERSONATE,
            None,
            EOAC_NONE,
        );

        // GetMethod only works on the class definition; on an instance it
        // fails with WBEM_E_ILLEGAL_OPERATION. Resolve the input signature once.
        let set_brightness_params = {
            let mut class_def: Option<IWbemClassObject> = None;
            let mut in_cls: Option<IWbemClassObject> = None;
            if services
                .GetObject(
                    &windows::core::BSTR::from("WmiMonitorBrightnessMethods"),
                    WBEM_GENERIC_FLAG_TYPE(0),
                    None,
                    Some(&mut class_def),
                    None,
                )
                .is_ok()
            {
                if let Some(ref class_def) = class_def {
                    let _ = class_def.GetMethod(
                        windows::core::w!("WmiSetBrightness"),
                        0i32,
                        &mut in_cls,
                        std::ptr::null_mut(),
                    );
                }
            }
            in_cls
        };

        while let Ok(mut brightness) = rx.recv() {
            // A slider drag queues a value per input event, and each write is
            // slow (WMI plus DDC/CI per monitor). Only the latest value matters.
            while let Ok(newer) = rx.try_recv() {
                brightness = newer;
            }
            let brightness = brightness.min(100);
            // 1. Laptop internal panel via WMI WmiMonitorBrightnessMethods
            let wql = windows::core::BSTR::from("WQL");
            let q = windows::core::BSTR::from("SELECT * FROM WmiMonitorBrightnessMethods");
            if let Ok(enum_obj) = services.ExecQuery(&wql, &q, WBEM_GENERIC_FLAG_TYPE(0), None) {
                let mut row = [None::<IWbemClassObject>; 1];
                let mut returned = 0u32;
                while enum_obj.Next(-1i32, &mut row, &mut returned).is_ok() && returned > 0 {
                    if let Some(obj) = row[0].take() {
                        let mut var = VARIANT::default();
                        if obj
                            .Get(windows::core::w!("__RELPATH"), 0i32, &mut var, None, None)
                            .is_ok()
                        {
                            let relpath_str = var.Anonymous.Anonymous.Anonymous.bstrVal.to_string();
                            let _ = VariantClear(&mut var);
                            if !relpath_str.is_empty() {
                                let obj_path = windows::core::BSTR::from(relpath_str.as_str());
                                let method_name = windows::core::BSTR::from("WmiSetBrightness");

                                if let Some(ref in_cls) = set_brightness_params {
                                    if let Ok(in_params) = in_cls.SpawnInstance(0i32) {
                                        let mut b_var = VARIANT::default();
                                        let b_anon = &mut b_var.Anonymous.Anonymous;
                                        b_anon.vt = VARENUM(17); // VT_UI1
                                        b_anon.Anonymous.bVal = brightness as u8;
                                        let _ = in_params.Put(
                                            windows::core::w!("Brightness"),
                                            0i32,
                                            &b_var,
                                            0,
                                        );

                                        let mut t_var = VARIANT::default();
                                        let t_anon = &mut t_var.Anonymous.Anonymous;
                                        t_anon.vt = VARENUM(3); // VT_I4
                                        t_anon.Anonymous.lVal = 0i32;
                                        let _ = in_params.Put(
                                            windows::core::w!("Timeout"),
                                            0i32,
                                            &t_var,
                                            0,
                                        );

                                        let _ = services.ExecMethod(
                                            &obj_path,
                                            &method_name,
                                            WBEM_GENERIC_FLAG_TYPE(0),
                                            None,
                                            Some(&in_params),
                                            None,
                                            None,
                                        );
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 2. Desktop external monitor via Physical Monitor API (DXVA2 DDC/CI)
            set_physical_monitors_brightness(brightness);
        }
        CoUninitialize();
    });
}

#[derive(Debug, serde::Deserialize)]
pub(super) struct AppSuppressionRule {
    exe: String,
    #[serde(default)]
    when: String,
    #[serde(default, rename = "disableNotch")]
    disable_notch: bool,
    #[serde(default, rename = "disableDock")]
    disable_dock: bool,
    #[serde(default, rename = "disableOverlays")]
    disable_overlays: bool,
    #[serde(default, rename = "disableMouse")]
    disable_mouse: bool,
}

pub(super) fn parse_app_rules(raw: &str) -> Vec<AppSuppressionRule> {
    if raw.trim().is_empty() {
        return Vec::new();
    }
    serde_json::from_str::<Vec<AppSuppressionRule>>(raw).unwrap_or_default()
}

pub(super) fn evaluate_parsed_app_rules(
    rules: &[AppSuppressionRule],
    fg_exe_lower: &str,
    is_fullscreen: bool,
) -> (bool, bool, bool, bool) {
    if fg_exe_lower.is_empty() || rules.is_empty() {
        return (false, false, false, false);
    }
    let fg_stem = fg_exe_lower.strip_suffix(".exe").unwrap_or(fg_exe_lower);
    let (mut notch, mut dock, mut overlays, mut mouse) = (false, false, false, false);
    for rule in rules {
        let norm = rule
            .exe
            .trim()
            .rsplit(['\\', '/'])
            .next()
            .unwrap_or("")
            .to_ascii_lowercase();
        if norm.is_empty() {
            continue;
        }
        let rule_stem = norm.strip_suffix(".exe").unwrap_or(&norm);
        if norm != fg_exe_lower && rule_stem != fg_stem {
            continue;
        }
        let when_match = if rule.when == "fullscreen" {
            is_fullscreen
        } else {
            true
        };
        if when_match {
            notch |= rule.disable_notch;
            dock |= rule.disable_dock;
            overlays |= rule.disable_overlays;
            mouse |= rule.disable_mouse;
        }
    }
    (notch, dock, overlays, mouse)
}

pub(super) fn parse_excluded_apps(raw: &str) -> Vec<String> {
    raw.split([',', ';', '\n', '\r'])
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect()
}

pub(super) fn is_exe_excluded(exe_lower: &str, excluded: &[String]) -> bool {
    if exe_lower.is_empty() || excluded.is_empty() {
        return false;
    }
    let stem = exe_lower.strip_suffix(".exe").unwrap_or(exe_lower);
    excluded.iter().any(|item| {
        let item_stem = item.strip_suffix(".exe").unwrap_or(item);
        item == exe_lower || (!item_stem.is_empty() && item_stem == stem)
    })
}

pub(super) fn is_lock_screen_exe(exe_lower: &str, hwnd_is_null: bool) -> bool {
    hwnd_is_null || exe_lower == "lockapp.exe" || exe_lower == "logonui.exe"
}

pub(super) fn compute_visibility_poll_ms(workstation_locked: bool, battery_saver: bool) -> u64 {
    if workstation_locked {
        1500
    } else if battery_saver {
        450
    } else {
        150
    }
}

pub(super) fn compute_brightness_poll_ms(battery_saver: bool) -> u64 {
    if battery_saver {
        5000
    } else {
        1500
    }
}

fn is_battery_saver_active() -> bool {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut status).is_ok() && status.SystemStatusFlag == 1 }
}

#[cfg(test)]
mod tests {
    use super::{
        compute_brightness_poll_ms, compute_visibility_poll_ms, is_exe_excluded,
        is_lock_screen_exe, parse_excluded_apps,
    };

    #[test]
    fn parses_and_matches_excluded_apps() {
        let list = parse_excluded_apps(" Valorant.exe ; obs64 ,  \n  cs2.EXE ");
        assert_eq!(list, vec!["valorant.exe", "obs64", "cs2.exe"]);
        assert!(is_exe_excluded("valorant.exe", &list));
        assert!(is_exe_excluded("obs64.exe", &list));
        assert!(is_exe_excluded("cs2.exe", &list));
        assert!(!is_exe_excluded("chrome.exe", &list));
    }

    #[test]
    fn computes_power_and_lock_poll_intervals() {
        assert!(is_lock_screen_exe("", true));
        assert!(is_lock_screen_exe("lockapp.exe", false));
        assert!(is_lock_screen_exe("logonui.exe", false));
        assert!(!is_lock_screen_exe("explorer.exe", false));

        assert_eq!(compute_visibility_poll_ms(true, false), 1500);
        assert_eq!(compute_visibility_poll_ms(true, true), 1500);
        assert_eq!(compute_visibility_poll_ms(false, true), 450);
        assert_eq!(compute_visibility_poll_ms(false, false), 150);

        assert_eq!(compute_brightness_poll_ms(true), 5000);
        assert_eq!(compute_brightness_poll_ms(false), 1500);
    }
}
