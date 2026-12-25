use super::*;

static KEYBOARD_HOOK_APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
/// Physical Win key state, tracked so Win+1-9 can be claimed while the Win key
/// itself keeps flowing to the shell.
static WIN_KEY_DOWN: AtomicBool = AtomicBool::new(false);
/// Digit (1-9) of the currently held Win+Number combo, 0 when none. Key
/// auto-repeat re-fires the keydown; only the first press may toggle an app.
static WIN_NUMBER_HELD: AtomicU8 = AtomicU8::new(0);
/// Win is down and nothing else was pressed since: its release is a tap.
static WIN_TAP_ARMED: AtomicBool = AtomicBool::new(false);
static CTRL_ESC_HELD: AtomicBool = AtomicBool::new(false);
static PALETTE_ALT_SPACE_HELD: AtomicBool = AtomicBool::new(false);
/// Virtual key Microsoft documents as "unassigned", used as the mask key.
/// See `send_start_menu_mask`.
const MASK_VK: u16 = 0xE8;

/// Raw handle of the installed keyboard hook, 0 while none is installed.
static KEYBOARD_HOOK: AtomicIsize = AtomicIsize::new(0);

/// Win+1-9 and the Win key itself need a global keyboard hook: Explorer owns
/// them, so `RegisterHotKey` can't claim them. Volume and brightness keys are
/// left to Windows, and Helium's overlays follow the resulting changes instead.
/// The hook only exists while the dock replaces the taskbar and one of the two
/// is on, or dictation needs it; the rest of the time Helium doesn't see the
/// keyboard at all.
pub fn setup_keyboard_hook(app_handle: AppHandle) {
    let _ = KEYBOARD_HOOK_APP_HANDLE.set(app_handle.clone());
    std::thread::spawn(move || {
        // Exiting removes the hook with the process; never touch it mid-shutdown.
        while !SHUTTING_DOWN.load(Ordering::Relaxed) {
            let wanted = (NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed) && dock_win_number_enabled())
                || crate::start_menu::replaces_native()
                || crate::voice::wants_keyboard_hook();
            crate::start_menu::prepare();
            if wanted != (KEYBOARD_HOOK.load(Ordering::Relaxed) != 0) {
                // A low-level hook runs on the thread that installed it, which
                // needs a message loop, so install and remove it on the main thread.
                let _ = app_handle.run_on_main_thread(move || set_keyboard_hook(wanted));
            }
            std::thread::sleep(Duration::from_millis(500));
        }
    });
}

fn set_keyboard_hook(enabled: bool) {
    use windows::Win32::UI::WindowsAndMessaging::{UnhookWindowsHookEx, HHOOK, WH_KEYBOARD_LL};
    let current = KEYBOARD_HOOK.load(Ordering::Relaxed);
    unsafe {
        if enabled && current == 0 {
            if let Ok(hook) = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_hook_proc), None, 0) {
                KEYBOARD_HOOK.store(hook.0 as isize, Ordering::Relaxed);
            }
        } else if !enabled && current != 0 {
            let _ = UnhookWindowsHookEx(HHOOK(current as *mut _));
            KEYBOARD_HOOK.store(0, Ordering::Relaxed);
            WIN_KEY_DOWN.store(false, Ordering::Relaxed);
            WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
            WIN_TAP_ARMED.store(false, Ordering::Relaxed);
        }
    }
}

/// Maps the top-row digit keys `1`-`9` to the zero-based dock slot.
pub(super) fn win_number_index(vk: u16) -> Option<u8> {
    match vk {
        0x31..=0x39 => Some((vk - 0x31) as u8),
        _ => None,
    }
}

/// The dock's Win+Number replacement can be turned off in Settings > Dock.
fn dock_win_number_enabled() -> bool {
    let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get() else {
        return true;
    };
    crate::utils::get_setting_str(app, "helium-dock-win-number-enabled")
        .map(|v| v != "false")
        .unwrap_or(true)
}

/// Whether one of Helium's HUD overlays is enabled (`helium-volume-overlay-enabled`,
/// `helium-brightness-overlay-enabled`). With an overlay off, the matching keys
/// and the native flyout are left to Windows instead of being taken over.
pub(super) fn overlay_enabled(app: &AppHandle, key: &str) -> bool {
    crate::utils::get_setting_str(app, key)
        .map(|v| v != "false")
        .unwrap_or(true)
}

/// Physical Win state straight from the OS. The tracked flag can go stale when
/// a keyup is never delivered (secure desktop, keyboard unplugged, hook
/// timeout); without this check a stale flag would swallow digits forever.
fn win_key_physically_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LWIN, VK_RWIN};
    unsafe {
        (GetAsyncKeyState(VK_LWIN.0 as i32) as u16 & 0x8000) != 0
            || (GetAsyncKeyState(VK_RWIN.0 as i32) as u16 & 0x8000) != 0
    }
}

/// Explorer opens the Start menu when it only sees a Win keydown and keyup.
/// Swallowing a Win+Number combo would look exactly like that on Win release,
/// so a tap of an unassigned key is injected first — the same trick as
/// AutoHotkey's `#MenuMaskKey` — making the shell treat Win as a real modifier.
///
/// A lone Win tap that opens Helium's Start menu needs the mask in front of the
/// release that is waiting in the hook, so that caller sends `mask_inputs`
/// itself instead of from another thread.
fn send_start_menu_mask() {
    let inputs = mask_inputs();
    std::thread::spawn(move || send_inputs(&inputs));
}

fn send_inputs(inputs: &[windows::Win32::UI::Input::KeyboardAndMouse::INPUT]) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT};
    unsafe {
        SendInput(inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

fn mask_inputs() -> [windows::Win32::UI::Input::KeyboardAndMouse::INPUT; 2] {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        INPUT, INPUT_0, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY,
    };
    let mask = VIRTUAL_KEY(MASK_VK);
    [
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: mask,
                    wScan: 0,
                    dwFlags: Default::default(),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: windows::Win32::UI::Input::KeyboardAndMouse::INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: mask,
                    wScan: 0,
                    dwFlags: KEYEVENTF_KEYUP,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
    ]
}

/// Sends a Win tap or Ctrl+Esc to Helium's Start menu instead of Windows'.
/// True when the event must not go any further. Other programs' injected taps
/// (touchpad gestures, remote desktops) count too: they would open Start.
fn route_start_keys(vk: u16, is_down: bool) -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        VK_CONTROL, VK_ESCAPE, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
    };
    let is_win = vk == VK_LWIN.0 || vk == VK_RWIN.0;
    let modifier_held = is_vk_down(VK_CONTROL) || is_vk_down(VK_MENU) || is_vk_down(VK_SHIFT);
    // The system's key state still shows the moment before this event.
    let win_was_down = win_key_physically_down();
    let tapped = crate::start_menu::completes_win_tap(
        &WIN_TAP_ARMED,
        is_win,
        is_down,
        win_was_down,
        modifier_held,
    );
    let search = is_down && win_was_down && matches!(vk, 0x51 | 0x53);
    // Most keys end here, before the settings are looked at.
    if !(tapped || search || vk == VK_ESCAPE.0) || !crate::start_menu::replaces_native() {
        return false;
    }
    if tapped {
        send_inputs(&mask_inputs());
        crate::start_menu::toggle_from_keyboard();
        return false;
    }
    if search {
        crate::start_menu::note_search_shortcut();
    }
    if vk == VK_ESCAPE.0 {
        if !is_down {
            CTRL_ESC_HELD.store(false, Ordering::Relaxed);
        } else if is_vk_down(VK_CONTROL)
            && !is_vk_down(VK_SHIFT)
            && !is_vk_down(VK_MENU)
            && !win_was_down
        {
            if !CTRL_ESC_HELD.swap(true, Ordering::Relaxed) {
                crate::start_menu::toggle_from_keyboard();
            }
            return true;
        }
    }
    false
}

/// Hands the slot to the dock window, whose click handler already knows how to
/// focus a running window or launch a pinned app.
fn emit_dock_win_number(index: u8) {
    let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get().cloned() else {
        return;
    };
    // Never block the input pipeline on WebView IPC.
    tauri::async_runtime::spawn(async move {
        let _ = app.emit_to("dock", "dock-win-number", index);
    });
}

pub(super) fn is_palette_shortcut(
    vk: u16,
    alt_down: bool,
    ctrl_down: bool,
    shift_down: bool,
    win_down: bool,
) -> bool {
    vk == windows::Win32::UI::Input::KeyboardAndMouse::VK_SPACE.0
        && alt_down
        && !ctrl_down
        && !shift_down
        && !win_down
}

fn notch_palette_enabled(app: &AppHandle) -> bool {
    overlay_enabled(app, "helium-notch-enabled")
        && overlay_enabled(app, "helium-notch-palette-enabled")
}

fn emit_palette_toggle() {
    let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get().cloned() else {
        return;
    };
    tauri::async_runtime::spawn(async move {
        let _ = app.emit_to("main", "notch-toggle-palette", ());
    });
}

unsafe extern "system" fn keyboard_hook_proc(
    code: i32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        VIRTUAL_KEY, VK_CONTROL, VK_LWIN, VK_RWIN, VK_SHIFT, VK_SPACE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        KBDLLHOOKSTRUCT, LLKHF_ALTDOWN, LLKHF_INJECTED, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN,
        WM_SYSKEYUP,
    };
    if code >= 0 {
        let kb = *(lparam.0 as *const KBDLLHOOKSTRUCT);
        let vk_code = VIRTUAL_KEY(kb.vkCode as u16);
        let is_down = wparam.0 == WM_KEYDOWN as usize || wparam.0 == WM_SYSKEYDOWN as usize;
        let is_up = wparam.0 == WM_KEYUP as usize || wparam.0 == WM_SYSKEYUP as usize;

        if (kb.flags.0 & LLKHF_INJECTED.0) == 0
            && crate::voice::swallows_repeat(vk_code.0, is_down)
        {
            return windows::Win32::Foundation::LRESULT(1);
        }

        if (is_down || is_up) && route_start_keys(vk_code.0, is_down) {
            return windows::Win32::Foundation::LRESULT(1);
        }

        // Only physical presses drive the Win+Number replacement; injected
        // events (our own Start taps and mask key) must not re-enter it.
        if (kb.flags.0 & LLKHF_INJECTED.0) == 0 {
            if crate::voice::handle_low_level_key(vk_code.0, is_down, is_up) {
                send_start_menu_mask();
            }
            if is_down
                && vk_code == windows::Win32::UI::Input::KeyboardAndMouse::VK_ESCAPE
                && crate::converter::CONVERTER_OVERLAY_OPEN.load(Ordering::Relaxed)
            {
                if let Some(app) = KEYBOARD_HOOK_APP_HANDLE
                    .get()
                    .or_else(|| MOUSE_HOOK_APP_HANDLE.get())
                {
                    crate::converter::request_close_converter_overlay_once(app);
                }
            }
            if crate::converter::CONVERTER_OVERLAY_OPEN.load(Ordering::Relaxed) {
                if let Some(app) = KEYBOARD_HOOK_APP_HANDLE
                    .get()
                    .or_else(|| MOUSE_HOOK_APP_HANDLE.get())
                {
                    if crate::converter::handle_converter_flip_key(vk_code.0, is_down, is_up, app) {
                        return windows::Win32::Foundation::LRESULT(1);
                    }
                }
            }
            if vk_code == VK_SPACE {
                if is_up {
                    PALETTE_ALT_SPACE_HELD.store(false, Ordering::Relaxed);
                } else if is_down
                    && is_palette_shortcut(
                        vk_code.0,
                        (kb.flags.0 & LLKHF_ALTDOWN.0) != 0,
                        is_vk_down(VK_CONTROL),
                        is_vk_down(VK_SHIFT),
                        WIN_KEY_DOWN.load(Ordering::Relaxed) || win_key_physically_down(),
                    )
                {
                    if let Some(app) = KEYBOARD_HOOK_APP_HANDLE.get() {
                        if notch_palette_enabled(app) {
                            if !PALETTE_ALT_SPACE_HELD.swap(true, Ordering::Relaxed) {
                                emit_palette_toggle();
                            }
                            return windows::Win32::Foundation::LRESULT(1);
                        }
                    }
                }
            }
            if vk_code == VK_LWIN || vk_code == VK_RWIN {
                if is_down {
                    WIN_KEY_DOWN.store(true, Ordering::Relaxed);
                    // A fresh Win press always starts a fresh combo, even if the
                    // previous digit's keyup was missed.
                    WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
                } else if is_up {
                    WIN_KEY_DOWN.store(false, Ordering::Relaxed);
                    WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
                }
            } else if WIN_KEY_DOWN.load(Ordering::Relaxed) {
                if let Some(index) = win_number_index(vk_code.0) {
                    let slot = index + 1;
                    if is_up {
                        let _ = WIN_NUMBER_HELD.compare_exchange(
                            slot,
                            0,
                            Ordering::Relaxed,
                            Ordering::Relaxed,
                        );
                    } else if is_down {
                        if !win_key_physically_down() {
                            WIN_KEY_DOWN.store(false, Ordering::Relaxed);
                            WIN_NUMBER_HELD.store(0, Ordering::Relaxed);
                        } else if NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
                            && dock_win_number_enabled()
                        {
                            if WIN_NUMBER_HELD.swap(slot, Ordering::Relaxed) != slot {
                                send_start_menu_mask();
                                emit_dock_win_number(index);
                            }
                            return windows::Win32::Foundation::LRESULT(1);
                        }
                    }
                }
            }
        }
    }
    windows::Win32::UI::WindowsAndMessaging::CallNextHookEx(None, code, wparam, lparam)
}

pub fn setup_taskbar_hook() {
    unsafe {
        use windows::Win32::UI::Accessibility::SetWinEventHook;
        use windows::Win32::UI::WindowsAndMessaging::{
            EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_SHOW, WINEVENT_OUTOFCONTEXT,
        };

        // Hook both "Show" and "Location Change" (happen when maximizing/switching apps)
        let _show_hook = SetWinEventHook(
            EVENT_OBJECT_SHOW,
            EVENT_OBJECT_SHOW,
            None,
            Some(taskbar_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _loc_hook = SetWinEventHook(
            EVENT_OBJECT_LOCATIONCHANGE,
            EVENT_OBJECT_LOCATIONCHANGE,
            None,
            Some(taskbar_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
    }
}

pub(super) static WINDOW_CHANGE_APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
static LAST_WINDOW_CHANGE_MS: AtomicI64 = AtomicI64::new(0);

pub fn setup_window_change_hook(app_handle: AppHandle) {
    unsafe {
        let _ = WINDOW_CHANGE_APP_HANDLE.set(app_handle);

        use windows::Win32::UI::Accessibility::SetWinEventHook;
        use windows::Win32::UI::WindowsAndMessaging::{
            EVENT_OBJECT_CREATE, EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, EVENT_OBJECT_SHOW,
            WINEVENT_OUTOFCONTEXT,
        };

        // Hook create and destroy events for top-level windows
        let _create_hook = SetWinEventHook(
            EVENT_OBJECT_CREATE,
            EVENT_OBJECT_CREATE,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _destroy_hook = SetWinEventHook(
            EVENT_OBJECT_DESTROY,
            EVENT_OBJECT_DESTROY,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        // Hook show/hide events (fires when windows become visible/invisible)
        let _show_hook = SetWinEventHook(
            EVENT_OBJECT_SHOW,
            EVENT_OBJECT_SHOW,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _hide_hook = SetWinEventHook(
            EVENT_OBJECT_HIDE,
            EVENT_OBJECT_HIDE,
            None,
            Some(window_change_event_proc),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );

        // Store hooks to prevent them from being dropped
        Box::leak(Box::new(_create_hook));
    }
}

unsafe extern "system" fn window_change_event_proc(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    id_child: i32,
    _event_thread: u32,
    _ms_event_time: u32,
) {
    if hwnd.0.is_null() {
        return;
    }

    // WinEvent reports child controls under a valid parent HWND too. Their
    // create/show/hide activity is not an app-window change and can otherwise
    // queue hundreds of dock rescans during slider interaction.
    if id_object != 0 || id_child != 0 {
        return;
    }

    // A top-level window appeared/disappeared (or focus moved): capture UI
    // state may have changed. Cheap flag; the worker thread does the scan.
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            EVENT_OBJECT_DESTROY, EVENT_OBJECT_HIDE, EVENT_OBJECT_SHOW,
        };
        if event == EVENT_OBJECT_SHOW || event == EVENT_OBJECT_HIDE || event == EVENT_OBJECT_DESTROY
        {
            CAPTURE_RECHECK.store(true, Ordering::Relaxed);
        }
    }

    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameA, GetWindowLongW, GetWindowThreadProcessId, IsWindow, GWL_EXSTYLE,
        WS_EX_TOOLWINDOW,
    };

    if !IsWindow(Some(hwnd)).as_bool() {
        // A destroyed window is no longer queryable, but the dock still needs
        // to remove its app. Other notifications with an invalid HWND are stale.
        if event != windows::Win32::UI::WindowsAndMessaging::EVENT_OBJECT_DESTROY {
            return;
        }
    } else {
        // Windows recreates its native volume/brightness flyout during slider
        // changes. It is not a taskbar app.
        let mut class_name = [0u8; 256];
        let len = GetClassNameA(hwnd, &mut class_name);
        if &class_name[..len as usize] == b"NativeHWNDHost"
            || &class_name[..len as usize] == b"#32768"
        {
            return;
        }

        // Skip tool windows (docks, trays, etc.) and our own process.
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
            return;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == std::process::id() {
            return;
        }
    }

    // Debounce bursts: closing a window (especially a UWP app) emits several
    // show/hide/destroy events within milliseconds. Every event stores its
    // timestamp and schedules an emit; only the newest one actually fires, so
    // the final state of a burst is always reported. Dropping the trailing
    // events would leave closed apps visible in the dock.
    let now = crate::utils::get_now_ms();
    LAST_WINDOW_CHANGE_MS.store(now, Ordering::Relaxed);

    if let Some(app_handle) = WINDOW_CHANGE_APP_HANDLE.get().cloned() {
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(tokio::time::Duration::from_millis(200)).await;
            if LAST_WINDOW_CHANGE_MS.load(Ordering::Relaxed) == now {
                let _ = app_handle.emit("windows-changed", ());
            }
        });
    }
}
