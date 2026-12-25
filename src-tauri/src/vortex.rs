use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, VecDeque};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

use crate::process_util::kill_child_tree;
use crate::utils::lock_recover;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
use crate::utils::CREATE_NO_WINDOW;

const YTDLP_WIN_URL: &str =
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum StopReason {
    Cancelled,
    Paused,
}

impl StopReason {
    fn message(self) -> String {
        match self {
            Self::Cancelled => "Download cancelled",
            Self::Paused => "Download paused",
        }
        .to_string()
    }
}

#[derive(Default)]
struct ControlState {
    stop: Option<StopReason>,
    child: Option<Child>,
}

/// Stop switch for one download. Each download owns its own, so stopping one
/// can't affect the next. A stop requested before yt-dlp has started is
/// remembered and applied as soon as the process is attached.
#[derive(Default)]
struct DownloadControl {
    state: Mutex<ControlState>,
}

impl DownloadControl {
    fn stop(&self, reason: StopReason) {
        let child = {
            let mut state = lock_recover(&self.state);
            state.stop.get_or_insert(reason);
            state.child.take()
        };
        if let Some(mut child) = child {
            kill_child_tree(&mut child);
        }
    }

    fn check(&self) -> Result<(), String> {
        match lock_recover(&self.state).stop {
            Some(reason) => Err(reason.message()),
            None => Ok(()),
        }
    }

    fn attach(&self, mut child: Child) -> Result<(), String> {
        let mut state = lock_recover(&self.state);
        if let Some(reason) = state.stop {
            drop(state);
            kill_child_tree(&mut child);
            return Err(reason.message());
        }
        state.child = Some(child);
        Ok(())
    }

    /// Waits for the attached process, or reports why the download was stopped.
    fn wait(&self) -> Result<ExitStatus, String> {
        let child = {
            let mut state = lock_recover(&self.state);
            if let Some(reason) = state.stop {
                return Err(reason.message());
            }
            state.child.take()
        };
        child
            .ok_or_else(|| "Download process ended unexpectedly".to_string())?
            .wait()
            .map_err(|e| format!("Failed waiting for yt-dlp: {e}"))
    }
}

static ACTIVE_DOWNLOAD: Mutex<Option<Arc<DownloadControl>>> = Mutex::new(None);

/// Stops whatever is running and makes `next` the active download.
fn replace_active(next: Option<Arc<DownloadControl>>, reason: StopReason) {
    let previous = std::mem::replace(&mut *lock_recover(&ACTIVE_DOWNLOAD), next);
    if let Some(previous) = previous {
        previous.stop(reason);
    }
}

pub fn shutdown() {
    replace_active(None, StopReason::Cancelled);
}

pub fn is_allowed_ytdlp_redirect(url: &reqwest::Url) -> bool {
    if url.scheme() != "https" {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let host = host.to_ascii_lowercase();
    host == "github.com"
        || host == "objects.githubusercontent.com"
        || host == "release-assets.githubusercontent.com"
        || host.ends_with(".githubusercontent.com")
        || host.ends_with(".github.com")
}

fn ytdlp_data_path(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_data_dir().ok()?.join("tools");
    Some(dir.join("yt-dlp.exe"))
}

fn find_ytdlp(app: &AppHandle) -> Option<PathBuf> {
    if let Some(path) = ytdlp_data_path(app) {
        if path.is_file() {
            return Some(path);
        }
    }
    if let Ok(paths) = std::env::var("PATH") {
        for dir in std::env::split_paths(&paths) {
            let candidate = dir.join("yt-dlp.exe");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn find_ffmpeg(app: &AppHandle) -> Option<PathBuf> {
    let base_dirs = [
        app.path().app_data_dir().ok(),
        app.path().app_config_dir().ok(),
        app.path().app_local_data_dir().ok(),
    ];
    for base in base_dirs.into_iter().flatten() {
        let candidates = [
            base.join("tools").join("ffmpeg.exe"),
            base.join("converter").join("bin").join("ffmpeg.exe"),
            base.join("converter")
                .join("engines")
                .join("ffmpeg")
                .join("bin")
                .join("ffmpeg.exe"),
            base.join("converter")
                .join("engines")
                .join("ffmpeg")
                .join("ffmpeg.exe"),
            base.join("bin").join("ffmpeg.exe"),
        ];
        for c in candidates {
            if c.is_file() {
                return Some(c);
            }
        }
    }
    if let Ok(path_env) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_env) {
            let candidate = dir.join("ffmpeg.exe");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn emit_status(app: &AppHandle, stage: &str, message: &str) {
    let _ = app.emit(
        "vortex-status",
        serde_json::json!({
            "stage": stage,
            "message": message,
        }),
    );
}

async fn ensure_ytdlp(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(existing) = find_ytdlp(app) {
        return Ok(existing);
    }
    download_ytdlp_to_data_dir(app).await
}

async fn download_ytdlp_to_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let target = ytdlp_data_path(app)
        .ok_or_else(|| "Unable to resolve app data directory for yt-dlp".to_string())?;
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create tools directory: {e}"))?;
    }

    emit_status(app, "downloading_tool", "Downloading yt-dlp...");

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                attempt.error("Too many redirects while downloading yt-dlp")
            } else if is_allowed_ytdlp_redirect(attempt.url()) {
                attempt.follow()
            } else {
                attempt.error("Blocked redirect to untrusted host")
            }
        }))
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))?;

    let resp = client
        .get(YTDLP_WIN_URL)
        .header("User-Agent", "Helium-Desktop")
        .send()
        .await
        .map_err(|e| format!("Failed to download yt-dlp: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Failed to download yt-dlp (HTTP {})", resp.status()));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed to read yt-dlp download: {e}"))?;

    if bytes.len() < 1024 * 1024 {
        return Err("Downloaded yt-dlp binary looks incomplete".to_string());
    }

    let tmp = target.with_extension("exe.tmp");
    std::fs::write(&tmp, &bytes)
        .map_err(|e| format!("Failed to write temporary yt-dlp binary: {e}"))?;
    std::fs::rename(&tmp, &target)
        .map_err(|e| format!("Failed to finalize yt-dlp binary: {e}"))?;

    emit_status(app, "ready", "yt-dlp ready");
    Ok(target)
}

pub fn resolve_download_dir(app: &AppHandle) -> PathBuf {
    if let Some(custom) = crate::utils::get_setting_str(app, "helium-vortex-download-dir") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            let p = PathBuf::from(trimmed);
            if std::fs::create_dir_all(&p).is_ok() {
                return p;
            }
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let downloads = PathBuf::from(profile).join("Downloads").join("Helium");
        if std::fs::create_dir_all(&downloads).is_ok() {
            return downloads;
        }
    }
    let fallback = std::env::temp_dir().join("Helium Downloads");
    let _ = std::fs::create_dir_all(&fallback);
    fallback
}

const KNOWN_SOURCES: &[(&str, &str)] = &[
    ("youtube.com", "YouTube"),
    ("youtu.be", "YouTube"),
    ("tiktok.com", "TikTok"),
    ("instagram.com", "Instagram"),
    ("twitter.com", "X"),
    ("x.com", "X"),
    ("facebook.com", "Facebook"),
    ("fb.watch", "Facebook"),
    ("soundcloud.com", "SoundCloud"),
    ("vimeo.com", "Vimeo"),
    ("dailymotion.com", "Dailymotion"),
    ("dai.ly", "Dailymotion"),
    ("archive.org", "Archive.org"),
    ("bilibili.com", "Bilibili"),
    ("b23.tv", "Bilibili"),
    ("reddit.com", "Reddit"),
    ("redd.it", "Reddit"),
    ("twitch.tv", "Twitch"),
];

fn host_matches(host: &str, domain: &str) -> bool {
    host.strip_suffix(domain)
        .is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
}

pub fn detect_source_name(url: &str) -> String {
    let host = reqwest::Url::parse(url.trim())
        .ok()
        .and_then(|u| u.host_str().map(str::to_ascii_lowercase))
        .unwrap_or_default();
    if let Some((_, name)) = KNOWN_SOURCES
        .iter()
        .find(|(domain, _)| host_matches(&host, domain))
    {
        return (*name).to_string();
    }
    let bare = host.trim_start_matches("www.");
    let mut chars = bare.chars();
    match chars.next() {
        Some(first) => format!("{}{}", first.to_ascii_uppercase(), chars.as_str()),
        None => "Web".to_string(),
    }
}

pub fn is_supported_media_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    let Ok(parsed) = reqwest::Url::parse(trimmed) else {
        return false;
    };
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let host = host.to_ascii_lowercase();
    let path = parsed.path().to_ascii_lowercase();
    let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();

    if host == "youtu.be" {
        return !segments.is_empty();
    }
    if host == "youtube.com" || host.ends_with(".youtube.com") {
        return path.starts_with("/watch")
            || path.starts_with("/shorts/")
            || path.starts_with("/live/")
            || path.starts_with("/embed/");
    }
    if host == "vm.tiktok.com" || host == "vt.tiktok.com" {
        return !segments.is_empty();
    }
    if host == "tiktok.com" || host.ends_with(".tiktok.com") {
        return path.contains("/video/") || path.contains("/photo/");
    }
    if host == "instagram.com" || host.ends_with(".instagram.com") {
        return path.starts_with("/reel/")
            || path.starts_with("/reels/")
            || path.starts_with("/p/")
            || path.starts_with("/tv/");
    }
    if host == "x.com"
        || host.ends_with(".x.com")
        || host == "twitter.com"
        || host.ends_with(".twitter.com")
    {
        return path.contains("/status/");
    }
    if host == "fb.watch" {
        return !segments.is_empty();
    }
    if host == "facebook.com" || host.ends_with(".facebook.com") {
        return path.starts_with("/watch")
            || path.starts_with("/reel/")
            || path.contains("/videos/")
            || path.starts_with("/share/v/")
            || path.starts_with("/share/r/");
    }
    if host == "soundcloud.com" || host.ends_with(".soundcloud.com") {
        return segments.len() >= 2;
    }
    if host == "vimeo.com" || host.ends_with(".vimeo.com") {
        return segments
            .first()
            .map(|s| s.chars().all(|c| c.is_ascii_digit()) && !s.is_empty())
            .unwrap_or(false);
    }
    if host == "dai.ly" {
        return !segments.is_empty();
    }
    if host == "dailymotion.com" || host.ends_with(".dailymotion.com") {
        return path.starts_with("/video/");
    }
    if host == "clips.twitch.tv" {
        return !segments.is_empty();
    }
    if host == "twitch.tv" || host.ends_with(".twitch.tv") {
        return path.starts_with("/videos/");
    }
    if host == "v.redd.it" {
        return !segments.is_empty();
    }
    if host == "reddit.com" || host.ends_with(".reddit.com") {
        return path.contains("/comments/");
    }
    if host == "b23.tv" {
        return !segments.is_empty();
    }
    if host == "bilibili.com" || host.ends_with(".bilibili.com") {
        return path.starts_with("/video/");
    }

    matches!(
        Path::new(&path)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or(""),
        "mp4" | "mp3" | "m4a" | "webm" | "mkv" | "wav" | "flac" | "m3u8"
    )
}

pub fn format_duration(seconds: Option<f64>) -> String {
    let Some(secs_f) = seconds else {
        return "N/A".to_string();
    };
    if secs_f <= 0.0 || !secs_f.is_finite() {
        return "N/A".to_string();
    }
    let total = secs_f as u64;
    let hrs = total / 3600;
    let mins = (total % 3600) / 60;
    let secs = total % 60;
    if hrs > 0 {
        format!("{hrs:02}:{mins:02}:{secs:02}")
    } else {
        format!("{mins:02}:{secs:02}")
    }
}

pub fn format_size(bytes: u64) -> String {
    if bytes == 0 {
        return "N/A".to_string();
    }
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut val = bytes as f64;
    for unit in UNITS {
        if val < 1024.0 || unit == "TB" {
            return if unit == "B" {
                format!("{bytes} B")
            } else {
                format!("{val:.1} {unit}")
            };
        }
        val /= 1024.0;
    }
    format!("{bytes} B")
}

pub fn build_format_selector(media_type: &str, quality: &str, has_ffmpeg: bool) -> String {
    let is_audio = matches!(
        media_type.trim().to_ascii_lowercase().as_str(),
        "audio" | "mp3" | "sound"
    );
    if is_audio {
        return if has_ffmpeg {
            "bestaudio/best".to_string()
        } else {
            "bestaudio[ext=m4a]/bestaudio/best".to_string()
        };
    }

    let q = quality.trim().to_ascii_lowercase();
    let height_opt: Option<u32> = if let Some(rest) = q.strip_prefix("height:") {
        rest.trim().parse::<u32>().ok()
    } else if q == "medium" || q == "standard" {
        Some(720)
    } else if q == "low" {
        Some(360)
    } else {
        let stripped = q.strip_suffix('p').unwrap_or(&q);
        stripped.parse::<u32>().ok()
    };

    if let Some(h) = height_opt {
        if has_ffmpeg {
            format!(
                "bestvideo[height<={h}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<={h}]+bestaudio/best[height<={h}]/best"
            )
        } else {
            format!("best[height<={h}][ext=mp4]/best[height<={h}]/best")
        }
    } else if has_ffmpeg {
        "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best".to_string()
    } else {
        "best[ext=mp4]/best".to_string()
    }
}

fn audio_bitrate_for_quality(quality: &str) -> &'static str {
    match quality.trim().to_ascii_lowercase().as_str() {
        "medium" | "192" | "192k" => "192",
        "low" | "128" | "128k" => "128",
        _ => "320",
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct VortexQualityOption {
    pub height: u32,
    pub label: String,
    pub quality_id: String,
    pub fps: Option<u32>,
    pub size_str: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct VortexMediaInfo {
    pub title: String,
    pub uploader: String,
    pub duration: Option<f64>,
    pub duration_str: String,
    pub webpage_url: String,
    pub source: String,
    pub thumbnail_data_url: Option<String>,
    pub qualities: Vec<VortexQualityOption>,
    pub ffmpeg_available: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct VortexSearchItem {
    pub id: String,
    pub title: String,
    pub url: String,
    pub uploader: String,
    pub duration: Option<f64>,
    pub duration_str: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum VortexProbeResult {
    Media { media: VortexMediaInfo },
    Search { query: String, items: Vec<VortexSearchItem> },
}

#[derive(Debug, Clone, Deserialize)]
pub struct VortexDownloadInput {
    pub url: String,
    pub media_type: String,
    pub quality: String,
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default)]
    pub title_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct VortexProgressEvent {
    pub stage: String,
    pub percent: f64,
    pub downloaded: u64,
    pub total: u64,
    pub speed_str: String,
    pub eta_str: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct VortexDownloadResult {
    pub filepath: String,
    pub filename: String,
    pub filesize: u64,
    pub filesize_str: String,
    pub media_type: String,
    pub quality: String,
    pub title: String,
    pub source_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct VortexEngineStatus {
    pub ytdlp_ready: bool,
    pub ffmpeg_ready: bool,
    pub download_dir: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct VortexUpdateCheck {
    pub current_version: Option<String>,
    pub latest_version: Option<String>,
    pub update_available: bool,
}

pub fn parse_progress_line(line: &str) -> Option<VortexProgressEvent> {
    let payload = line.trim().strip_prefix("VORTEX_PROG|")?;
    let parts: Vec<&str> = payload.split('|').collect();
    if parts.len() < 6 {
        return None;
    }
    let pct_str = parts[0].trim().trim_end_matches('%').trim();
    let percent = pct_str.parse::<f64>().unwrap_or(0.0).clamp(0.0, 100.0);
    let downloaded = parts[1].trim().parse::<u64>().unwrap_or(0);
    let total_exact = parts[2].trim().parse::<u64>().unwrap_or(0);
    let total_est = parts[3].trim().parse::<u64>().unwrap_or(0);
    let total = if total_exact > 0 { total_exact } else { total_est };

    let speed_bytes = parts[4].trim().parse::<f64>().ok().filter(|v| *v > 0.0);
    let speed_str = match speed_bytes {
        Some(s) => format!("{}/s", format_size(s as u64)),
        None => String::new(),
    };
    let eta_secs = parts[5].trim().parse::<f64>().ok().filter(|v| *v >= 0.0);
    let eta_str = match eta_secs {
        Some(e) => format_duration(Some(e)),
        None => String::new(),
    };

    Some(VortexProgressEvent {
        stage: "downloading".to_string(),
        percent,
        downloaded,
        total,
        speed_str,
        eta_str,
    })
}

async fn fetch_thumbnail_data_url(url: &str) -> Option<String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return None;
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
        .ok()?;
    let resp = client
        .get(url)
        .header("User-Agent", "Helium-Desktop")
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let ct = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("image/jpeg")
        .split(';')
        .next()
        .unwrap_or("image/jpeg")
        .trim()
        .to_string();
    if !ct.starts_with("image/") {
        return None;
    }
    let bytes = resp.bytes().await.ok()?;
    if bytes.is_empty() || bytes.len() > 512 * 1024 {
        return None;
    }
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Some(format!("data:{ct};base64,{b64}"))
}

fn quality_label_for_height(h: u32) -> String {
    match h {
        4320.. => "8K".to_string(),
        2160..=4319 => "4K".to_string(),
        1440..=2159 => "2K".to_string(),
        _ => format!("{h}p"),
    }
}

fn extract_qualities_from_json(info: &serde_json::Value) -> Vec<VortexQualityOption> {
    let Some(formats) = info.get("formats").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let mut by_height: BTreeMap<u32, (Option<u32>, u64)> = BTreeMap::new();
    for f in formats {
        let vcodec = f.get("vcodec").and_then(|v| v.as_str()).unwrap_or("");
        if vcodec.is_empty() || vcodec == "none" {
            continue;
        }
        let ext = f.get("ext").and_then(|v| v.as_str()).unwrap_or("");
        if matches!(ext, "mhtml" | "m4a" | "mp3" | "opus" | "wav" | "aac") {
            continue;
        }
        let note = f.get("format_note").and_then(|v| v.as_str()).unwrap_or("");
        if note == "storyboard" {
            continue;
        }
        let height = f
            .get("height")
            .and_then(|v| v.as_u64())
            .map(|h| h as u32)
            .or_else(|| {
                let res = f.get("resolution").and_then(|v| v.as_str())?;
                res.split('x').nth(1)?.trim().parse::<u32>().ok()
            });
        let Some(h) = height.filter(|h| *h >= 144) else {
            continue;
        };
        let fps = f.get("fps").and_then(|v| v.as_f64()).map(|v| v.round() as u32);
        let size = f
            .get("filesize")
            .and_then(|v| v.as_u64())
            .or_else(|| f.get("filesize_approx").and_then(|v| v.as_u64()))
            .unwrap_or(0);

        let entry = by_height.entry(h).or_insert((fps, size));
        if fps.unwrap_or(0) > entry.0.unwrap_or(0) {
            entry.0 = fps;
        }
        if size > entry.1 {
            entry.1 = size;
        }
    }

    by_height
        .into_iter()
        .rev()
        .take(6)
        .map(|(h, (fps, size))| VortexQualityOption {
            height: h,
            label: quality_label_for_height(h),
            quality_id: format!("height:{h}"),
            fps: fps.filter(|f| *f > 30),
            size_str: format_size(size),
        })
        .collect()
}

/// Retry after YouTube refuses a request. Refusals come and go, so the default
/// clients get a second chance, with one more client beside them.
const YOUTUBE_FALLBACK_ARGS: [&str; 2] =
    ["--extractor-args", "youtube:player_client=default,android_vr"];

/// Whether a failed download is worth one more try.
fn is_youtube_refusal(error: &str) -> bool {
    let error = error.to_ascii_lowercase();
    [
        "http error 403",
        "not a bot",
        "page needs to be reloaded",
        "requested format is not available",
    ]
    .iter()
    .any(|needle| error.contains(needle))
}

fn is_youtube_url(url: &str) -> bool {
    detect_source_name(url) == "YouTube"
}

/// yt-dlp versions are dates; `--js-runtimes` arrived in 2025.11.12.
fn version_supports_js_runtimes(version: &str) -> bool {
    let mut parts = version.trim().split('.').map(|p| p.parse::<u32>().ok());
    match (parts.next().flatten(), parts.next().flatten(), parts.next().flatten()) {
        (Some(y), Some(m), Some(d)) => (y, m, d) >= (2025, 11, 12),
        _ => false,
    }
}

/// Lets yt-dlp use Node.js when it is installed (yt-dlp ignores the option when
/// it is not). Older versions reject the option, so the version is checked
/// first, once per binary.
fn js_runtime_args(ytdlp: &Path) -> &'static [&'static str] {
    type Checked = Option<(PathBuf, Option<std::time::SystemTime>, bool)>;
    static CHECKED: Mutex<Checked> = Mutex::new(None);

    let modified = std::fs::metadata(ytdlp).and_then(|m| m.modified()).ok();
    let mut checked = lock_recover(&CHECKED);
    let known = checked
        .as_ref()
        .filter(|(path, time, _)| path == ytdlp && *time == modified)
        .map(|(_, _, supported)| *supported);
    let supported = known.unwrap_or_else(|| {
        let version = run_ytdlp_with_timeout(
            ytdlp,
            &["--version"],
            Duration::from_secs(15),
            "Could not read yt-dlp version",
        );
        match version {
            Ok(v) => {
                let supported = version_supports_js_runtimes(&v);
                *checked = Some((ytdlp.to_path_buf(), modified, supported));
                supported
            }
            Err(_) => false,
        }
    });
    if supported {
        &["--js-runtimes", "node"]
    } else {
        &[]
    }
}

fn run_ytdlp_with_timeout(
    ytdlp: &Path,
    args: &[&str],
    timeout: Duration,
    fallback_err: &str,
) -> Result<String, String> {
    let mut cmd = Command::new(ytdlp);
    cmd.env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to run yt-dlp: {e}"))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let out_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut s) = stdout {
            let _ = s.read_to_end(&mut buf);
        }
        buf
    });
    let err_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut s) = stderr {
            let _ = s.read_to_end(&mut buf);
        }
        buf
    });

    let deadline = Instant::now() + timeout;
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break st,
            Ok(None) => {
                if Instant::now() >= deadline {
                    kill_child_tree(&mut child);
                    let _ = out_handle.join();
                    let _ = err_handle.join();
                    return Err("Timed out while fetching media info".to_string());
                }
                std::thread::sleep(Duration::from_millis(80));
            }
            Err(e) => {
                kill_child_tree(&mut child);
                return Err(format!("Failed waiting for yt-dlp: {e}"));
            }
        }
    };

    let out_bytes = out_handle.join().unwrap_or_default();
    let err_bytes = err_handle.join().unwrap_or_default();

    if !status.success() {
        let err = String::from_utf8_lossy(&err_bytes).trim().to_string();
        return Err(if err.is_empty() {
            fallback_err.to_string()
        } else {
            err.lines().last().unwrap_or(&err).chars().take(220).collect()
        });
    }

    Ok(String::from_utf8_lossy(&out_bytes).into_owned())
}

fn extract_json_object(raw: &str) -> &str {
    let trimmed = raw.trim();
    match (trimmed.find('{'), trimmed.rfind('}')) {
        (Some(start), Some(end)) if end >= start => &trimmed[start..=end],
        _ => trimmed,
    }
}

fn youtube_shorts_watch_fallback(url: &str) -> Option<String> {
    let parsed = reqwest::Url::parse(url.trim()).ok()?;
    let host = parsed.host_str()?.to_ascii_lowercase();
    if !host.contains("youtube.com") {
        return None;
    }
    let mut segments = parsed.path_segments()?;
    if segments.next()? != "shorts" {
        return None;
    }
    let id = segments.next()?.trim();
    if id.is_empty() {
        return None;
    }
    Some(format!("https://www.youtube.com/watch?v={id}"))
}

#[tauri::command]
pub async fn vortex_probe(app: AppHandle, query: String) -> Result<VortexProbeResult, String> {
    let trimmed = query.trim().to_string();
    if trimmed.is_empty() {
        return Err("Enter a URL or search query".to_string());
    }

    let ytdlp = ensure_ytdlp(&app).await?;
    let has_ffmpeg = find_ffmpeg(&app).is_some();
    let is_url = trimmed.starts_with("http://") || trimmed.starts_with("https://");

    if is_url {
        let ytdlp_clone = ytdlp.clone();
        let url_clone = trimmed.clone();
        let raw_json = tauri::async_runtime::spawn_blocking(move || {
            let mut base_args = vec![
                "--dump-single-json",
                "--no-playlist",
                "--no-check-formats",
                "--no-warnings",
                "--socket-timeout",
                "10",
                "--extractor-retries",
                "2",
            ];
            let is_youtube = is_youtube_url(&url_clone);
            if is_youtube {
                base_args.extend(js_runtime_args(&ytdlp_clone));
            }
            let mut args = base_args.clone();
            args.push(&url_clone);
            let primary = run_ytdlp_with_timeout(
                &ytdlp_clone,
                &args,
                Duration::from_secs(30),
                "Could not read media info from URL",
            );
            if primary.is_ok() {
                return primary;
            }
            if is_youtube {
                let fallback_url = youtube_shorts_watch_fallback(&url_clone)
                    .unwrap_or_else(|| url_clone.clone());
                let mut args = base_args;
                args.extend(YOUTUBE_FALLBACK_ARGS);
                args.push(&fallback_url);
                let retry = run_ytdlp_with_timeout(
                    &ytdlp_clone,
                    &args,
                    Duration::from_secs(30),
                    "Could not read media info from URL",
                );
                if retry.is_ok() {
                    return retry;
                }
            }
            primary
        })
        .await
        .map_err(|e| format!("Probe task failed: {e}"))??;

        let mut info: serde_json::Value = serde_json::from_str(extract_json_object(&raw_json))
            .map_err(|e| format!("Invalid media metadata: {e}"))?;
        if let Some(entries) = info.get("entries").and_then(|v| v.as_array()) {
            if let Some(first) = entries.iter().find(|e| !e.is_null()) {
                info = first.clone();
            }
        }

        let webpage_url = info
            .get("webpage_url")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(&trimmed)
            .to_string();
        let title = info
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("Media")
            .to_string();
        let uploader = info
            .get("uploader")
            .or_else(|| info.get("channel"))
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown")
            .to_string();
        let duration = info.get("duration").and_then(|v| v.as_f64());
        let duration_str = format_duration(duration);
        let source = detect_source_name(&webpage_url);
        let qualities = extract_qualities_from_json(&info);
        let thumb_url = info
            .get("thumbnail")
            .and_then(|v| v.as_str())
            .map(ToString::to_string);
        let thumbnail_data_url = match thumb_url {
            Some(ref u) => fetch_thumbnail_data_url(u).await,
            None => None,
        };

        Ok(VortexProbeResult::Media {
            media: VortexMediaInfo {
                title,
                uploader,
                duration,
                duration_str,
                webpage_url,
                source,
                thumbnail_data_url,
                qualities,
                ffmpeg_available: has_ffmpeg,
            },
        })
    } else {
        let ytdlp_clone = ytdlp.clone();
        let q_clone = trimmed.clone();
        let raw_json = tauri::async_runtime::spawn_blocking(move || {
            let search_arg = format!("ytsearch6:{q_clone}");
            run_ytdlp_with_timeout(
                &ytdlp_clone,
                &[
                    "--flat-playlist",
                    "--dump-single-json",
                    "--no-check-formats",
                    "--no-warnings",
                    "--socket-timeout",
                    "10",
                    "--extractor-retries",
                    "1",
                    &search_arg,
                ],
                Duration::from_secs(25),
                "Search failed",
            )
        })
        .await
        .map_err(|e| format!("Search task failed: {e}"))??;

        let parsed: serde_json::Value =
            serde_json::from_str(&raw_json).map_err(|e| format!("Invalid search response: {e}"))?;
        let mut items = Vec::new();
        if let Some(entries) = parsed.get("entries").and_then(|v| v.as_array()) {
            for entry in entries {
                if entry.is_null() {
                    continue;
                }
                let id = entry
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let url = entry
                    .get("url")
                    .and_then(|v| v.as_str())
                    .map(ToString::to_string)
                    .or_else(|| {
                        if !id.is_empty() {
                            Some(format!("https://www.youtube.com/watch?v={id}"))
                        } else {
                            None
                        }
                    });
                let Some(url) = url else {
                    continue;
                };
                let title = entry
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Media")
                    .to_string();
                let uploader = entry
                    .get("uploader")
                    .or_else(|| entry.get("channel"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("YouTube")
                    .to_string();
                let duration = entry.get("duration").and_then(|v| v.as_f64());
                items.push(VortexSearchItem {
                    id,
                    title,
                    source: detect_source_name(&url),
                    url,
                    uploader,
                    duration,
                    duration_str: format_duration(duration),
                });
            }
        }
        Ok(VortexProbeResult::Search {
            query: trimmed,
            items,
        })
    }
}

#[tauri::command]
pub async fn vortex_download(
    app: AppHandle,
    input: VortexDownloadInput,
) -> Result<VortexDownloadResult, String> {
    let url = input.url.trim().to_string();
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Invalid media URL".to_string());
    }

    let control = Arc::new(DownloadControl::default());
    replace_active(Some(Arc::clone(&control)), StopReason::Cancelled);

    let ytdlp = ensure_ytdlp(&app).await?;
    control.check()?;
    let download_dir = resolve_download_dir(&app);
    let ffmpeg = find_ffmpeg(&app);
    let has_ffmpeg = ffmpeg.is_some();

    let _ = app.emit(
        "vortex-progress",
        VortexProgressEvent {
            stage: "preparing".to_string(),
            percent: 0.0,
            downloaded: 0,
            total: 0,
            speed_str: String::new(),
            eta_str: String::new(),
        },
    );

    let media_type = input.media_type.clone();
    let quality = input.quality.clone();
    let format_pref = input
        .format
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let title_hint = input.title_hint.clone();
    let source_url = url.clone();
    let app_clone = app.clone();

    let result = tauri::async_runtime::spawn_blocking(move || {
        let is_audio = matches!(
            media_type.trim().to_ascii_lowercase().as_str(),
            "audio" | "mp3" | "sound"
        );
        let is_original_video = !is_audio && format_pref == "original";
        let selector = if is_original_video {
            let h_opt: Option<u32> = if let Some(rest) = quality.trim().to_ascii_lowercase().strip_prefix("height:") {
                rest.trim().parse::<u32>().ok()
            } else {
                quality.trim().to_ascii_lowercase().strip_suffix('p').unwrap_or(quality.trim()).parse::<u32>().ok()
            };
            match h_opt {
                Some(h) => format!("bestvideo*[height<={h}]+bestaudio/best[height<={h}]/best"),
                None => "bestvideo*+bestaudio/best".to_string(),
            }
        } else {
            build_format_selector(&media_type, &quality, has_ffmpeg)
        };
        let outtmpl = download_dir
            .join("%(title)s [%(id)s].%(ext)s")
            .to_string_lossy()
            .into_owned();

        let started_at = std::time::SystemTime::now();
        let nanos = started_at
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let path_file = std::env::temp_dir().join(format!(
            "helium-vortex-path-{}-{nanos}.txt",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&path_file);

        let mut args: Vec<String> = vec![
            "--no-playlist".into(),
            "--continue".into(),
            "--concurrent-fragments".into(),
            "4".into(),
            "--http-chunk-size".into(),
            "10M".into(),
            "--socket-timeout".into(),
            "15".into(),
            "--no-check-formats".into(),
            "--no-warnings".into(),
            "--windows-filenames".into(),
            "--newline".into(),
            "--progress".into(),
            "--progress-template".into(),
            "download:VORTEX_PROG|%(progress._percent_str)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s".into(),
            "--print".into(),
            "after_move:VORTEX_FILE|%(filepath)s".into(),
            "--print-to-file".into(),
            "after_move:%(filepath)s".into(),
            path_file.to_string_lossy().into_owned(),
            "-f".into(),
            selector,
            "-o".into(),
            outtmpl,
        ];

        if let Some(ref ff) = ffmpeg {
            let loc = ff.parent().unwrap_or(ff).to_string_lossy().into_owned();
            args.push("--ffmpeg-location".into());
            args.push(loc);
        }

        if is_audio {
            if has_ffmpeg {
                if format_pref == "m4a" {
                    args.extend([
                        "-x".into(),
                        "--audio-format".into(),
                        "m4a".into(),
                        "--add-metadata".into(),
                    ]);
                } else {
                    let bitrate = audio_bitrate_for_quality(&quality);
                    args.extend([
                        "-x".into(),
                        "--audio-format".into(),
                        "mp3".into(),
                        "--audio-quality".into(),
                        format!("{bitrate}K"),
                        "--add-metadata".into(),
                    ]);
                }
            }
        } else if has_ffmpeg && !is_original_video {
            args.extend(["--merge-output-format".into(), "mp4".into()]);
        }

        let is_youtube = is_youtube_url(&url);
        if is_youtube {
            args.extend(js_runtime_args(&ytdlp).iter().map(|a| a.to_string()));
        }
        args.push(url);

        let mut can_fall_back = is_youtube;
        let (final_filepath, path_report) = loop {
            let mut cmd = Command::new(&ytdlp);
            cmd.env("PYTHONUTF8", "1")
                .env("PYTHONIOENCODING", "utf-8")
                .args(&args)
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            #[cfg(target_os = "windows")]
            cmd.creation_flags(CREATE_NO_WINDOW);

            let mut child = cmd
                .spawn()
                .map_err(|e| format!("Failed to start download: {e}"))?;

            let stdout = child.stdout.take();
            let stderr = child.stderr.take();

            control.attach(child)?;

            let stderr_tail = Arc::new(Mutex::new(VecDeque::<String>::with_capacity(10)));
            let err_handle = stderr.map(|err_stream| {
                let tail_ref = Arc::clone(&stderr_tail);
                std::thread::Builder::new()
                    .name("helium-vortex-stderr".to_string())
                    .spawn(move || {
                        let reader = BufReader::new(err_stream);
                        for line in reader.lines().map_while(Result::ok) {
                            let trimmed = line.trim();
                            if !trimmed.is_empty() {
                                let mut guard = tail_ref.lock().unwrap_or_else(|e| e.into_inner());
                                if guard.len() >= 10 {
                                    guard.pop_front();
                                }
                                guard.push_back(trimmed.to_string());
                            }
                        }
                    })
                    .ok()
            });

            let mut final_filepath: Option<String> = None;
            if let Some(out_stream) = stdout {
                let mut reader = BufReader::new(out_stream);
                let mut buf = Vec::new();
                loop {
                    buf.clear();
                    match reader.read_until(b'\n', &mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(_) => {
                            let line = String::from_utf8_lossy(&buf);
                            if let Some(ev) = parse_progress_line(&line) {
                                let _ = app_clone.emit("vortex-progress", &ev);
                            } else if line.contains("[Merger]")
                                || line.contains("[ExtractAudio]")
                                || line.contains("[Fixup")
                            {
                                let _ = app_clone.emit(
                                    "vortex-progress",
                                    VortexProgressEvent {
                                        stage: "processing".to_string(),
                                        percent: 99.0,
                                        downloaded: 0,
                                        total: 0,
                                        speed_str: String::new(),
                                        eta_str: String::new(),
                                    },
                                );
                            } else if let Some(path) = line.trim().strip_prefix("VORTEX_FILE|") {
                                if !path.trim().is_empty() {
                                    final_filepath = Some(path.trim().to_string());
                                }
                            }
                        }
                    }
                }
            }

            if let Some(Some(h)) = err_handle {
                let _ = h.join();
            }

            let status = control.wait();
            // Read the path file before any early return so it never lingers in %TEMP%.
            let path_report = std::fs::read_to_string(&path_file).ok();
            let _ = std::fs::remove_file(&path_file);
            let status = status?;

            if !status.success() {
                let detail = stderr_tail
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .back()
                    .cloned();
                if can_fall_back && detail.as_deref().is_some_and(is_youtube_refusal) {
                    can_fall_back = false;
                    args.extend(YOUTUBE_FALLBACK_ARGS.iter().map(|a| a.to_string()));
                    continue;
                }
                return Err(match detail {
                    Some(d) => d.chars().take(220).collect(),
                    None => format!("Download failed ({status})"),
                });
            }
            break (final_filepath, path_report);
        };

        let from_file = path_report.and_then(|content| {
            content
                .lines()
                .rev()
                .map(str::trim)
                .find(|l| !l.is_empty())
                .map(ToString::to_string)
        });

        let mut resolved_path = from_file
            .filter(|p| Path::new(p).is_file())
            .or_else(|| final_filepath.filter(|p| Path::new(p).is_file()));

        if resolved_path.is_none() {
            let min_mtime = started_at
                .checked_sub(Duration::from_secs(2))
                .unwrap_or(started_at);
            if let Ok(entries) = std::fs::read_dir(&download_dir) {
                let mut newest: Option<(std::time::SystemTime, PathBuf)> = None;
                for entry in entries.flatten() {
                    let p = entry.path();
                    if !p.is_file() {
                        continue;
                    }
                    let ext = p
                        .extension()
                        .and_then(|e| e.to_str())
                        .unwrap_or("")
                        .to_ascii_lowercase();
                    if ext == "part" || ext == "ytdl" {
                        continue;
                    }
                    if let Ok(meta) = entry.metadata() {
                        if let Ok(modified) = meta.modified() {
                            if modified >= min_mtime
                                && newest.as_ref().map(|(t, _)| modified > *t).unwrap_or(true)
                            {
                                newest = Some((modified, p));
                            }
                        }
                    }
                }
                resolved_path = newest.map(|(_, p)| p.to_string_lossy().into_owned());
            }
        }

        let filepath = resolved_path.ok_or_else(|| "Downloaded file path not found".to_string())?;
        let path_obj = Path::new(&filepath);
        let filename = path_obj
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("media")
            .to_string();
        let filesize = std::fs::metadata(path_obj).map(|m| m.len()).unwrap_or(0);
        let title = title_hint
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| {
                path_obj
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or(&filename)
                    .to_string()
            });

        let res = VortexDownloadResult {
            filepath,
            filename,
            filesize,
            filesize_str: format_size(filesize),
            media_type: if is_audio { "audio" } else { "video" }.to_string(),
            quality,
            title,
            source_url,
        };
        let _ = app_clone.emit("vortex-finished", &res);
        Ok(res)
    })
    .await
    .map_err(|e| format!("Download task failed: {e}"))??;

    Ok(result)
}

/// Runs off the UI thread: ending a process tree waits for it to exit.
async fn stop_active(reason: StopReason) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || replace_active(None, reason))
        .await
        .map_err(|e| format!("Failed to stop download: {e}"))
}

#[tauri::command]
pub async fn vortex_cancel() -> Result<(), String> {
    stop_active(StopReason::Cancelled).await
}

#[tauri::command]
pub async fn vortex_pause() -> Result<(), String> {
    stop_active(StopReason::Paused).await
}

#[tauri::command]
pub fn vortex_get_download_dir(app: AppHandle) -> String {
    resolve_download_dir(&app).to_string_lossy().into_owned()
}

#[tauri::command]
pub fn vortex_open_file(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("File not found".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(&target)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open file: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn vortex_reveal(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("Path not found".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        if target.is_dir() {
            Command::new("explorer.exe")
                .arg(&target)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Failed to open folder: {e}"))?;
        } else {
            let arg = format!("/select,\"{}\"", target.to_string_lossy());
            Command::new("explorer.exe")
                .raw_arg(&arg)
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Failed to reveal file: {e}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn vortex_check_files_exist(paths: Vec<String>) -> Vec<bool> {
    paths.iter().map(|p| Path::new(p).is_file()).collect()
}

#[tauri::command]
pub fn vortex_copy_to_desktop(path: String) -> Result<String, String> {
    let src = PathBuf::from(&path);
    if !src.is_file() {
        return Err("FILE_MISSING".to_string());
    }
    let profile = std::env::var("USERPROFILE")
        .map_err(|_| "Desktop folder not found".to_string())?;
    let desktop = PathBuf::from(profile).join("Desktop");
    if !desktop.is_dir() {
        std::fs::create_dir_all(&desktop)
            .map_err(|e| format!("Failed to access Desktop: {e}"))?;
    }

    let file_name = src
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("media_download");
    let stem = Path::new(file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("media_download");
    let ext = Path::new(file_name).extension().and_then(|s| s.to_str());

    let mut dest = desktop.join(file_name);
    let mut counter: usize = 2;
    while dest.exists() {
        let candidate = match ext {
            Some(e) if !e.is_empty() => format!("{stem} ({counter}).{e}"),
            _ => format!("{stem} ({counter})"),
        };
        dest = desktop.join(candidate);
        counter += 1;
    }

    std::fs::copy(&src, &dest).map_err(|e| format!("Failed to copy to Desktop: {e}"))?;
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn vortex_engine_status(app: AppHandle) -> VortexEngineStatus {
    VortexEngineStatus {
        ytdlp_ready: find_ytdlp(&app).is_some(),
        ffmpeg_ready: find_ffmpeg(&app).is_some(),
        download_dir: resolve_download_dir(&app).to_string_lossy().into_owned(),
    }
}

#[tauri::command]
pub async fn vortex_update_ytdlp(app: AppHandle) -> Result<String, String> {
    download_ytdlp_to_data_dir(&app).await?;
    Ok("ok".to_string())
}

#[tauri::command]
pub async fn vortex_check_ytdlp_update(app: AppHandle) -> Result<VortexUpdateCheck, String> {
    let Some(ytdlp) = find_ytdlp(&app) else {
        return Ok(VortexUpdateCheck {
            current_version: None,
            latest_version: None,
            update_available: false,
        });
    };

    let current_version = tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new(&ytdlp);
        cmd.arg("--version");
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd.output().ok()?;
        if !out.status.success() {
            return None;
        }
        let s = String::from_utf8_lossy(&out.stdout)
            .lines()
            .next()?
            .trim()
            .to_string();
        if s.is_empty() { None } else { Some(s) }
    })
    .await
    .map_err(|e| format!("Version check task failed: {e}"))?;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))?;

    let resp = client
        .head("https://github.com/yt-dlp/yt-dlp/releases/latest")
        .header("User-Agent", "Helium-Desktop")
        .send()
        .await
        .map_err(|e| format!("Failed to check yt-dlp release: {e}"))?;

    let latest_version = resp
        .headers()
        .get(reqwest::header::LOCATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|loc| loc.rsplit("/releases/tag/").next())
        .map(|tag| tag.trim().trim_start_matches('v').to_string())
        .filter(|s| !s.is_empty());

    let update_available = current_version.is_some()
        && latest_version.is_some()
        && current_version != latest_version;

    Ok(VortexUpdateCheck {
        current_version,
        latest_version,
        update_available,
    })
}

fn percent_decode_utf8(input: &str) -> Result<String, String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return Err("Invalid percent encoding".to_string());
            }
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3])
                .map_err(|_| "Invalid percent encoding".to_string())?;
            let val = u8::from_str_radix(hex, 16)
                .map_err(|_| "Invalid percent encoding".to_string())?;
            out.push(val);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "Invalid UTF-8 path".to_string())
}

fn media_mime_for_path(path: &Path) -> Option<&'static str> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())?
        .to_ascii_lowercase();
    match ext.as_str() {
        "mp4" | "m4v" => Some("video/mp4"),
        "webm" => Some("video/webm"),
        "mkv" => Some("video/x-matroska"),
        "mov" => Some("video/quicktime"),
        "avi" => Some("video/x-msvideo"),
        "mp3" => Some("audio/mpeg"),
        "m4a" => Some("audio/mp4"),
        "wav" => Some("audio/wav"),
        "ogg" | "opus" => Some("audio/ogg"),
        "flac" => Some("audio/flac"),
        "aac" => Some("audio/aac"),
        _ => None,
    }
}

fn parse_byte_range(header: &str, file_len: u64, max_chunk: u64) -> Option<(u64, u64)> {
    if file_len == 0 {
        return None;
    }
    let spec = header.trim().strip_prefix("bytes=")?;
    let first = spec.split(',').next()?.trim();
    let (start_s, end_s) = first.split_once('-')?;
    let start_s = start_s.trim();
    let end_s = end_s.trim();

    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = file_len.saturating_sub(suffix);
        return Some((start, file_len - 1));
    }

    let start: u64 = start_s.parse().ok()?;
    if start >= file_len {
        return None;
    }

    let end = if end_s.is_empty() {
        if max_chunk > 0 {
            start.saturating_add(max_chunk.saturating_sub(1)).min(file_len - 1)
        } else {
            file_len - 1
        }
    } else {
        let parsed_end: u64 = end_s.parse().ok()?;
        if parsed_end < start {
            return None;
        }
        parsed_end.min(file_len - 1)
    };

    Some((start, end))
}

fn media_error_response(
    status: tauri::http::StatusCode,
    msg: &str,
) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .header("Access-Control-Allow-Origin", "*")
        .body(msg.as_bytes().to_vec())
        .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
}

pub(crate) fn handle_media_protocol_request(
    request: tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    use tauri::http::{Method, Response, StatusCode};

    if request.method() == Method::OPTIONS {
        return Response::builder()
            .status(StatusCode::NO_CONTENT)
            .header("Access-Control-Allow-Origin", "*")
            .header("Access-Control-Allow-Headers", "Range")
            .header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
            .body(Vec::new())
            .unwrap_or_else(|_| Response::new(Vec::new()));
    }

    if request.method() != Method::GET && request.method() != Method::HEAD {
        return media_error_response(StatusCode::METHOD_NOT_ALLOWED, "Method not allowed");
    }

    let raw_path = request
        .uri()
        .query()
        .and_then(|q| {
            q.split('&').find_map(|pair| {
                let (k, v) = pair.split_once('=')?;
                if k == "path" {
                    Some(v)
                } else {
                    None
                }
            })
        })
        .unwrap_or("");

    if raw_path.is_empty() {
        return media_error_response(StatusCode::BAD_REQUEST, "Missing path");
    }

    let Ok(decoded_path) = percent_decode_utf8(raw_path) else {
        return media_error_response(StatusCode::BAD_REQUEST, "Invalid path encoding");
    };

    let path_obj = Path::new(&decoded_path);
    let Some(mime) = media_mime_for_path(path_obj) else {
        return media_error_response(StatusCode::FORBIDDEN, "Unsupported media type");
    };

    let Ok(meta) = std::fs::metadata(path_obj) else {
        return media_error_response(StatusCode::NOT_FOUND, "File not found");
    };
    if !meta.is_file() {
        return media_error_response(StatusCode::NOT_FOUND, "File not found");
    }
    let file_len = meta.len();

    if let Some(range_val) = request.headers().get(tauri::http::header::RANGE) {
        let range_str = range_val.to_str().unwrap_or("");
        let Some((start, end)) = parse_byte_range(range_str, file_len, 2 * 1024 * 1024) else {
            return Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header("Content-Range", format!("bytes */{file_len}"))
                .header("Accept-Ranges", "bytes")
                .header("Access-Control-Allow-Origin", "*")
                .body(Vec::new())
                .unwrap_or_else(|_| Response::new(Vec::new()));
        };

        let chunk_len = end - start + 1;
        let content_range = format!("bytes {start}-{end}/{file_len}");

        if request.method() == Method::HEAD {
            return Response::builder()
                .status(StatusCode::PARTIAL_CONTENT)
                .header("Content-Type", mime)
                .header("Content-Length", chunk_len.to_string())
                .header("Content-Range", content_range)
                .header("Accept-Ranges", "bytes")
                .header("Access-Control-Allow-Origin", "*")
                .body(Vec::new())
                .unwrap_or_else(|_| Response::new(Vec::new()));
        }

        let mut file = match std::fs::File::open(path_obj) {
            Ok(f) => f,
            Err(_) => return media_error_response(StatusCode::NOT_FOUND, "File not found"),
        };
        if file.seek(SeekFrom::Start(start)).is_err() {
            return media_error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Failed to seek media file",
            );
        }
        let mut buf = Vec::with_capacity(chunk_len as usize);
        if file.take(chunk_len).read_to_end(&mut buf).is_err() {
            return media_error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Failed to read media file",
            );
        }

        return Response::builder()
            .status(StatusCode::PARTIAL_CONTENT)
            .header("Content-Type", mime)
            .header("Content-Length", buf.len().to_string())
            .header("Content-Range", content_range)
            .header("Accept-Ranges", "bytes")
            .header("Access-Control-Allow-Origin", "*")
            .body(buf)
            .unwrap_or_else(|_| Response::new(Vec::new()));
    }

    if request.method() == Method::HEAD {
        return Response::builder()
            .status(StatusCode::OK)
            .header("Content-Type", mime)
            .header("Content-Length", file_len.to_string())
            .header("Accept-Ranges", "bytes")
            .header("Access-Control-Allow-Origin", "*")
            .body(Vec::new())
            .unwrap_or_else(|_| Response::new(Vec::new()));
    }

    let Ok(buf) = std::fs::read(path_obj) else {
        return media_error_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to read media file",
        );
    };

    Response::builder()
        .status(StatusCode::OK)
        .header("Content-Type", mime)
        .header("Content-Length", buf.len().to_string())
        .header("Accept-Ranges", "bytes")
        .header("Access-Control-Allow-Origin", "*")
        .body(buf)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn js_runtimes_option_needs_a_recent_ytdlp() {
        assert!(version_supports_js_runtimes("2025.11.12"));
        assert!(version_supports_js_runtimes("2026.08.19\n"));
        assert!(version_supports_js_runtimes("2026.01.02.123456"));
        assert!(!version_supports_js_runtimes("2025.10.22"));
        assert!(!version_supports_js_runtimes("unknown"));
    }

    #[test]
    fn only_refusals_restart_a_download() {
        assert!(is_youtube_refusal(
            "ERROR: unable to download video data: HTTP Error 403: Forbidden"
        ));
        assert!(is_youtube_refusal("Sign in to confirm you\u{2019}re not a bot"));
        assert!(!is_youtube_refusal("ERROR: [youtube] abc: Private video"));
        assert!(!is_youtube_refusal("ERROR: No space left on device"));
    }

    #[test]
    fn only_youtube_links_get_the_youtube_fallback() {
        assert!(is_youtube_url("https://youtu.be/abc"));
        assert!(is_youtube_url("https://www.youtube.com/shorts/abc"));
        assert!(!is_youtube_url("https://example.org/?u=youtube.com"));
    }

    #[test]
    fn detects_known_media_sources() {
        assert_eq!(detect_source_name("https://www.youtube.com/watch?v=abc"), "YouTube");
        assert_eq!(detect_source_name("https://youtu.be/abc"), "YouTube");
        assert_eq!(detect_source_name("https://www.tiktok.com/@u/video/1"), "TikTok");
        assert_eq!(detect_source_name("https://www.instagram.com/reel/xyz/"), "Instagram");
        assert_eq!(detect_source_name("https://x.com/user/status/123"), "X");
        assert_eq!(detect_source_name("https://soundcloud.com/artist/track"), "SoundCloud");
        assert_eq!(detect_source_name("https://vimeo.com/123456"), "Vimeo");
    }

    #[test]
    fn source_name_matches_the_host_not_a_substring() {
        assert_eq!(detect_source_name("https://www.dropbox.com/a.mp4"), "Dropbox.com");
        assert_eq!(detect_source_name("https://example.org/?u=youtube.com"), "Example.org");
        assert_eq!(detect_source_name("https://mobile.x.com/u/status/1"), "X");
        assert_eq!(detect_source_name("not a url"), "Web");
    }

    fn long_running_child() -> Child {
        // cmd starts ping, giving a parent and child pair like yt-dlp and ffmpeg.
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", "ping -n 60 127.0.0.1"]).stdout(Stdio::piped());
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.spawn().unwrap()
    }

    #[test]
    fn stop_before_the_process_starts_is_not_lost() {
        let control = DownloadControl::default();
        control.stop(StopReason::Cancelled);
        assert_eq!(control.attach(long_running_child()), Err("Download cancelled".to_string()));
        assert_eq!(control.check(), Err("Download cancelled".to_string()));
    }

    #[test]
    fn pause_ends_the_whole_process_tree() {
        let control = DownloadControl::default();
        let mut child = long_running_child();
        let mut stdout = child.stdout.take().unwrap();
        control.attach(child).unwrap();
        std::thread::sleep(Duration::from_millis(500));

        let started = Instant::now();
        control.stop(StopReason::Paused);
        // The pipe only closes once every process holding it is gone.
        let _ = stdout.read_to_end(&mut Vec::new());
        assert!(started.elapsed() < Duration::from_secs(10));
        assert_eq!(control.wait().unwrap_err(), "Download paused");
    }

    #[test]
    fn stopping_one_download_leaves_the_next_alone() {
        let first = DownloadControl::default();
        let second = DownloadControl::default();
        first.stop(StopReason::Cancelled);
        assert!(first.check().is_err());
        assert!(second.check().is_ok());
    }

    #[test]
    fn parses_progress_template_line() {
        let line = "VORTEX_PROG| 45.2%|1048576|2097152|NA|524288|12";
        let ev = parse_progress_line(line).expect("should parse progress");
        assert_eq!(ev.stage, "downloading");
        assert!((ev.percent - 45.2).abs() < 0.01);
        assert_eq!(ev.downloaded, 1_048_576);
        assert_eq!(ev.total, 2_097_152);
        assert_eq!(ev.speed_str, "512.0 KB/s");
        assert_eq!(ev.eta_str, "00:12");

        assert_eq!(parse_progress_line("[download] Destination: foo.mp4"), None);
    }

    #[test]
    fn builds_video_and_audio_format_selectors() {
        let audio_ff = build_format_selector("audio", "high", true);
        assert_eq!(audio_ff, "bestaudio/best");

        let video_1080 = build_format_selector("video", "height:1080", true);
        assert!(video_1080.contains("height<=1080"));
        assert!(video_1080.contains("bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]"));

        let video_no_ff = build_format_selector("video", "720p", false);
        assert_eq!(video_no_ff, "best[height<=720][ext=mp4]/best[height<=720]/best");
    }

    #[test]
    fn allows_only_https_github_redirects_for_ytdlp() {
        let ok_gh = reqwest::Url::parse("https://github.com/yt-dlp/yt-dlp/releases").unwrap();
        let ok_assets = reqwest::Url::parse("https://release-assets.githubusercontent.com/yt-dlp.exe").unwrap();
        let bad_http = reqwest::Url::parse("http://github.com/yt-dlp/yt-dlp").unwrap();
        let bad_host = reqwest::Url::parse("https://evil.com/yt-dlp.exe").unwrap();

        assert!(is_allowed_ytdlp_redirect(&ok_gh));
        assert!(is_allowed_ytdlp_redirect(&ok_assets));
        assert!(!is_allowed_ytdlp_redirect(&bad_http));
        assert!(!is_allowed_ytdlp_redirect(&bad_host));
    }

    #[test]
    fn matches_only_real_media_urls() {
        assert!(is_supported_media_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assert!(is_supported_media_url("https://youtu.be/dQw4w9WgXcQ"));
        assert!(is_supported_media_url("https://www.tiktok.com/@user/video/12345"));
        assert!(is_supported_media_url("https://www.instagram.com/reel/abc123/"));
        assert!(is_supported_media_url("https://x.com/user/status/999"));
        assert!(is_supported_media_url("https://soundcloud.com/artist/track"));
        assert!(is_supported_media_url("https://cdn.example.com/audio.mp3"));

        assert!(!is_supported_media_url("https://www.google.com/search?q=test"));
        assert!(!is_supported_media_url("https://github.com/AbdulllrahmanDev/Helium"));
        assert!(!is_supported_media_url("https://www.youtube.com/"));
        assert!(!is_supported_media_url("not a url"));
    }

    #[test]
    fn decodes_utf8_percent_encoded_paths() {
        let encoded = "C%3A%5CUsers%5CDev%5C%D9%81%D9%8A%D8%AF%D9%8A%D9%88%20%2B%20test.mp4";
        let decoded = percent_decode_utf8(encoded).expect("valid utf-8 percent encoding");
        assert_eq!(decoded, "C:\\Users\\Dev\\فيديو + test.mp4");
        assert!(percent_decode_utf8("bad%2").is_err());
    }

    #[test]
    fn allows_only_media_mime_types() {
        assert_eq!(
            media_mime_for_path(Path::new("clip.MP4")),
            Some("video/mp4")
        );
        assert_eq!(
            media_mime_for_path(Path::new("track.mp3")),
            Some("audio/mpeg")
        );
        assert_eq!(
            media_mime_for_path(Path::new("audio.m4a")),
            Some("audio/mp4")
        );
        assert_eq!(media_mime_for_path(Path::new("secret.txt")), None);
        assert_eq!(media_mime_for_path(Path::new("config.json")), None);
    }

    #[test]
    fn parses_http_byte_ranges_with_chunk_cap() {
        // Open-ended range caps at max_chunk
        assert_eq!(
            parse_byte_range("bytes=0-", 10_000_000, 2_097_152),
            Some((0, 2_097_151))
        );
        // Explicit range
        assert_eq!(
            parse_byte_range("bytes=100-299", 1000, 2_097_152),
            Some((100, 299))
        );
        // Suffix range
        assert_eq!(
            parse_byte_range("bytes=-250", 1000, 2_097_152),
            Some((750, 999))
        );
        // Out of bounds / invalid
        assert_eq!(parse_byte_range("bytes=1000-", 1000, 2_097_152), None);
        assert_eq!(parse_byte_range("bytes=500-200", 1000, 2_097_152), None);
        assert_eq!(parse_byte_range("items=0-10", 1000, 2_097_152), None);
    }

    #[test]
    fn extracts_json_object_and_shorts_watch_fallback() {
        assert_eq!(
            extract_json_object("WARNING: something\n{\"id\":\"abc\"}\n"),
            "{\"id\":\"abc\"}"
        );
        assert_eq!(
            youtube_shorts_watch_fallback("https://www.youtube.com/shorts/6rCGviX1Ka8?feature=share"),
            Some("https://www.youtube.com/watch?v=6rCGviX1Ka8".to_string())
        );
        assert_eq!(
            youtube_shorts_watch_fallback("https://www.youtube.com/watch?v=6rCGviX1Ka8"),
            None
        );
    }
}
