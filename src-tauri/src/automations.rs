use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::Client;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AutomationTrigger {
    Manual,
    AppFocused { exe: String },
    AppClosed { exe: String },
    Daily {
        time_hhmm: String,
        #[serde(default)]
        weekdays: Vec<u8>,
    },
    Startup,
    Interval { every_minutes: u32 },
    PowerPlugged,
    PowerUnplugged,
    Idle { minutes: u32 },
    PomodoroStart,
    PomodoroComplete,
    LowBattery,
    PrayerTime,
}

impl AutomationTrigger {
    pub fn kind_label(&self) -> &'static str {
        match self {
            Self::Manual => "manual",
            Self::AppFocused { .. } => "app_focused",
            Self::AppClosed { .. } => "app_closed",
            Self::Daily { .. } => "daily",
            Self::Startup => "startup",
            Self::Interval { .. } => "interval",
            Self::PowerPlugged => "power_plugged",
            Self::PowerUnplugged => "power_unplugged",
            Self::Idle { .. } => "idle",
            Self::PomodoroStart => "pomodoro_start",
            Self::PomodoroComplete => "pomodoro_complete",
            Self::LowBattery => "low_battery",
            Self::PrayerTime => "prayer_time",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AutomationAction {
    SetVolume { percent: u32 },
    SetBrightness { percent: u32 },
    SetNightLight { percent: u32 },
    SetKeepAwake { enabled: bool },
    SetDnd { enabled: bool },
    NotifyNotch { title: String, message: String },
    OpenUrl { url: String },
    WebhookPost { url: String },
    LaunchApp {
        path: String,
        #[serde(default)]
        name: String,
    },
    OpenFolder { path: String },
    MediaPlayPause,
    ClearClipboard,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalAutomationRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    #[serde(default = "default_cooldown")]
    pub cooldown_secs: u64,
    pub trigger: AutomationTrigger,
    pub actions: Vec<AutomationAction>,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_run_at: Option<i64>,
    pub last_run_status: Option<String>,
    pub last_run_summary: Option<String>,
}

fn default_cooldown() -> u64 {
    30
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationRunLog {
    pub id: String,
    pub rule_id: String,
    pub rule_name: String,
    pub trigger: String,
    pub status: String,
    pub summary: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AutomationsStore {
    #[serde(default)]
    pub rules: Vec<LocalAutomationRule>,
    #[serde(default)]
    pub runs: Vec<AutomationRunLog>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AutomationsSnapshot {
    pub rules: Vec<LocalAutomationRule>,
    pub runs: Vec<AutomationRunLog>,
}

#[derive(Debug, Deserialize)]
pub struct UpsertRuleInput {
    pub id: Option<String>,
    pub name: String,
    pub enabled: Option<bool>,
    pub cooldown_secs: Option<u64>,
    pub trigger: AutomationTrigger,
    pub actions: Vec<AutomationAction>,
}

static STORE_MUTEX: OnceLock<Mutex<()>> = OnceLock::new();
static WORKER_STARTED: AtomicBool = AtomicBool::new(false);
static ID_COUNTER: AtomicU64 = AtomicU64::new(1);
/// How often "App Closed" rules look at the process list.
const APP_CLOSED_POLL: Duration = Duration::from_secs(5);
/// The time and power triggers run once per this many polls (30 seconds).
const POLLS_PER_TICK: u32 = 6;

fn store_mutex() -> &'static Mutex<()> {
    STORE_MUTEX.get_or_init(|| Mutex::new(()))
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn local_hhmm_and_weekday() -> (String, u8) {
    let st = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    (format!("{:02}:{:02}", st.wHour, st.wMinute), st.wDayOfWeek as u8)
}

fn next_id(prefix: &str) -> String {
    let n = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}_{}_{n}", now_ms())
}

fn store_path(app: &AppHandle) -> PathBuf {
    let dir = app
        .path()
        .app_config_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("helium"));
    dir.join("local_automations.json")
}

pub fn load_store(app: &AppHandle) -> AutomationsStore {
    let _g = store_mutex().lock().unwrap_or_else(|e| e.into_inner());
    crate::json_store::load(&store_path(app)).unwrap_or_default()
}

pub fn mutate_store<R>(
    app: &AppHandle,
    f: impl FnOnce(&mut AutomationsStore) -> R,
) -> Result<(R, AutomationsStore), String> {
    let _g = store_mutex().lock().unwrap_or_else(|e| e.into_inner());
    let path = store_path(app);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Cannot create config dir: {e}"))?;
    }
    let mut store: AutomationsStore = crate::json_store::load(&path)?;
    let res = f(&mut store);
    if store.runs.len() > 40 {
        store.runs.truncate(40);
    }
    crate::json_store::save(&path, &store)?;
    Ok((res, store))
}

fn build_snapshot(store: &AutomationsStore) -> AutomationsSnapshot {
    AutomationsSnapshot {
        rules: store.rules.clone(),
        runs: store.runs.clone(),
    }
}

fn emit_snapshot(app: &AppHandle, store: &AutomationsStore) {
    let _ = app.emit("automations-updated", build_snapshot(store));
}

pub fn is_valid_open_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    trimmed.starts_with("https://") && trimmed.len() > 8
}

/// HTTPS anywhere, or plain HTTP to this computer only. The host is parsed:
/// a prefix check would accept `http://localhost.evil.com`.
pub fn is_valid_webhook_url(raw: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(raw.trim()) else {
        return false;
    };
    match url.scheme() {
        "https" => true,
        "http" => matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "[::1]")),
        _ => false,
    }
}

pub fn is_valid_launch_app_syntax(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c == '\0' || c == '\r' || c == '\n') {
        return false;
    }
    if trimmed.starts_with("\\\\") || trimmed.starts_with("//") {
        return false;
    }
    let lower = trimmed.to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("shell:appsfolder\\") {
        return !rest.trim().is_empty();
    }
    lower.ends_with(".exe") || lower.ends_with(".lnk") || lower.ends_with(".appref-ms")
}

pub fn is_valid_launch_app_path(raw: &str) -> bool {
    if !is_valid_launch_app_syntax(raw) {
        return false;
    }
    let trimmed = raw.trim();
    if trimmed.to_ascii_lowercase().starts_with("shell:appsfolder\\") {
        return true;
    }
    std::path::Path::new(trimmed).is_file()
}

pub fn is_valid_folder_path(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c == '\0' || c == '\r' || c == '\n') {
        return false;
    }
    if trimmed.starts_with("\\\\") || trimmed.starts_with("//") {
        return false;
    }
    std::path::Path::new(trimmed).is_dir()
}

pub fn is_interval_due(every_minutes: u32, last_run_at: Option<i64>, started_at: i64, now: i64) -> bool {
    let clamped = every_minutes.clamp(5, 480);
    let period_ms = (clamped as i64) * 60_000;
    let ref_ms = last_run_at.unwrap_or(started_at);
    now.saturating_sub(ref_ms) >= period_ms
}

pub fn is_idle_due(idle_secs: u64, threshold_minutes: u32, already_fired: bool) -> bool {
    let clamped = threshold_minutes.clamp(1, 240);
    !already_fired && idle_secs >= (clamped as u64) * 60
}

pub fn power_transition_event(prev_ac: Option<u8>, curr_ac: u8) -> Option<&'static str> {
    match (prev_ac, curr_ac) {
        (Some(0), 1) => Some("power_plugged"),
        (Some(1), 0) => Some("power_unplugged"),
        _ => None,
    }
}

fn read_power_status() -> Option<(u8, u8)> {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut status = SYSTEM_POWER_STATUS::default();
    if unsafe { GetSystemPowerStatus(&mut status).is_ok() } {
        Some((status.ACLineStatus, status.BatteryLifePercent))
    } else {
        None
    }
}

fn read_idle_secs() -> u64 {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    let mut lii = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    if unsafe { GetLastInputInfo(&mut lii).as_bool() } {
        let elapsed_ms = unsafe { GetTickCount() }.wrapping_sub(lii.dwTime);
        (elapsed_ms / 1000) as u64
    } else {
        0
    }
}

pub fn matches_app_exe(rule_exe: &str, fg_exe_lower: &str) -> bool {
    if fg_exe_lower.is_empty() {
        return false;
    }
    let norm = rule_exe
        .trim()
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    if norm.is_empty() {
        return false;
    }
    let fg_stem = fg_exe_lower.strip_suffix(".exe").unwrap_or(fg_exe_lower);
    let rule_stem = norm.strip_suffix(".exe").unwrap_or(&norm);
    norm == fg_exe_lower || rule_stem == fg_stem
}

pub fn is_cooldown_elapsed(last_run_at: Option<i64>, cooldown_secs: u64, now: i64) -> bool {
    match last_run_at {
        None => true,
        Some(prev) => now.saturating_sub(prev) >= (cooldown_secs as i64) * 1000,
    }
}

pub fn is_daily_due(
    time_hhmm: &str,
    weekdays: &[u8],
    last_run_at: Option<i64>,
    now_hhmm: &str,
    now_weekday: u8,
    now: i64,
) -> bool {
    if time_hhmm.trim() != now_hhmm {
        return false;
    }
    if !weekdays.is_empty() && !weekdays.contains(&now_weekday) {
        return false;
    }
    is_cooldown_elapsed(last_run_at, 65, now)
}

async fn execute_action(app: &AppHandle, rule: &LocalAutomationRule, trigger: &str, action: &AutomationAction) -> Result<String, String> {
    match action {
        AutomationAction::SetVolume { percent } => {
            let clamped = (*percent).min(100);
            crate::commands::set_volume((clamped as f32) / 100.0);
            Ok(format!("Volume {clamped}%"))
        }
        AutomationAction::SetBrightness { percent } => {
            let clamped = (*percent).clamp(5, 100);
            crate::commands::set_brightness(app.clone(), clamped);
            Ok(format!("Brightness {clamped}%"))
        }
        AutomationAction::SetNightLight { percent } => {
            let clamped = (*percent).min(100);
            crate::side_huds::set_screen_warmth(app.clone(), clamped).await?;
            Ok(format!("Night Light {clamped}%"))
        }
        AutomationAction::SetKeepAwake { enabled } => {
            crate::commands::set_keep_awake_state(*enabled);
            Ok(if *enabled { "Keep Awake On" } else { "Keep Awake Off" }.to_string())
        }
        AutomationAction::SetDnd { enabled } => {
            let _ = crate::commands::save_setting(
                app.clone(),
                "helium-notifications-silent".to_string(),
                serde_json::Value::String(enabled.to_string()),
            );
            Ok(if *enabled { "DND On" } else { "DND Off" }.to_string())
        }
        AutomationAction::NotifyNotch { title, message } => {
            let _ = app.emit(
                "automations-notch-alert",
                serde_json::json!({
                    "id": next_id("alert"),
                    "task_name": title.chars().take(120).collect::<String>(),
                    "status": "info",
                    "summary": message.chars().take(400).collect::<String>(),
                }),
            );
            Ok("Notch Alert".to_string())
        }
        AutomationAction::OpenUrl { url } => {
            if !is_valid_open_url(url) {
                return Err("URL must start with https://".to_string());
            }
            tauri_plugin_opener::open_url(url.trim(), None::<&str>)
                .map_err(|e| format!("Failed to open URL: {e}"))?;
            Ok("Opened URL".to_string())
        }
        AutomationAction::WebhookPost { url } => {
            if !is_valid_webhook_url(url) {
                return Err("Webhook URL must use HTTPS".to_string());
            }
            let client = Client::builder()
                .timeout(Duration::from_secs(15))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .map_err(|e| format!("HTTP client error: {e}"))?;
            let resp = client
                .post(url.trim())
                .json(&serde_json::json!({
                    "rule_id": rule.id,
                    "rule_name": rule.name,
                    "trigger": trigger,
                    "timestamp": now_ms(),
                }))
                .send()
                .await
                .map_err(|e| format!("Webhook failed: {e}"))?;
            let code = resp.status().as_u16();
            if code >= 400 {
                Err(format!("Webhook HTTP {code}"))
            } else {
                Ok(format!("Webhook {code}"))
            }
        }
        AutomationAction::LaunchApp { path, name } => {
            if !is_valid_launch_app_path(path) {
                return Err("Invalid or missing app path".to_string());
            }
            let trimmed_path = path.trim().to_string();
            let trimmed_name = name.trim();
            let opt_name = (!trimmed_name.is_empty()).then(|| trimmed_name.to_string());
            crate::commands::launch_new_instance(app.clone(), trimmed_path.clone(), opt_name).await;
            let label = if !trimmed_name.is_empty() {
                trimmed_name
            } else {
                trimmed_path.as_str()
            };
            Ok(format!("Launched {label}"))
        }
        AutomationAction::OpenFolder { path } => {
            if !is_valid_folder_path(path) {
                return Err("Folder not found".to_string());
            }
            tauri_plugin_opener::open_path(path.trim(), None::<&str>)
                .map_err(|e| format!("Failed to open folder: {e}"))?;
            Ok("Opened folder".to_string())
        }
        AutomationAction::MediaPlayPause => {
            crate::commands::media_play_pause();
            Ok("Media Play/Pause".to_string())
        }
        AutomationAction::ClearClipboard => {
            let _ = crate::clipboard::clipboard_clear_history(app.clone());
            Ok("Clipboard Cleared".to_string())
        }
    }
}

pub async fn execute_rule(app: AppHandle, rule_id: String, trigger: String) -> Result<AutomationRunLog, String> {
    let store = load_store(&app);
    let rule = store
        .rules
        .into_iter()
        .find(|r| r.id == rule_id)
        .ok_or_else(|| "Rule not found".to_string())?;

    let mut summaries = Vec::new();
    let mut errors = Vec::new();
    for action in &rule.actions {
        match execute_action(&app, &rule, &trigger, action).await {
            Ok(s) => summaries.push(s),
            Err(e) => errors.push(e),
        }
    }

    let status = if errors.is_empty() { "success" } else { "error" }.to_string();
    let summary = if errors.is_empty() {
        if summaries.is_empty() {
            "Done".to_string()
        } else {
            summaries.join(", ")
        }
    } else {
        errors.join("; ")
    };

    let now = now_ms();
    let log = AutomationRunLog {
        id: next_id("run"),
        rule_id: rule.id.clone(),
        rule_name: rule.name.clone(),
        trigger,
        status: status.clone(),
        summary: summary.clone(),
        created_at: now,
    };

    if let Ok((_, updated)) = mutate_store(&app, |s| {
        if let Some(r) = s.rules.iter_mut().find(|r| r.id == rule_id) {
            r.last_run_at = Some(now);
            r.last_run_status = Some(status.clone());
            r.last_run_summary = Some(summary.clone());
        }
        s.runs.insert(0, log.clone());
    }) {
        emit_snapshot(&app, &updated);
    }

    Ok(log)
}

fn automations_enabled(app: &AppHandle) -> bool {
    crate::utils::get_setting_str(app, "helium-automations-enabled").as_deref() != Some("false")
}

fn spawn_rule(app: &AppHandle, rule_id: &str, trigger: String) {
    let app = app.clone();
    let id = rule_id.to_string();
    tauri::async_runtime::spawn(async move {
        let _ = execute_rule(app, id, trigger).await;
    });
}

pub fn on_foreground_app_changed(app: &AppHandle, fg_exe_lower: &str) {
    if fg_exe_lower.is_empty() || !automations_enabled(app) {
        return;
    }
    let now = now_ms();
    for rule in load_store(app).rules {
        if let AutomationTrigger::AppFocused { exe } = &rule.trigger {
            if rule.enabled
                && matches_app_exe(exe, fg_exe_lower)
                && is_cooldown_elapsed(rule.last_run_at, rule.cooldown_secs, now)
            {
                spawn_rule(app, &rule.id, format!("app_focused:{fg_exe_lower}"));
            }
        }
    }
}

/// Remembers which watched apps were running, to notice when one has ended.
#[derive(Default)]
struct AppCloseTracker {
    /// `(rule id, exe)`, so editing a rule's app doesn't look like an app closing.
    running: std::collections::HashSet<(String, String)>,
}

impl AppCloseTracker {
    /// Takes the `(rule id, exe)` pairs to watch and the lowercase names of all
    /// running processes. Returns the ids of rules whose app has just closed.
    fn update(&mut self, watched: &[(String, String)], processes: &[String]) -> Vec<String> {
        let mut still_running = std::collections::HashSet::new();
        let mut closed = Vec::new();
        for rule in watched {
            if processes.iter().any(|p| matches_app_exe(&rule.1, p)) {
                still_running.insert(rule.clone());
            } else if self.running.contains(rule) {
                closed.push(rule.0.clone());
            }
        }
        self.running = still_running;
        closed
    }
}

/// Fires "App Closed" rules. Costs nothing unless such a rule is enabled.
fn check_closed_apps(app: &AppHandle, tracker: &mut AppCloseTracker) {
    let rules = if automations_enabled(app) {
        load_store(app).rules
    } else {
        Vec::new()
    };
    let watched: Vec<(String, String)> = rules
        .iter()
        .filter(|r| r.enabled)
        .filter_map(|r| match &r.trigger {
            AutomationTrigger::AppClosed { exe } => Some((r.id.clone(), exe.clone())),
            _ => None,
        })
        .collect();
    if watched.is_empty() {
        *tracker = AppCloseTracker::default();
        return;
    }
    // A failed snapshot says nothing about what is running, so skip this round.
    let Some(processes) = crate::process_util::snapshot() else {
        return;
    };
    let names: Vec<String> = processes.into_iter().map(|p| p.exe).collect();
    let now = now_ms();
    for rule_id in tracker.update(&watched, &names) {
        let Some(rule) = rules.iter().find(|r| r.id == rule_id) else {
            continue;
        };
        if let AutomationTrigger::AppClosed { exe } = &rule.trigger {
            if is_cooldown_elapsed(rule.last_run_at, rule.cooldown_secs, now) {
                spawn_rule(app, &rule.id, format!("app_closed:{exe}"));
            }
        }
    }
}

pub fn start_automations_worker(app: AppHandle) {
    if WORKER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::Builder::new()
        .name("helium-local-automations".to_string())
        .spawn(move || {
            let worker_started_at = now_ms();
            let mut last_ac_status: Option<u8> =
                read_power_status().map(|(ac, _)| ac).filter(|&ac| ac <= 1);
            let mut idle_fired_rules: std::collections::HashSet<String> =
                std::collections::HashSet::new();

            std::thread::sleep(Duration::from_secs(6));
            if !crate::state::SHUTTING_DOWN.load(Ordering::Relaxed)
                && automations_enabled(&app)
            {
                let store = load_store(&app);
                for rule in store.rules {
                    if rule.enabled && matches!(rule.trigger, AutomationTrigger::Startup) {
                        spawn_rule(&app, &rule.id, "startup".to_string());
                    }
                }
            }

            let mut close_tracker = AppCloseTracker::default();
            let mut polls: u32 = 0;
            while !crate::state::SHUTTING_DOWN.load(Ordering::Relaxed) {
                std::thread::sleep(APP_CLOSED_POLL);
                if crate::state::SHUTTING_DOWN.load(Ordering::Relaxed) {
                    break;
                }
                check_closed_apps(&app, &mut close_tracker);
                polls += 1;
                if polls < POLLS_PER_TICK {
                    continue;
                }
                polls = 0;
                if !automations_enabled(&app) {
                    continue;
                }
                let (now_hhmm, now_wd) = local_hhmm_and_weekday();
                let now = now_ms();
                let power = read_power_status();
                let idle_secs = read_idle_secs();
                if idle_secs < 45 {
                    idle_fired_rules.clear();
                }

                let mut power_event: Option<&'static str> = None;
                let mut is_low_batt = false;
                if let Some((ac, pct)) = power {
                    if ac <= 1 {
                        power_event = power_transition_event(last_ac_status, ac);
                        last_ac_status = Some(ac);
                        is_low_batt = ac == 0 && pct <= 20;
                    }
                }

                let store = load_store(&app);
                for rule in store.rules {
                    if !rule.enabled {
                        continue;
                    }
                    match rule.trigger {
                        AutomationTrigger::Daily {
                            ref time_hhmm,
                            ref weekdays,
                        } => {
                            if is_daily_due(
                                time_hhmm,
                                weekdays,
                                rule.last_run_at,
                                &now_hhmm,
                                now_wd,
                                now,
                            ) {
                                spawn_rule(&app, &rule.id, "daily".to_string());
                            }
                        }
                        AutomationTrigger::Interval { every_minutes } => {
                            if is_interval_due(every_minutes, rule.last_run_at, worker_started_at, now) {
                                spawn_rule(&app, &rule.id, "interval".to_string());
                            }
                        }
                        AutomationTrigger::PowerPlugged => {
                            if power_event == Some("power_plugged")
                                && is_cooldown_elapsed(rule.last_run_at, rule.cooldown_secs, now)
                            {
                                spawn_rule(&app, &rule.id, "power_plugged".to_string());
                            }
                        }
                        AutomationTrigger::PowerUnplugged => {
                            if power_event == Some("power_unplugged")
                                && is_cooldown_elapsed(rule.last_run_at, rule.cooldown_secs, now)
                            {
                                spawn_rule(&app, &rule.id, "power_unplugged".to_string());
                            }
                        }
                        AutomationTrigger::LowBattery => {
                            if is_low_batt
                                && is_cooldown_elapsed(
                                    rule.last_run_at,
                                    rule.cooldown_secs.max(600),
                                    now,
                                )
                            {
                                spawn_rule(&app, &rule.id, "low_battery".to_string());
                            }
                        }
                        AutomationTrigger::Idle { minutes } => {
                            if is_idle_due(idle_secs, minutes, idle_fired_rules.contains(&rule.id))
                                && is_cooldown_elapsed(rule.last_run_at, rule.cooldown_secs, now)
                            {
                                idle_fired_rules.insert(rule.id.clone());
                                spawn_rule(&app, &rule.id, "idle".to_string());
                            }
                        }
                        _ => {}
                    }
                }
            }
        })
        .ok();
}

#[tauri::command]
pub fn automations_get_snapshot(app: AppHandle) -> AutomationsSnapshot {
    let store = load_store(&app);
    build_snapshot(&store)
}

#[tauri::command]
pub fn automations_upsert_rule(
    app: AppHandle,
    input: UpsertRuleInput,
) -> Result<AutomationsSnapshot, String> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("Rule name is required".to_string());
    }
    let now = now_ms();
    let (_, store) = mutate_store(&app, |s| {
        if let Some(ref existing_id) = input.id {
            if let Some(rule) = s.rules.iter_mut().find(|r| &r.id == existing_id) {
                rule.name = name;
                if let Some(en) = input.enabled {
                    rule.enabled = en;
                }
                if let Some(cd) = input.cooldown_secs {
                    rule.cooldown_secs = cd.clamp(5, 3600);
                }
                rule.trigger = input.trigger;
                rule.actions = input.actions;
                rule.updated_at = now;
                return;
            }
        }
        s.rules.push(LocalAutomationRule {
            id: next_id("rule"),
            name,
            enabled: input.enabled.unwrap_or(true),
            cooldown_secs: input.cooldown_secs.unwrap_or(30).clamp(5, 3600),
            trigger: input.trigger,
            actions: input.actions,
            created_at: now,
            updated_at: now,
            last_run_at: None,
            last_run_status: None,
            last_run_summary: None,
        });
    })?;
    emit_snapshot(&app, &store);
    Ok(build_snapshot(&store))
}

#[tauri::command]
pub fn automations_delete_rule(app: AppHandle, rule_id: String) -> Result<AutomationsSnapshot, String> {
    let (_, store) = mutate_store(&app, |s| {
        s.rules.retain(|r| r.id != rule_id);
    })?;
    emit_snapshot(&app, &store);
    Ok(build_snapshot(&store))
}

#[tauri::command]
pub fn automations_toggle_rule(
    app: AppHandle,
    rule_id: String,
    enabled: bool,
) -> Result<AutomationsSnapshot, String> {
    let now = now_ms();
    let (_, store) = mutate_store(&app, |s| {
        if let Some(r) = s.rules.iter_mut().find(|r| r.id == rule_id) {
            r.enabled = enabled;
            r.updated_at = now;
        }
    })?;
    emit_snapshot(&app, &store);
    Ok(build_snapshot(&store))
}

#[tauri::command]
pub async fn automations_run_now(app: AppHandle, rule_id: String) -> Result<AutomationRunLog, String> {
    execute_rule(app, rule_id, "manual".to_string()).await
}

#[tauri::command]
pub async fn automations_fire_event(app: AppHandle, event_kind: String) -> Result<usize, String> {
    if !automations_enabled(&app) {
        return Ok(0);
    }
    let store = load_store(&app);
    let now = now_ms();
    let mut fired = 0usize;
    for rule in store.rules {
        if !rule.enabled {
            continue;
        }
        if rule.trigger.kind_label() == event_kind
            && is_cooldown_elapsed(rule.last_run_at, rule.cooldown_secs, now)
        {
            spawn_rule(&app, &rule.id, event_kind.clone());
            fired += 1;
        }
    }
    Ok(fired)
}

#[tauri::command]
pub fn automations_clear_runs(app: AppHandle) -> Result<AutomationsSnapshot, String> {
    let (_, store) = mutate_store(&app, |s| {
        s.runs.clear();
    })?;
    emit_snapshot(&app, &store);
    Ok(build_snapshot(&store))
}

#[tauri::command]
pub fn automations_open_settings(app: AppHandle) {
    crate::commands::open_settings_window(app.clone());
    let _ = app.emit_to("settings", "open-settings-tab", "automations");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_app_exe_handles_case_and_extension() {
        assert!(matches_app_exe("acad.exe", "acad.exe"));
        assert!(matches_app_exe("ACAD", "acad.exe"));
        assert!(matches_app_exe(r"C:\Program Files\App\Code.exe", "code.exe"));
        assert!(!matches_app_exe("notepad.exe", "acad.exe"));
        assert!(!matches_app_exe("", "acad.exe"));
    }

    #[test]
    fn app_closed_fires_once_when_the_process_ends() {
        let watched = [("r1".to_string(), "acad.exe".to_string())];
        let on = ["explorer.exe".to_string(), "acad.exe".to_string()];
        let off = ["explorer.exe".to_string()];
        let mut tracker = AppCloseTracker::default();

        assert!(tracker.update(&watched, &off).is_empty(), "never ran");
        assert!(tracker.update(&watched, &on).is_empty());
        assert!(tracker.update(&watched, &on).is_empty(), "still running");
        assert_eq!(tracker.update(&watched, &off), vec!["r1"]);
        assert!(tracker.update(&watched, &off).is_empty(), "only once");

        tracker.update(&watched, &on);
        let edited = [("r1".to_string(), "code.exe".to_string())];
        assert!(tracker.update(&edited, &on).is_empty(), "rule was edited");
    }

    #[test]
    fn cooldown_blocks_rapid_retrigger() {
        let now = 1_000_000;
        assert!(is_cooldown_elapsed(None, 30, now));
        assert!(!is_cooldown_elapsed(Some(now - 10_000), 30, now));
        assert!(is_cooldown_elapsed(Some(now - 30_000), 30, now));
    }

    #[test]
    fn daily_due_respects_time_weekdays_and_cooldown() {
        let now = 2_000_000;
        assert!(is_daily_due("22:00", &[1, 3, 5], None, "22:00", 3, now));
        assert!(!is_daily_due("22:00", &[1, 3, 5], None, "22:01", 3, now));
        assert!(!is_daily_due("22:00", &[1, 3, 5], None, "22:00", 2, now));
        assert!(!is_daily_due("22:00", &[], Some(now - 20_000), "22:00", 2, now));
    }

    #[test]
    fn url_validation_blocks_dangerous_schemes() {
        assert!(is_valid_open_url("https://example.com"));
        assert!(!is_valid_open_url("http://example.com"));
        assert!(!is_valid_open_url("file:///C:/Windows/System32/cmd.exe"));
        assert!(!is_valid_open_url("javascript:alert(1)"));

        assert!(is_valid_webhook_url("https://hooks.example.com/123"));
        assert!(is_valid_webhook_url("http://127.0.0.1:8080/hook"));
        assert!(is_valid_webhook_url("http://localhost:5678/webhook/x"));
        assert!(!is_valid_webhook_url("http://evil.com/hook"));
        assert!(!is_valid_webhook_url("http://localhost.evil.com/hook"));
        assert!(!is_valid_webhook_url("http://127.0.0.1.evil.com/hook"));
        assert!(!is_valid_webhook_url("http://localhost@evil.com/hook"));
    }

    #[test]
    fn launch_app_syntax_blocks_unc_and_scripts() {
        assert!(is_valid_launch_app_syntax(r"C:\Program Files\App\app.exe"));
        assert!(is_valid_launch_app_syntax(r"C:\Users\me\Desktop\App.lnk"));
        assert!(is_valid_launch_app_syntax(r"shell:AppsFolder\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App"));
        assert!(!is_valid_launch_app_syntax(""));
        assert!(!is_valid_launch_app_syntax(r"\\server\share\app.exe"));
        assert!(!is_valid_launch_app_syntax(r"C:\temp\evil.bat"));
        assert!(!is_valid_launch_app_syntax(r"C:\temp\evil.ps1"));
    }

    #[test]
    fn interval_due_respects_period_and_clamp() {
        let start = 1_000_000;
        assert!(!is_interval_due(30, None, start, start + 29 * 60_000));
        assert!(is_interval_due(30, None, start, start + 30 * 60_000));
        assert!(!is_interval_due(1, Some(start), start, start + 4 * 60_000));
        assert!(is_interval_due(1, Some(start), start, start + 5 * 60_000));
    }

    #[test]
    fn idle_due_fires_once_per_stretch() {
        assert!(!is_idle_due(299, 5, false));
        assert!(is_idle_due(300, 5, false));
        assert!(!is_idle_due(600, 5, true));
    }

    #[test]
    fn power_transition_detects_edges_only() {
        assert_eq!(power_transition_event(Some(0), 1), Some("power_plugged"));
        assert_eq!(power_transition_event(Some(1), 0), Some("power_unplugged"));
        assert_eq!(power_transition_event(Some(1), 1), None);
        assert_eq!(power_transition_event(None, 1), None);
    }
}
