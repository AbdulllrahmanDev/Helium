//! The single teardown sequence shared by every way Helium can exit.
//!
//! Tray menu, in-app buttons, the updater, `RunEvent::Exit` and the console
//! handler all go through here, so a new background service only has to be
//! registered once. Every step is safe to run twice: an explicit quit runs it
//! and `RunEvent::Exit` then runs it again.

use std::sync::atomic::Ordering;
use tauri::AppHandle;

use crate::state::{NATIVE_TASKBAR_HIDDEN, SHUTTING_DOWN};

/// Stops hooks, workers and child processes. Needs no `AppHandle`, so the
/// console control handler can use it too.
pub fn stop_background_services() {
    SHUTTING_DOWN.store(true, Ordering::Relaxed);
    crate::notifications::set_native_toast_suppressed(false);
    crate::notifications::unhook_toast_win_event_hooks();
    crate::converter::shutdown_converter();
    crate::translator::shutdown();
    crate::voice::shutdown();
    crate::screen_recorder::shutdown();
    crate::lan_drop::shutdown();
    crate::online_share::shutdown();
    crate::vortex::shutdown();
}

/// Hands back everything Helium changed in Windows itself.
pub fn restore_system_state() {
    crate::utils::set_taskbar_visibility(true, true);
    NATIVE_TASKBAR_HIDDEN.store(false, Ordering::Relaxed);
    crate::services::set_native_osd_suppressed(false);
    crate::side_huds::restore_screen_warmth();
    crate::commands::set_keep_awake_native(false);
}

/// Full teardown, for every exit path that has an `AppHandle`.
pub fn teardown(app: &AppHandle) {
    SHUTTING_DOWN.store(true, Ordering::Relaxed);
    crate::cleanup_win32_tray_icon();
    stop_background_services();
    crate::clipboard::shutdown(app);
    crate::commands::release_appbars(app);
    restore_system_state();
}
