//! Helium's own Start menu: the window, when it replaces Windows' Start, and
//! the commands its page calls.
//!
//! While the dock stands in for the taskbar, a Win tap, Ctrl+Esc and the dock's
//! Start button all open this menu. The keyboard hook keeps Windows' Start from
//! opening for the first two. It can't see keys pressed while an elevated
//! window is in front, so `foreground_changed` closes a Start that got through.

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use windows::core::HSTRING;
use windows::Win32::Foundation::{HWND, POINT};

use crate::state::{NATIVE_TASKBAR_HIDDEN, SHUTTING_DOWN};
use crate::utils::{get_now_ms, get_setting_str, ComGuard, CREATE_NO_WINDOW};

const LABEL: &str = "start";
/// Clear space around the menu inside its window, for the shadow. The same
/// numbers are in StartMenu.css.
const PAD: f64 = 20.0;
const DOCK_GAP: f64 = 12.0;
const MENU_WIDTH: f64 = 900.0;
const MENU_HEIGHT: f64 = 650.0;
/// How long the page animates before the window may disappear.
const CLOSE_MS: u64 = 190;

static OPEN: AtomicBool = AtomicBool::new(false);
/// Goes up on every open and close, so a late hide can't close a newer menu.
static GENERATION: AtomicU64 = AtomicU64::new(0);
static WINDOW_LOCK: Mutex<()> = Mutex::new(());
static STORE_LOCK: Mutex<()> = Mutex::new(());
static APP: std::sync::OnceLock<AppHandle> = std::sync::OnceLock::new();
/// When Win+S or Win+Q was last pressed. Windows' search shares its process
/// with Start, and must stay usable.
static SEARCH_ASKED_MS: AtomicI64 = AtomicI64::new(0);

/// Whether this menu stands in for Windows' Start right now.
pub fn replaces_native() -> bool {
    NATIVE_TASKBAR_HIDDEN.load(Ordering::Relaxed)
        && !SHUTTING_DOWN.load(Ordering::Relaxed)
        && APP.get().is_some_and(|app| {
            get_setting_str(app, "helium-start-menu-enabled").as_deref() != Some("false")
        })
}

pub fn is_open() -> bool {
    OPEN.load(Ordering::Relaxed)
}

pub fn setup(app: &AppHandle) {
    let _ = APP.set(app.clone());
    watch_foreground();
}

/// Builds the hidden window ahead of the first use, so that opens at once.
pub fn prepare() {
    if replaces_native() {
        if let Some(app) = APP.get() {
            ensure_window(app);
        }
    }
}

fn ensure_window(app: &AppHandle) -> Option<WebviewWindow> {
    let _guard = crate::utils::lock_recover(&WINDOW_LOCK);
    if let Some(win) = app.get_webview_window(LABEL) {
        return Some(win);
    }
    let win = tauri::WebviewWindowBuilder::new(
        app,
        LABEL,
        tauri::WebviewUrl::App("start.html".into()),
    )
    .title("Helium Start")
    .inner_size(MENU_WIDTH + 2.0 * PAD, MENU_HEIGHT + PAD + DOCK_GAP)
    .decorations(false)
    .transparent(true)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .closable(false)
    .always_on_top(true)
    .visible_on_all_workspaces(true)
    .focused(false)
    .skip_taskbar(true)
    .shadow(false)
    .visible(false)
    // The page drags pins with HTML drag and drop, which this handler blocks.
    .disable_drag_drop_handler()
    .build()
    .map_err(|e| crate::diagnostics::record("start_menu", &format!("window failed: {e}")))
    .ok()?;

    if let Ok(hwnd) = win.hwnd() {
        crate::utils::make_frameless_transparent(hwnd);
    }
    let handle = app.clone();
    win.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            close(&handle);
        }
        tauri::WindowEvent::Focused(false) => {
            let handle = handle.clone();
            // The window also loses focus to its own web view for a moment.
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(60));
                if is_open() && !is_foreground(&handle) {
                    close(&handle);
                }
            });
        }
        _ => {}
    });
    Some(win)
}

fn is_foreground(app: &AppHandle) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    app.get_webview_window(LABEL)
        .and_then(|win| win.hwnd().ok())
        .is_some_and(|hwnd| unsafe { GetForegroundWindow() } == hwnd)
}

pub struct Area {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Where the window goes on a display: against the dock, centred on its edge.
/// `reserved` is the dock's thickness in logical pixels.
fn window_area(display: &Area, scale: f64, edge: &str, reserved: f64) -> Area {
    let (dw, dh) = (display.width as f64 / scale, display.height as f64 / scale);
    let side = edge == "left" || edge == "right";
    let width = (MENU_WIDTH + 2.0 * PAD).min(if side { dw - reserved } else { dw });
    let room = if side { dh } else { dh - reserved };
    let height = (MENU_HEIGHT + PAD + DOCK_GAP).min(room);
    let x = match edge {
        "left" => reserved,
        "right" => dw - reserved - width,
        _ => (dw - width) / 2.0,
    };
    let y = if side { (dh - height) / 2.0 } else { dh - reserved - height };
    Area {
        x: display.x + (x * scale).round() as i32,
        y: display.y + (y * scale).round() as i32,
        width: (width * scale).round().max(1.0) as u32,
        height: (height * scale).round().max(1.0) as u32,
    }
}

fn place(app: &AppHandle, win: &WebviewWindow) {
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut cursor = POINT::default();
    let _ = unsafe { GetCursorPos(&mut cursor) };
    let monitors = app.available_monitors().unwrap_or_default();
    let monitor = monitors
        .iter()
        .find(|m| {
            let (p, s) = (m.position(), m.size());
            cursor.x >= p.x
                && cursor.x < p.x + s.width as i32
                && cursor.y >= p.y
                && cursor.y < p.y + s.height as i32
        })
        .or(monitors.first());
    let Some(monitor) = monitor else { return };
    let display = Area {
        x: monitor.position().x,
        y: monitor.position().y,
        width: monitor.size().width,
        height: monitor.size().height,
    };
    let area = window_area(
        &display,
        monitor.scale_factor(),
        crate::utils::dock_position(app),
        crate::utils::get_dock_reserved_logical_height(app),
    );
    // Moving to a display with another scale makes Windows resize the window,
    // so the size comes second.
    let _ = win.set_position(PhysicalPosition::new(area.x, area.y));
    let _ = win.set_size(PhysicalSize::new(area.width, area.height));
}

/// Gives the menu the keyboard. Windows only lets the program in front hand
/// over the foreground, so borrow that right from it when a plain request fails.
fn focus(win: &WebviewWindow) {
    use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, SetForegroundWindow,
    };
    if let Ok(hwnd) = win.hwnd() {
        unsafe {
            let front = GetForegroundWindow();
            if front != hwnd && !SetForegroundWindow(hwnd).as_bool() {
                let own = GetCurrentThreadId();
                let other = GetWindowThreadProcessId(front, None);
                let attached =
                    other != 0 && other != own && AttachThreadInput(own, other, true).as_bool();
                let _ = BringWindowToTop(hwnd);
                let _ = SetForegroundWindow(hwnd);
                if attached {
                    let _ = AttachThreadInput(own, other, false);
                }
            }
        }
    }
    let _ = win.set_focus();
}

/// Must run off the main thread: building the window waits for it.
fn open(app: &AppHandle) {
    let Some(win) = ensure_window(app) else { return };
    GENERATION.fetch_add(1, Ordering::Relaxed);
    place(app, &win);
    OPEN.store(true, Ordering::Relaxed);
    rescan_apps();
    let _ = win.show();
    focus(&win);
    let _ = app.emit("start-menu-state", true);
}

/// Looks for newly installed programs, but not on every opening.
fn rescan_apps() {
    static LAST_MS: AtomicI64 = AtomicI64::new(0);
    let now = get_now_ms();
    if now - LAST_MS.load(Ordering::Relaxed) > 5 * 60_000
        && !crate::state::IS_SCANNING.load(Ordering::Relaxed)
    {
        LAST_MS.store(now, Ordering::Relaxed);
        crate::services::trigger_app_scan();
    }
}

pub fn close(app: &AppHandle) {
    if !OPEN.swap(false, Ordering::Relaxed) {
        return;
    }
    let generation = GENERATION.fetch_add(1, Ordering::Relaxed) + 1;
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = app.emit("start-menu-state", false);
        std::thread::sleep(Duration::from_millis(CLOSE_MS));
        if GENERATION.load(Ordering::Relaxed) == generation {
            if let Some(win) = app.get_webview_window(LABEL) {
                let _ = win.hide();
            }
        }
    });
}

/// `was_open` is what the user saw when they pressed: a press can close the
/// menu before the click that asked for it arrives.
pub fn toggle(app: &AppHandle, was_open: bool) {
    if was_open || is_open() {
        close(app);
    } else {
        let app = app.clone();
        std::thread::spawn(move || open(&app));
    }
}

/// Called by the keyboard hook, which must return at once.
pub fn toggle_from_keyboard() {
    if let Some(app) = APP.get() {
        toggle(app, false);
    }
}

pub fn note_search_shortcut() {
    SEARCH_ASKED_MS.store(get_now_ms(), Ordering::Relaxed);
}

/// A press outside the menu closes it, also when the menu never got the
/// keyboard and so can't lose it. Presses on the dock are the dock's to handle.
pub fn pressed_outside(point: POINT) -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::GetWindowRect;
    let Some(hwnd) = APP
        .get()
        .and_then(|app| app.get_webview_window(LABEL))
        .and_then(|win| win.hwnd().ok())
    else {
        return false;
    };
    let mut r = RECT::default();
    unsafe { GetWindowRect(hwnd, &mut r) }.is_ok()
        && !(point.x >= r.left && point.x < r.right && point.y >= r.top && point.y < r.bottom)
}

pub fn close_from_hook() {
    if let Some(app) = APP.get() {
        close(app);
    }
}

/// What a key event means for a Win tap. A tap is a Win press and release with
/// nothing pressed in between; `armed` holds the state between events.
pub fn completes_win_tap(
    armed: &AtomicBool,
    is_win: bool,
    is_down: bool,
    is_repeat: bool,
    modifier_held: bool,
) -> bool {
    match (is_win, is_down) {
        (true, true) => {
            if !is_repeat {
                armed.store(!modifier_held, Ordering::Relaxed);
            }
            false
        }
        (true, false) => armed.swap(false, Ordering::Relaxed),
        (false, true) => {
            armed.store(false, Ordering::Relaxed);
            false
        }
        (false, false) => false,
    }
}

fn watch_foreground() {
    use windows::Win32::UI::Accessibility::SetWinEventHook;
    use windows::Win32::UI::WindowsAndMessaging::{
        EVENT_SYSTEM_FOREGROUND, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
    };
    unsafe {
        let _ = SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            None,
            Some(foreground_changed),
            0,
            0,
            WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
        );
    }
}

unsafe extern "system" fn foreground_changed(
    _hook: windows::Win32::UI::Accessibility::HWINEVENTHOOK,
    _event: u32,
    _hwnd: HWND,
    _object: i32,
    _child: i32,
    _thread: u32,
    _time: u32,
) {
    if !replaces_native()
        || get_now_ms() - SEARCH_ASKED_MS.load(Ordering::Relaxed) < 1500
        || !crate::commands::is_start_menu_open()
    {
        return;
    }
    let Some(app) = APP.get().cloned() else { return };
    std::thread::spawn(move || {
        for _ in 0..3 {
            crate::commands::dismiss_native_start();
            std::thread::sleep(Duration::from_millis(60));
            if !crate::commands::is_start_menu_open() {
                break;
            }
        }
        open(&app);
    });
}

/* ---------- Commands ---------- */

#[tauri::command]
pub fn start_menu_is_open() -> bool {
    is_open()
}

#[tauri::command]
pub fn start_menu_close(app: AppHandle) {
    close(&app);
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Workspace {
    pub id: String,
    /// App paths, `g:<id>` for the user's groups, `c:<id>` for categories.
    #[serde(default)]
    pub pins: Vec<String>,
    /// The apps that "Open together" starts.
    #[serde(default)]
    pub open: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct AppGroup {
    pub id: u32,
    pub name: String,
    #[serde(default)]
    pub apps: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct StartStore {
    /// Empty until the page has filled it with a first set of pins.
    #[serde(default)]
    pub workspaces: Vec<Workspace>,
    #[serde(default)]
    pub groups: Vec<AppGroup>,
}

fn store_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("start_menu.json"))
}

/// An error means the file is there but unreadable: the page must not save.
#[tauri::command]
pub async fn start_menu_load(app: AppHandle) -> Result<StartStore, String> {
    let path = store_path(&app)?;
    let _guard = crate::utils::lock_recover(&STORE_LOCK);
    crate::json_store::load(&path)
}

#[tauri::command]
pub async fn start_menu_save(app: AppHandle, store: StartStore) -> Result<(), String> {
    let path = store_path(&app)?;
    let _guard = crate::utils::lock_recover(&STORE_LOCK);
    crate::json_store::save(&path, &store)
}

#[derive(Serialize)]
pub struct StartFolder {
    id: &'static str,
    path: String,
    icon: Option<String>,
}

#[derive(Serialize)]
pub struct StartInfo {
    user: String,
    folders: Vec<StartFolder>,
}

/// The name Windows shows on the lock screen, or the account name.
fn user_name() -> String {
    let account = std::env::var("USERNAME").unwrap_or_default();
    let read = |name: &str| logon_value(name).filter(|v| !v.trim().is_empty());
    let same_user = read("LastLoggedOnSAMUser")
        .and_then(|sam| sam.rsplit('\\').next().map(|n| n.eq_ignore_ascii_case(&account)))
        .unwrap_or(false);
    if same_user {
        read("LastLoggedOnDisplayName").unwrap_or(account)
    } else {
        account
    }
}

fn logon_value(name: &str) -> Option<String> {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
    let mut buffer = [0u16; 256];
    let mut size = std::mem::size_of_val(&buffer) as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            &HSTRING::from(r"SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\LogonUI"),
            &HSTRING::from(name),
            RRF_RT_REG_SZ,
            None,
            Some(buffer.as_mut_ptr().cast()),
            Some(&mut size),
        )
    };
    status.is_ok().then(|| {
        let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
        String::from_utf16_lossy(&buffer[..end])
    })
}

#[tauri::command]
pub async fn start_menu_info() -> Result<StartInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let _com = ComGuard::new_mta();
        let mut folders: Vec<StartFolder> = ["downloads", "documents", "pictures"]
            .into_iter()
            .filter_map(|id| {
                let path = crate::dock_extras::known_folder(id)?;
                let icon = crate::dock_extras::icon_for_path(&path);
                Some(StartFolder { id, path, icon })
            })
            .collect();
        folders.push(StartFolder {
            id: "pc",
            path: "shell:MyComputerFolder".into(),
            icon: crate::dock_extras::this_pc_icon(),
        });
        StartInfo { user: user_name(), folders }
    })
    .await
    .map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct RecentFile {
    name: String,
    path: String,
    modified: u64,
    icon: Option<String>,
    /// The program Windows opens this type with.
    app: Option<String>,
}

const RECENT_LIMIT: usize = 40;

/// The program registered for an extension, as (name, executable).
fn default_app(extension: &str) -> Option<String> {
    use windows::Win32::UI::Shell::{AssocQueryStringW, ASSOCF_NONE, ASSOCSTR_FRIENDLYAPPNAME};
    let mut buffer = [0u16; 260];
    let mut length = buffer.len() as u32;
    unsafe {
        AssocQueryStringW(
            ASSOCF_NONE,
            ASSOCSTR_FRIENDLYAPPNAME,
            &HSTRING::from(format!(".{extension}")),
            None,
            Some(windows::core::PWSTR(buffer.as_mut_ptr())),
            &mut length,
        )
    }
    .ok()
    .ok()?;
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    Some(String::from_utf16_lossy(&buffer[..end])).filter(|name| !name.is_empty())
}

/// Windows keeps a shortcut to every file opened lately; newest first.
#[tauri::command]
pub async fn start_menu_recent() -> Vec<RecentFile> {
    tauri::async_runtime::spawn_blocking(|| {
        let _com = ComGuard::new_mta();
        let Some(roaming) = std::env::var_os("APPDATA") else { return Vec::new() };
        let dir = std::path::Path::new(&roaming).join(r"Microsoft\Windows\Recent");
        let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
        let mut links: Vec<(u64, std::path::PathBuf)> = entries
            .flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk")))
            .filter_map(|e| {
                let time = e.metadata().ok()?.modified().ok()?;
                let ms = time.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as u64;
                Some((ms, e.path()))
            })
            .collect();
        links.sort_by_key(|link| std::cmp::Reverse(link.0));

        let mut seen = std::collections::HashSet::new();
        let mut apps = std::collections::HashMap::new();
        let mut files = Vec::new();
        for (modified, link) in links.into_iter().take(120) {
            if files.len() == RECENT_LIMIT {
                break;
            }
            let Some((target, _)) = crate::utils::resolve_shortcut(&link.to_string_lossy()) else {
                continue;
            };
            let path = std::path::Path::new(&target);
            // A share that is offline would hold the whole list up for seconds.
            if target.starts_with(r"\\") || !path.is_file() || !seen.insert(target.to_lowercase()) {
                continue;
            }
            let (Some(name), Some(extension)) = (path.file_name(), path.extension()) else {
                continue;
            };
            let extension = extension.to_string_lossy().to_lowercase();
            files.push(RecentFile {
                name: name.to_string_lossy().into_owned(),
                modified,
                icon: crate::dock_extras::icon_for_file(&target, &extension),
                app: apps
                    .entry(extension.clone())
                    .or_insert_with(|| default_app(&extension))
                    .clone(),
                path: target,
            });
        }
        files
    })
    .await
    .unwrap_or_default()
}

const SE_ERR_ACCESSDENIED: isize = 5;

/// ShellExecute, with "the user said no to the permission prompt" as success.
fn shell_execute(target: &str, verb: &str) -> Result<(), String> {
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
    let code = unsafe {
        ShellExecuteW(
            None,
            &HSTRING::from(verb),
            &HSTRING::from(target),
            None,
            None,
            SW_SHOWNORMAL,
        )
    }
    .0 as isize;
    if code > 32 || (verb == "runas" && code == SE_ERR_ACCESSDENIED) {
        Ok(())
    } else {
        Err(format!("Windows could not open {target} (code {code})"))
    }
}

/// What the shell can start for an app's path: Store ids go through AppsFolder.
fn shell_target(path: &str) -> String {
    if is_drive_like_id(path) || crate::commands::is_aumid_path(path) {
        format!("shell:AppsFolder\\{}", path.trim().trim_start_matches("shell:AppsFolder\\"))
    } else {
        unsafe { crate::tray::resolve_path(path) }.unwrap_or_else(|| path.to_string())
    }
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _com = ComGuard::new_sta();
        work()
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Starts an app from the installed list. Some ids there look like paths with a
/// drive ("c:.users.name.app.exe"); only the shell's app folder knows those.
#[tauri::command]
pub async fn start_menu_launch(app: AppHandle, path: String) -> Result<(), String> {
    if is_drive_like_id(&path) {
        return blocking(move || {
            shell_execute(&format!("shell:AppsFolder\\{path}"), "open")
        })
        .await;
    }
    crate::commands::open_app(app, path).await;
    Ok(())
}

fn is_drive_like_id(path: &str) -> bool {
    path.get(1..2) == Some(":") && !path.contains(['\\', '/'])
}

/// Opens a file, a folder, a Windows settings page or a web address.
#[tauri::command]
pub async fn start_menu_open_target(target: String) -> Result<(), String> {
    blocking(move || shell_execute(&target, "open")).await
}

#[tauri::command]
pub async fn start_menu_run_as_admin(path: String) -> Result<(), String> {
    blocking(move || shell_execute(&shell_target(&path), "runas")).await
}

/// The program file behind an app entry, or None for a Store app.
fn app_file(path: &str) -> Option<String> {
    use windows::Win32::Storage::EnhancedStorage::PKEY_Link_TargetParsingPath;
    use windows::Win32::UI::Shell::{IShellItem2, SHCreateItemFromParsingName};
    let target = shell_target(path);
    let file = if target.to_lowercase().ends_with(".lnk") {
        crate::utils::resolve_shortcut(&target).map_or(target, |(file, _)| file)
    } else if target.starts_with("shell:") {
        unsafe {
            let item: IShellItem2 =
                SHCreateItemFromParsingName(&HSTRING::from(target.as_str()), None).ok()?;
            let text = item.GetString(&PKEY_Link_TargetParsingPath).ok()?;
            let file = text.to_string().ok();
            windows::Win32::System::Com::CoTaskMemFree(Some(text.0 as *const _));
            file?
        }
    } else {
        target
    };
    std::path::Path::new(&file).exists().then_some(file)
}

/// Shows a file or an app's program in its folder. False when it has no file
/// of its own, as with Store apps.
#[tauri::command]
pub async fn start_menu_reveal(path: String) -> Result<bool, String> {
    blocking(move || {
        use std::os::windows::process::CommandExt;
        let Some(file) = app_file(&path) else { return Ok(false) };
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{file}\""))
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
}

#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum PowerAction {
    Lock,
    Sleep,
    ShutDown,
    Restart,
}

/// `shutdown.exe` arguments. `/hybrid` is what Windows' own Start uses, and
/// without `/f` a program with unsaved work can still stop it.
fn shutdown_args(action: PowerAction) -> Option<&'static [&'static str]> {
    match action {
        PowerAction::ShutDown => Some(&["/s", "/hybrid", "/t", "0"]),
        PowerAction::Restart => Some(&["/r", "/t", "0"]),
        _ => None,
    }
}

#[tauri::command]
pub async fn start_menu_power(app: AppHandle, action: PowerAction) -> Result<(), String> {
    close(&app);
    blocking(move || {
        use std::os::windows::process::CommandExt;
        if let Some(args) = shutdown_args(action) {
            let status = std::process::Command::new("shutdown.exe")
                .args(args)
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(|e| e.to_string())?;
            return if status.success() {
                Ok(())
            } else {
                Err(format!("Windows refused ({status})"))
            };
        }
        if action == PowerAction::Lock {
            return unsafe { windows::Win32::System::Shutdown::LockWorkStation() }
                .map_err(|e| e.message());
        }
        // Let the menu leave the screen first.
        std::thread::sleep(Duration::from_millis(CLOSE_MS));
        if unsafe { windows::Win32::System::Power::SetSuspendState(false, false, false) } {
            Ok(())
        } else {
            Err(windows::core::Error::from_win32().message())
        }
    })
    .await
}

/// Waits until the menu is off the screen and the previous window has the
/// keyboard again: both tools act on what is there.
async fn after_close(app: &AppHandle) {
    close(app);
    tokio::time::sleep(Duration::from_millis(CLOSE_MS + 120)).await;
}

#[tauri::command]
pub async fn start_menu_translate_screen(app: AppHandle) {
    after_close(&app).await;
    crate::translator::trigger_screen_overlay(app, None);
}

#[tauri::command]
pub async fn start_menu_dictate(app: AppHandle) -> Result<(), String> {
    after_close(&app).await;
    crate::voice::voice_toggle_recording(app, None).await
}

#[tauri::command]
pub fn start_menu_convert(app: AppHandle, paths: Vec<String>) {
    crate::converter::enqueue_cli_convert_paths(&app, paths);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// (is Win, is down, is a repeat)
    fn taps(events: &[(bool, bool, bool)], modifier_held: bool) -> usize {
        let armed = AtomicBool::new(false);
        events
            .iter()
            .filter(|(win, down, repeat)| {
                completes_win_tap(&armed, *win, *down, *repeat, modifier_held)
            })
            .count()
    }

    const WIN_DOWN: (bool, bool, bool) = (true, true, false);
    const WIN_REPEAT: (bool, bool, bool) = (true, true, true);
    const WIN_UP: (bool, bool, bool) = (true, false, false);
    const KEY_DOWN: (bool, bool, bool) = (false, true, false);
    const KEY_UP: (bool, bool, bool) = (false, false, false);

    #[test]
    fn a_win_press_alone_is_a_tap_however_long() {
        assert_eq!(taps(&[WIN_DOWN, WIN_UP], false), 1);
        assert_eq!(taps(&[WIN_DOWN, WIN_REPEAT, WIN_REPEAT, WIN_UP], false), 1);
        assert_eq!(taps(&[WIN_DOWN, WIN_UP, WIN_DOWN, WIN_UP], false), 2);
    }

    #[test]
    fn a_shortcut_with_win_is_not_a_tap() {
        assert_eq!(taps(&[WIN_DOWN, KEY_DOWN, KEY_UP, WIN_UP], false), 0);
        // Win repeating after the other key was let go doesn't start a new tap.
        assert_eq!(taps(&[WIN_DOWN, KEY_DOWN, KEY_UP, WIN_REPEAT, WIN_UP], false), 0);
        // Alt first, then Win: dictation, not Start.
        assert_eq!(taps(&[WIN_DOWN, WIN_UP], true), 0);
    }

    #[test]
    fn letting_go_of_an_earlier_key_keeps_the_tap() {
        assert_eq!(taps(&[KEY_DOWN, WIN_DOWN, KEY_UP, WIN_UP], false), 1);
        // The release of a Win press that was never seen opens nothing.
        assert_eq!(taps(&[WIN_UP], false), 0);
    }

    const FULL_HD: Area = Area { x: 0, y: 0, width: 1920, height: 1080 };

    #[test]
    fn sits_on_the_dock_and_stays_on_its_display() {
        let a = window_area(&FULL_HD, 1.0, "bottom", 56.0);
        assert_eq!((a.x, a.width), (490, 940));
        assert_eq!(a.y + a.height as i32, 1080 - 56);

        let left = Area { x: -2560, y: -200, width: 2560, height: 1440 };
        let a = window_area(&left, 1.5, "bottom", 56.0);
        assert_eq!(a.width, 1410);
        assert_eq!(a.x + a.width as i32 / 2, -2560 + 1280);
        assert_eq!(a.y + a.height as i32, -200 + 1440 - 84);
    }

    #[test]
    fn sits_beside_a_side_dock() {
        assert_eq!(window_area(&FULL_HD, 1.0, "left", 56.0).x, 56);
        let a = window_area(&FULL_HD, 1.0, "right", 56.0);
        assert_eq!(a.x + a.width as i32, 1920 - 56);
    }

    #[test]
    fn shrinks_on_a_small_display() {
        let small = Area { x: 0, y: 0, width: 800, height: 600 };
        let a = window_area(&small, 1.0, "bottom", 56.0);
        assert_eq!((a.x, a.y, a.width, a.height), (0, 0, 800, 544));
    }

    #[test]
    fn only_shutting_down_and_restarting_use_shutdown_exe() {
        assert_eq!(shutdown_args(PowerAction::Lock), None);
        assert_eq!(shutdown_args(PowerAction::Sleep), None);
        assert!(shutdown_args(PowerAction::ShutDown).unwrap().contains(&"/s"));
        assert!(shutdown_args(PowerAction::Restart).unwrap().contains(&"/r"));
        for action in [PowerAction::ShutDown, PowerAction::Restart] {
            assert!(!shutdown_args(action).unwrap().contains(&"/f"));
        }
    }

    #[test]
    fn tells_drive_like_ids_from_paths() {
        assert!(is_drive_like_id("c:.users.me.capcut.exe"));
        assert!(!is_drive_like_id(r"C:\Windows\explorer.exe"));
        assert!(!is_drive_like_id("Chrome"));
    }

    #[test]
    fn an_empty_or_older_store_file_still_loads() {
        let store: StartStore = serde_json::from_str("{}").unwrap();
        assert_eq!(store, StartStore::default());
        let store: StartStore =
            serde_json::from_str(r#"{"workspaces":[{"id":"main"}],"later":1}"#).unwrap();
        assert_eq!(store.workspaces[0].id, "main");
    }
}
