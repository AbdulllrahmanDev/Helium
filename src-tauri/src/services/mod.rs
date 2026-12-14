use std::path::Path;
use std::sync::mpsc::{channel, sync_channel, Sender, SyncSender};
use std::sync::{
    atomic::{AtomicBool, AtomicI32, AtomicI64, AtomicIsize, AtomicU32, AtomicU8, Ordering},
    Mutex, OnceLock,
};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use windows::core::BOOL;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetWindowLongW, GetWindowThreadProcessId, IsWindowVisible, SetWindowsHookExW,
    GWL_EXSTYLE, MSLLHOOKSTRUCT, WH_MOUSE_LL, WM_LBUTTONDOWN, WM_MOUSEMOVE, WM_RBUTTONDOWN,
    WS_EX_APPWINDOW, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
};
use wmi::{COMLibrary, WMIConnection};
use crate::state::*;
use crate::types::*;
use crate::utils::*;

mod app_scanner;
mod appbar;
mod audio_viz;
mod keyboard_taskbar;
mod mouse_interaction;
pub(crate) use mouse_interaction::process_name_for_pid;
mod system_worker;
mod thumbnails;
mod webview_health;

pub use app_scanner::*;
pub use appbar::*;
pub use audio_viz::*;
pub use keyboard_taskbar::*;
pub use mouse_interaction::*;
pub use system_worker::*;
pub use thumbnails::*;
pub use webview_health::*;
#[cfg(test)]
mod tests {
    use super::{
        dock_allows_bar_hover, dock_mode_is_work, is_helper_name, is_launchable_entry,
        is_palette_shortcut, is_primary_monitor, is_start_menu_process_path,
        notch_mode_reserves_work_area, pack_cursor, process_exe_name, resolve_top_edge_policy,
        trim_thumbnail_cache, unpack_cursor, win_number_index, TopEdgePolicy,
    };

    #[test]
    fn palette_shortcut_matches_only_alt_space() {
        let space = windows::Win32::UI::Input::KeyboardAndMouse::VK_SPACE.0;
        assert!(is_palette_shortcut(space, true, false, false, false));
        assert!(!is_palette_shortcut(space, false, false, false, false));
        assert!(!is_palette_shortcut(space, true, true, false, false));
        assert!(!is_palette_shortcut(space, true, false, true, false));
        assert!(!is_palette_shortcut(space, true, false, false, true));
        assert!(!is_palette_shortcut(0x41, true, false, false, false));
    }

    #[test]
    fn dock_work_mode_requires_recent_visibility_for_bar_hover() {
        assert!(dock_mode_is_work(Some("work")));
        assert!(dock_mode_is_work(Some(" work ")));
        assert!(!dock_mode_is_work(Some("smart")));
        assert!(!dock_mode_is_work(Some("peek")));
        assert!(!dock_mode_is_work(None));

        assert!(!dock_allows_bar_hover(true, false));
        assert!(dock_allows_bar_hover(true, true));
        assert!(dock_allows_bar_hover(false, false));
        assert!(dock_allows_bar_hover(false, true));
    }

    #[test]
    fn names_a_process_from_the_process_list() {
        let own = std::env::current_exe().unwrap();
        let expected = own.file_name().unwrap().to_string_lossy().to_string();
        let found = unsafe { process_exe_name(std::process::id()) };
        assert_eq!(found.as_deref(), Some(expected.as_str()));
        // Process IDs are multiples of 4, so this one is never in use.
        assert_eq!(unsafe { process_exe_name(u32::MAX - 3) }, None);
    }

    #[test]
    fn recognizes_start_menu_hosts_without_relying_on_localized_titles() {
        assert!(is_start_menu_process_path(
            r"C:\Windows\SystemApps\MicrosoftWindows.Client.CBS_cw5n1h2txyewy\SearchHost.exe"
        ));
        assert!(is_start_menu_process_path(
            r"C:\Windows\SystemApps\Microsoft.Windows.StartMenuExperienceHost_cw5n1h2txyewy\StartMenuExperienceHost.exe"
        ));
        assert!(!is_start_menu_process_path(r"C:\Windows\explorer.exe"));
    }

    #[test]
    fn overlap_detection_is_limited_to_the_primary_monitor() {
        assert!(is_primary_monitor(1));
        assert!(!is_primary_monitor(0));
    }

    #[test]
    fn cursor_snapshot_preserves_negative_virtual_desktop_coordinates() {
        for (x, y) in [(0, 0), (-1920, 540), (3840, -1080), (i32::MIN, i32::MAX)] {
            let point = windows::Win32::Foundation::POINT { x, y };
            assert_eq!(unpack_cursor(pack_cursor(point)), point);
        }
    }

    #[test]
    fn thumbnail_cache_evicts_oldest_live_windows() {
        let mut cache = (0..20)
            .map(|key| (key, (String::new(), key as i64)))
            .collect();
        trim_thumbnail_cache(&mut cache, 19, |_| true);
        assert_eq!(cache.len(), 15);
        assert!(cache.contains_key(&19));
        assert!((0..5).all(|key| !cache.contains_key(&key)));
    }

    #[test]
    fn win_number_maps_top_row_digits_only() {
        assert_eq!(win_number_index(0x31), Some(0));
        assert_eq!(win_number_index(0x35), Some(4));
        assert_eq!(win_number_index(0x39), Some(8));
        // 0, letters and numpad digits are not dock slots
        assert_eq!(win_number_index(0x30), None);
        assert_eq!(win_number_index(0x41), None);
        assert_eq!(win_number_index(0x61), None);
    }

    #[test]
    fn only_fixed_notch_mode_reserves_the_work_area() {
        assert!(notch_mode_reserves_work_area(Some("fixed")));
        assert!(!notch_mode_reserves_work_area(Some("smart")));
        assert!(!notch_mode_reserves_work_area(Some("work")));
        assert!(!notch_mode_reserves_work_area(Some("peek")));
        // Legacy alias for smart
        assert!(!notch_mode_reserves_work_area(Some("auto-hide")));
        // Unset defaults to fixed, matching SETTINGS.md
        assert!(notch_mode_reserves_work_area(None));
    }

    #[test]
    fn resolve_top_edge_policy_handles_work_mode_defaults_never_and_smart() {
        assert_eq!(
            resolve_top_edge_policy(Some("fixed"), Some("200"), Some("2000")),
            TopEdgePolicy::DisabledFixed
        );
        assert_eq!(
            resolve_top_edge_policy(None, None, None),
            TopEdgePolicy::DisabledFixed
        );
        assert_eq!(
            resolve_top_edge_policy(Some("smart"), None, None),
            TopEdgePolicy::Dwell {
                dwell_ms: 200,
                allow_ceiling_instant: true,
            }
        );
        assert_eq!(
            resolve_top_edge_policy(Some("peek"), Some("3500"), None),
            TopEdgePolicy::Dwell {
                dwell_ms: 2000,
                allow_ceiling_instant: true,
            }
        );
        assert_eq!(
            resolve_top_edge_policy(Some("work"), None, None),
            TopEdgePolicy::WorkCtrlRequired {
                dwell_ms: 0,
            }
        );
        assert_eq!(
            resolve_top_edge_policy(Some("work"), Some("200"), Some("3500")),
            TopEdgePolicy::WorkCtrlRequired {
                dwell_ms: 3500,
            }
        );
        assert_eq!(
            resolve_top_edge_policy(Some("work"), Some("200"), Some("never")),
            TopEdgePolicy::NeverReveal
        );
        assert_eq!(
            resolve_top_edge_policy(Some("work"), None, Some("99999")),
            TopEdgePolicy::WorkCtrlRequired {
                dwell_ms: 10_000,
            }
        );
    }

    #[test]
    #[ignore = "Interactive Win32 experiment testing live shell AppBar registration"]
    fn test_appbar_experiment() {
        use windows::Win32::UI::WindowsAndMessaging::*;
        use windows::Win32::UI::Shell::*;
        use windows::Win32::System::LibraryLoader::GetModuleHandleW;
        use windows::Win32::Foundation::{HWND, WPARAM, LPARAM, LRESULT};
        use windows::core::w;

        unsafe extern "system" fn test_wndproc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
            DefWindowProcA(hwnd, msg, wparam, lparam)
        }

        unsafe {
            let h_inst = GetModuleHandleW(None).unwrap_or_default().into();
            let class_name = windows::core::PCSTR(c"ZenithTestAppBarClass".as_ptr() as *const u8);
            let wnd_class = WNDCLASSEXA {
                cbSize: std::mem::size_of::<WNDCLASSEXA>() as u32,
                lpfnWndProc: Some(test_wndproc),
                hInstance: h_inst,
                lpszClassName: class_name,
                ..Default::default()
            };
            let _ = RegisterClassExA(&wnd_class);

            let hwnd = CreateWindowExA(
                WINDOW_EX_STYLE(WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0),
                class_name,
                windows::core::PCSTR::null(),
                WS_POPUP,
                0, 0, 1920, 420,
                None, None, Some(h_inst), None,
            ).unwrap();

            let _ = ShowWindow(hwnd, SW_SHOW);

            let tray_hwnd = FindWindowA(windows::core::PCSTR(c"Shell_TrayWnd".as_ptr() as *const u8), windows::core::PCSTR::null()).unwrap_or_default();
            eprintln!("TRAY HWND: {:?}", tray_hwnd);

            let msg = RegisterWindowMessageW(w!("ZenithNotchAppBar"));
            let mut abd = APPBARDATA {
                cbSize: std::mem::size_of::<APPBARDATA>() as u32,
                hWnd: hwnd,
                uCallbackMessage: msg,
                ..Default::default()
            };

            let res = SHAppBarMessage(ABM_NEW, &mut abd);
            let err = windows::Win32::Foundation::GetLastError();
            eprintln!("TEST RESULT: res={res}, msg={msg}, err={err:?}");
            if res != 0 {
                let _ = SHAppBarMessage(ABM_REMOVE, &mut abd);
            }
            let _ = DestroyWindow(hwnd);
        }
    }

    #[test]
    fn helper_shortcuts_are_not_launchable() {
        assert!(is_helper_name("Uninstall Brave"));
        assert!(is_helper_name("7-Zip Help"));
        assert!(is_helper_name("Readme"));
        assert!(is_helper_name("Get Help"));
        // Whole-word matching: legit names containing helper words survive.
        assert!(!is_helper_name("Helper"));
        assert!(!is_helper_name("Photo Remover"));
        assert!(!is_helper_name("7-Zip File Manager"));
        assert!(!is_helper_name("Brave"));
        assert!(!is_launchable_entry("Docs", "https://example.com"));
        assert!(is_launchable_entry(
            "Brave",
            "C:\\Program Files\\Brave\\brave.exe"
        ));
    }

    #[test]
    fn left_and_right_edge_bounds_respect_adjacent_monitors() {
        use super::{
            cursor_crossed_past_left_edge, cursor_crossed_past_right_edge,
            is_at_monitor_left_edge, is_at_monitor_right_edge,
        };
        // Primary monitor at (0, 0) 1920x1080
        assert!(is_at_monitor_left_edge(0, 500, 0, 0, 1080, 8));
        assert!(is_at_monitor_left_edge(8, 500, 0, 0, 1080, 8));
        // Adjacent monitor on the left (negative X) must not trigger primary's left edge
        assert!(!is_at_monitor_left_edge(-1, 500, 0, 0, 1080, 8));
        assert!(!is_at_monitor_left_edge(-500, 500, 0, 0, 1080, 8));
        // Outside Y range
        assert!(!is_at_monitor_left_edge(2, -10, 0, 0, 1080, 8));
        assert!(!is_at_monitor_left_edge(2, 1090, 0, 0, 1080, 8));

        // Right edge: [1912, 1920)
        assert!(is_at_monitor_right_edge(1912, 500, 0, 0, 1920, 1080, 8));
        assert!(is_at_monitor_right_edge(1919, 500, 0, 0, 1920, 1080, 8));
        // Adjacent monitor on the right (x >= 1920) must not trigger primary's right edge
        assert!(!is_at_monitor_right_edge(1920, 500, 0, 0, 1920, 1080, 8));
        assert!(!is_at_monitor_right_edge(2400, 500, 0, 0, 1920, 1080, 8));
        // Outside Y range
        assert!(!is_at_monitor_right_edge(1915, -5, 0, 0, 1920, 1080, 8));
        assert!(!is_at_monitor_right_edge(1915, 1090, 0, 0, 1920, 1080, 8));

        // Boundary crossing helpers
        assert!(cursor_crossed_past_left_edge(-1, 0));
        assert!(!cursor_crossed_past_left_edge(0, 0));
        assert!(cursor_crossed_past_right_edge(1920, 0, 1920));
        assert!(!cursor_crossed_past_right_edge(1919, 0, 1920));
    }
}
