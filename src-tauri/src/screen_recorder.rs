use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

use crate::utils::{lock_recover, CREATE_NO_WINDOW};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MonitorSource {
    pub index: usize,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowSource {
    pub hwnd: isize,
    pub title: String,
    pub process_name: String,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenRecordSources {
    pub monitors: Vec<MonitorSource>,
    pub windows: Vec<WindowSource>,
    pub ffmpeg_available: bool,
    pub encoder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenRecordRequest {
    pub mode: String, // "monitor" | "window"
    pub monitor_index: Option<usize>,
    pub window_title: Option<String>,
    pub window_hwnd: Option<isize>,
    pub fps: Option<u32>,
    pub include_system_audio: bool,
    pub include_mic: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ScreenRecordStatus {
    pub recording: bool,
    pub finalizing: bool,
    pub elapsed_ms: u64,
    pub target_label: String,
    pub encoder: String,
    pub output_path: Option<String>,
    pub error: Option<String>,
}

struct ActiveScreenSession {
    child: Child,
    audio_stop: Arc<AtomicBool>,
    audio_handle: Option<JoinHandle<()>>,
    audio_samples: Arc<Mutex<Vec<i16>>>,
    include_audio: bool,
    video_temp_path: PathBuf,
    final_output_path: PathBuf,
    ffmpeg_exe: PathBuf,
    started_at: Instant,
    target_label: String,
    encoder: String,
    ticker_stop: Arc<AtomicBool>,
}

static RECORDER_SESSION: OnceLock<Mutex<Option<ActiveScreenSession>>> = OnceLock::new();
static LAST_STATUS: OnceLock<Mutex<ScreenRecordStatus>> = OnceLock::new();

fn session_mutex() -> &'static Mutex<Option<ActiveScreenSession>> {
    RECORDER_SESSION.get_or_init(|| Mutex::new(None))
}

fn status_mutex() -> &'static Mutex<ScreenRecordStatus> {
    LAST_STATUS.get_or_init(|| Mutex::new(ScreenRecordStatus::default()))
}

fn set_and_emit_status(app: &AppHandle, status: ScreenRecordStatus) {
    {
        let mut g = lock_recover(status_mutex());
        *g = status.clone();
    }
    let _ = app.emit("screen-recorder-status", &status);
}

fn find_ffmpeg_exe(app: &AppHandle) -> Option<PathBuf> {
    let base_dirs = [
        app.path().app_config_dir().ok(),
        app.path().app_local_data_dir().ok(),
    ];
    for base in base_dirs.into_iter().flatten() {
        let candidates = [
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

fn detect_best_encoder(ffmpeg_exe: &Path) -> String {
    let out = Command::new(ffmpeg_exe)
        .args(["-hide_banner", "-encoders"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(output) = out {
        let stdout = String::from_utf8_lossy(&output.stdout);
        for candidate in ["h264_nvenc", "h264_amf", "h264_qsv"] {
            if stdout.contains(candidate) && probe_encoder(ffmpeg_exe, candidate) {
                return candidate.to_string();
            }
        }
    }
    "libx264".to_string()
}

fn probe_encoder(ffmpeg_exe: &Path, encoder: &str) -> bool {
    let pix_fmt = if encoder == "h264_qsv" {
        "nv12"
    } else {
        "yuv420p"
    };
    let mut cmd = Command::new(ffmpeg_exe);
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=256x256:r=30",
        "-frames:v",
        "1",
        "-vf",
        &format!("format={pix_fmt}"),
        "-c:v",
        encoder,
        "-pix_fmt",
        pix_fmt,
        "-f",
        "null",
        "-",
    ])
    .creation_flags(CREATE_NO_WINDOW)
    .stdout(Stdio::null())
    .stderr(Stdio::null());

    cmd.status().map(|s| s.success()).unwrap_or(false)
}

fn enumerate_monitors() -> Vec<MonitorSource> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{LPARAM, RECT};
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFOEXW,
    };

    unsafe extern "system" fn enum_proc(
        hmon: HMONITOR,
        _hdc: HDC,
        _rc: *mut RECT,
        data: LPARAM,
    ) -> BOOL {
        let list = &mut *(data.0 as *mut Vec<MonitorSource>);
        let mut info = MONITORINFOEXW::default();
        info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(hmon, &mut info.monitorInfo as *mut _ as *mut _).as_bool() {
            let r = info.monitorInfo.rcMonitor;
            let w = r.right - r.left;
            let h = r.bottom - r.top;
            let is_primary = (info.monitorInfo.dwFlags & 1) != 0;
            let idx = list.len();
            let raw_name = String::from_utf16_lossy(
                &info
                    .szDevice
                    .iter()
                    .take_while(|&&c| c != 0)
                    .copied()
                    .collect::<Vec<u16>>(),
            );
            let label = if raw_name.trim().is_empty() {
                format!("Display {}", idx + 1)
            } else {
                format!("{} ({}×{})", raw_name.trim_start_matches(r"\\.\"), w, h)
            };
            list.push(MonitorSource {
                index: idx,
                name: label,
                x: r.left,
                y: r.top,
                width: w,
                height: h,
                is_primary,
            });
        }
        BOOL(1)
    }

    let mut monitors = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(enum_proc),
            LPARAM(&mut monitors as *mut _ as isize),
        );
    }
    monitors
}

fn enumerate_windows() -> Vec<WindowSource> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::System::Threading::GetCurrentProcessId;
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowRect, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
        IsWindowVisible,
    };

    struct Ctx {
        own_pid: u32,
        list: Vec<WindowSource>,
    }

    unsafe extern "system" fn enum_win_proc(hwnd: HWND, data: LPARAM) -> BOOL {
        let ctx = &mut *(data.0 as *mut Ctx);
        if !IsWindowVisible(hwnd).as_bool() {
            return BOOL(1);
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 || pid == ctx.own_pid {
            return BOOL(1);
        }

        let mut cloaked: u32 = 0;
        let _ = DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            &mut cloaked as *mut u32 as *mut _,
            std::mem::size_of::<u32>() as u32,
        );
        if cloaked != 0 {
            return BOOL(1);
        }

        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return BOOL(1);
        }
        let mut buf = vec![0u16; (len as usize) + 1];
        let copied = GetWindowTextW(hwnd, &mut buf);
        if copied <= 0 {
            return BOOL(1);
        }
        let title = String::from_utf16_lossy(&buf[..copied as usize])
            .trim()
            .to_string();
        if title.is_empty() || title == "Program Manager" {
            return BOOL(1);
        }

        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return BOOL(1);
        }
        let w = rect.right - rect.left;
        let h = rect.bottom - rect.top;
        if w < 120 || h < 80 {
            return BOOL(1);
        }

        let process_name = crate::services::process_name_for_pid(pid)
            .unwrap_or_default()
            .trim_end_matches(".exe")
            .to_string();

        ctx.list.push(WindowSource {
            hwnd: hwnd.0 as isize,
            title,
            process_name,
            width: w,
            height: h,
        });
        BOOL(1)
    }

    let mut ctx = Ctx {
        own_pid: unsafe { GetCurrentProcessId() },
        list: Vec::new(),
    };
    unsafe {
        let _ = EnumWindows(Some(enum_win_proc), LPARAM(&mut ctx as *mut _ as isize));
    }
    ctx.list
}

pub(crate) fn resolve_monitor_rect(monitor_index: Option<usize>) -> Option<(i32, i32, i32, i32)> {
    let monitors = enumerate_monitors();
    monitors
        .iter()
        .find(|m| Some(m.index) == monitor_index)
        .or_else(|| monitors.iter().find(|m| m.is_primary))
        .or_else(|| monitors.first())
        .map(|m| (m.x, m.y, m.width, m.height))
}

fn resolve_window_capture_rect(hwnd_raw: isize) -> Option<(i32, i32, i32, i32)> {
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS};
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowRect, IsWindowVisible};

    let hwnd = HWND(hwnd_raw as *mut _);
    unsafe {
        if !IsWindowVisible(hwnd).as_bool() {
            return None;
        }
        let mut rect = RECT::default();
        let got_dwm = DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS,
            &mut rect as *mut RECT as *mut _,
            std::mem::size_of::<RECT>() as u32,
        )
        .is_ok();
        if !got_dwm && GetWindowRect(hwnd, &mut rect).is_err() {
            return None;
        }
        let w = (rect.right - rect.left) & !1;
        let h = (rect.bottom - rect.top) & !1;
        if w < 16 || h < 16 {
            return None;
        }
        Some((rect.left, rect.top, w, h))
    }
}

fn recordings_dir() -> Result<PathBuf, String> {
    let home = std::env::var("USERPROFILE")
        .or_else(|_| std::env::var("HOME"))
        .map_err(|_| "Could not resolve user profile folder".to_string())?;
    let dir = PathBuf::from(home).join("Videos").join("Zenith Recordings");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Failed creating recordings folder: {e}"))?;
    Ok(dir)
}

fn build_encoder_args(encoder: &str) -> Vec<String> {
    match encoder {
        "h264_nvenc" => vec![
            "-c:v".into(),
            "h264_nvenc".into(),
            "-preset".into(),
            "p5".into(),
            "-rc".into(),
            "vbr".into(),
            "-cq".into(),
            "18".into(),
            "-b:v".into(),
            "0".into(),
            "-pix_fmt".into(),
            "yuv420p".into(),
        ],
        "h264_amf" => vec![
            "-c:v".into(),
            "h264_amf".into(),
            "-quality".into(),
            "balanced".into(),
            "-rc".into(),
            "cqp".into(),
            "-qp_i".into(),
            "18".into(),
            "-qp_p".into(),
            "18".into(),
            "-pix_fmt".into(),
            "yuv420p".into(),
        ],
        "h264_qsv" => vec![
            "-c:v".into(),
            "h264_qsv".into(),
            "-preset".into(),
            "veryfast".into(),
            "-global_quality".into(),
            "18".into(),
            "-pix_fmt".into(),
            "nv12".into(),
        ],
        _ => vec![
            "-c:v".into(),
            "libx264".into(),
            "-preset".into(),
            "veryfast".into(),
            "-crf".into(),
            "18".into(),
            "-pix_fmt".into(),
            "yuv420p".into(),
        ],
    }
}

pub(crate) fn build_ffmpeg_video_args(
    mode: &str,
    monitor: Option<&MonitorSource>,
    window_title: Option<&str>,
    window_rect: Option<(i32, i32, i32, i32)>,
    fps: u32,
    encoder: &str,
    output_path: &Path,
) -> Vec<String> {
    let mut args = vec![
        "-y".to_string(),
        "-hide_banner".to_string(),
        "-loglevel".to_string(),
        "error".to_string(),
    ];
    let pix_fmt = if encoder == "h264_qsv" {
        "nv12"
    } else {
        "yuv420p"
    };

    if mode == "window" {
        if let Some((x, y, w, h)) = window_rect {
            args.extend([
                "-f".into(),
                "gdigrab".into(),
                "-framerate".into(),
                fps.to_string(),
                "-draw_mouse".into(),
                "1".into(),
                "-offset_x".into(),
                x.to_string(),
                "-offset_y".into(),
                y.to_string(),
                "-video_size".into(),
                format!("{w}x{h}"),
                "-i".into(),
                "desktop".into(),
                "-vf".into(),
                format!("format={pix_fmt}"),
            ]);
        } else {
            let title = window_title.unwrap_or("Desktop");
            args.extend([
                "-f".into(),
                "gdigrab".into(),
                "-framerate".into(),
                fps.to_string(),
                "-draw_mouse".into(),
                "1".into(),
                "-i".into(),
                format!("title={title}"),
                "-vf".into(),
                format!("scale=trunc(iw/2)*2:trunc(ih/2)*2,format={pix_fmt}"),
            ]);
        }
    } else {
        let (x, y, w, h) = monitor
            .map(|m| (m.x, m.y, (m.width & !1).max(2), (m.height & !1).max(2)))
            .unwrap_or((0, 0, 1920, 1080));
        args.extend([
            "-f".into(),
            "gdigrab".into(),
            "-framerate".into(),
            fps.to_string(),
            "-draw_mouse".into(),
            "1".into(),
            "-offset_x".into(),
            x.to_string(),
            "-offset_y".into(),
            y.to_string(),
            "-video_size".into(),
            format!("{w}x{h}"),
            "-i".into(),
            "desktop".into(),
            "-vf".into(),
            format!("format={pix_fmt}"),
        ]);
    }

    args.extend(build_encoder_args(encoder));
    args.extend([
        "-movflags".into(),
        "+faststart".into(),
        output_path.to_string_lossy().into_owned(),
    ]);
    args
}

fn spawn_screen_audio_capture(
    include_system: bool,
    include_mic: bool,
    samples: Arc<Mutex<Vec<i16>>>,
    stop_flag: Arc<AtomicBool>,
) -> JoinHandle<()> {
    std::thread::spawn(move || {
        use windows::Win32::Media::Audio::{
            eCapture, eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDevice,
            IMMDeviceEnumerator, MMDeviceEnumerator, AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
        };
        use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_ALL};

        const WAVE_FORMAT_PCM: u16 = 1;
        const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;
        const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;
        const IEEE_FLOAT_SUBFORMAT: windows::core::GUID =
            windows::core::GUID::from_u128(0x00000003_0000_0010_8000_00aa00389b71);

        unsafe fn setup_endpoint(
            is_loopback: bool,
        ) -> Option<(IAudioClient, IAudioCaptureClient, u32, u16, u16, bool)> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let flow = if is_loopback { eRender } else { eCapture };
            let device: IMMDevice = enumerator.GetDefaultAudioEndpoint(flow, eConsole).ok()?;
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None).ok()?;
            let fmt_ptr: *mut WAVEFORMATEX = client.GetMixFormat().ok()?;
            let channels = (*fmt_ptr).nChannels;
            let rate = (*fmt_ptr).nSamplesPerSec;
            let bits = (*fmt_ptr).wBitsPerSample;
            let tag = (*fmt_ptr).wFormatTag;
            let is_float = if tag == WAVE_FORMAT_IEEE_FLOAT {
                true
            } else if tag == WAVE_FORMAT_EXTENSIBLE {
                let ext = fmt_ptr as *const WAVEFORMATEXTENSIBLE;
                let sub = std::ptr::addr_of!((*ext).SubFormat).read_unaligned();
                sub == IEEE_FLOAT_SUBFORMAT
            } else if tag == WAVE_FORMAT_PCM {
                false
            } else {
                bits == 32
            };
            let flags = if is_loopback {
                AUDCLNT_STREAMFLAGS_LOOPBACK
            } else {
                0
            };
            if client
                .Initialize(
                    AUDCLNT_SHAREMODE_SHARED,
                    flags,
                    10_000_000,
                    0,
                    fmt_ptr,
                    Some(std::ptr::null()),
                )
                .is_err()
            {
                CoTaskMemFree(Some(fmt_ptr as *const _));
                return None;
            }
            CoTaskMemFree(Some(fmt_ptr as *const _));
            let cap: IAudioCaptureClient = client.GetService().ok()?;
            client.Start().ok()?;
            Some((client, cap, rate, channels, bits, is_float))
        }

        unsafe {
            let _com = crate::utils::ComGuard::new_mta();
            let lb = if include_system {
                setup_endpoint(true)
            } else {
                None
            };

            let mic_queue: Arc<Mutex<VecDeque<i16>>> =
                Arc::new(Mutex::new(VecDeque::with_capacity(16_000)));
            let mic_handle = if include_mic {
                let q_bg = mic_queue.clone();
                let stop_bg = stop_flag.clone();
                Some(std::thread::spawn(move || {
                    let _mcom = crate::utils::ComGuard::new_mta();
                    if let Some((mc, mcap, mrate, mch, mbits, mfloat)) = setup_endpoint(false) {
                        while !stop_bg.load(Ordering::Acquire) {
                            let mut plen = mcap.GetNextPacketSize().unwrap_or(0);
                            while plen > 0 {
                                let mut ptr = std::ptr::null_mut();
                                let mut nf = 0u32;
                                let mut fl = 0u32;
                                if mcap
                                    .GetBuffer(&mut ptr, &mut nf, &mut fl, None, None)
                                    .is_err()
                                {
                                    break;
                                }
                                let fbuf = crate::voice::decode_wasapi_frames(
                                    ptr as *const u8,
                                    nf as usize * mch.max(1) as usize,
                                    mbits,
                                    mfloat,
                                    (fl & 2) != 0,
                                );
                                let _ = mcap.ReleaseBuffer(nf);
                                let resampled =
                                    crate::voice::resample_to_16k_mono(&fbuf, mrate, mch);
                                if !resampled.is_empty() {
                                    if let Ok(mut q) = q_bg.lock() {
                                        q.extend(resampled);
                                    }
                                }
                                plen = mcap.GetNextPacketSize().unwrap_or(0);
                            }
                            std::thread::sleep(Duration::from_millis(16));
                        }
                        let _ = mc.Stop();
                    }
                }))
            } else {
                None
            };

            while !stop_flag.load(Ordering::Acquire) {
                let mut lb_chunk = Vec::new();
                if let Some((_, ref lcap, lrate, lch, lbits, lfloat)) = lb {
                    let mut plen = lcap.GetNextPacketSize().unwrap_or(0);
                    while plen > 0 {
                        let mut ptr = std::ptr::null_mut();
                        let mut nf = 0u32;
                        let mut fl = 0u32;
                        if lcap
                            .GetBuffer(&mut ptr, &mut nf, &mut fl, None, None)
                            .is_err()
                        {
                            break;
                        }
                        let fbuf = crate::voice::decode_wasapi_frames(
                            ptr as *const u8,
                            nf as usize * lch.max(1) as usize,
                            lbits,
                            lfloat,
                            (fl & 2) != 0,
                        );
                        let _ = lcap.ReleaseBuffer(nf);
                        let resampled = crate::voice::resample_to_16k_mono(&fbuf, lrate, lch);
                        lb_chunk.extend_from_slice(&resampled);
                        plen = lcap.GetNextPacketSize().unwrap_or(0);
                    }
                }

                let mic_chunk: Vec<i16> = if let Ok(mut q) = mic_queue.lock() {
                    q.drain(..).collect()
                } else {
                    Vec::new()
                };

                let mixed = crate::voice::mix_audio_streams(&lb_chunk, &mic_chunk);
                if !mixed.is_empty() {
                    if let Ok(mut guard) = samples.lock() {
                        guard.extend_from_slice(&mixed);
                    }
                }

                std::thread::sleep(Duration::from_millis(16));
            }

            if let Some((lc, _, _, _, _, _)) = lb {
                let _ = lc.Stop();
            }
            if let Some(mh) = mic_handle {
                let _ = mh.join();
            }
        }
    })
}

#[tauri::command]
pub async fn screen_recorder_list_sources(app: AppHandle) -> ScreenRecordSources {
    tokio::task::spawn_blocking(move || {
        let monitors = enumerate_monitors();
        let windows = enumerate_windows();
        let ffmpeg = find_ffmpeg_exe(&app);
        let encoder = ffmpeg
            .as_deref()
            .map(detect_best_encoder)
            .unwrap_or_else(|| "libx264".to_string());
        ScreenRecordSources {
            monitors,
            windows,
            ffmpeg_available: ffmpeg.is_some(),
            encoder,
        }
    })
    .await
    .unwrap_or(ScreenRecordSources {
        monitors: Vec::new(),
        windows: Vec::new(),
        ffmpeg_available: false,
        encoder: "libx264".to_string(),
    })
}

#[tauri::command]
pub fn screen_recorder_status() -> ScreenRecordStatus {
    let mut status = lock_recover(status_mutex()).clone();
    if let Some(sess) = lock_recover(session_mutex()).as_ref() {
        status.recording = true;
        status.elapsed_ms = sess.started_at.elapsed().as_millis() as u64;
        status.target_label = sess.target_label.clone();
        status.encoder = sess.encoder.clone();
    }
    status
}

#[tauri::command]
pub async fn screen_recorder_preview(
    mode: String,
    monitor_index: Option<usize>,
    window_hwnd: Option<isize>,
) -> Result<String, String> {
    tokio::task::spawn_blocking(move || {
        use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};

        let rect = if mode == "window" {
            let hwnd = window_hwnd.ok_or_else(|| "No window selected".to_string())?;
            let (x, y, w, h) = resolve_window_capture_rect(hwnd)
                .ok_or_else(|| "Window is minimized or unavailable".to_string())?;
            crate::translator::capture::CaptureRect { x, y, w, h }
        } else {
            let monitors = enumerate_monitors();
            let mon = monitors
                .iter()
                .find(|m| Some(m.index) == monitor_index)
                .or_else(|| monitors.iter().find(|m| m.is_primary))
                .or_else(|| monitors.first())
                .ok_or_else(|| "No monitor found".to_string())?;
            crate::translator::capture::CaptureRect {
                x: mon.x,
                y: mon.y,
                w: mon.width,
                h: mon.height,
            }
        };

        let rgba = crate::translator::capture::capture_screen_rect(rect)?;
        let thumb = image::DynamicImage::ImageRgba8(rgba).thumbnail(360, 202);
        let rgb = thumb.into_rgb8();
        let mut buf = Vec::new();
        rgb.write_to(
            &mut std::io::Cursor::new(&mut buf),
            image::ImageFormat::Jpeg,
        )
        .map_err(|e| format!("Failed encoding preview: {e}"))?;
        Ok(format!("data:image/jpeg;base64,{}", BASE64.encode(&buf)))
    })
    .await
    .map_err(|e| format!("Preview task failed: {e}"))?
}

#[tauri::command]
pub async fn screen_recorder_start(
    app: AppHandle,
    req: ScreenRecordRequest,
) -> Result<ScreenRecordStatus, String> {
    {
        if lock_recover(session_mutex()).is_some() {
            return Ok(screen_recorder_status());
        }
    }

    let ffmpeg_exe = find_ffmpeg_exe(&app).ok_or_else(|| {
        "محرك التسجيل (FFmpeg) غير مثبّت بعد. اضغط على تحميل FFmpeg لتثبيته.".to_string()
    })?;

    let monitors = enumerate_monitors();
    let selected_monitor = monitors
        .iter()
        .find(|m| Some(m.index) == req.monitor_index)
        .or_else(|| monitors.iter().find(|m| m.is_primary))
        .or_else(|| monitors.first())
        .cloned();

    let fps = req.fps.unwrap_or(60).clamp(15, 120);
    let mode = if req.mode == "window" {
        "window"
    } else {
        "monitor"
    };
    let target_label = if mode == "window" {
        req.window_title
            .clone()
            .filter(|s| !s.trim().is_empty())
            .ok_or_else(|| "يرجى اختيار نافذة للتسجيل.".to_string())?
    } else {
        selected_monitor
            .as_ref()
            .map(|m| m.name.clone())
            .unwrap_or_else(|| "Display 1".to_string())
    };

    let encoder = tokio::task::spawn_blocking({
        let ff = ffmpeg_exe.clone();
        move || detect_best_encoder(&ff)
    })
    .await
    .unwrap_or_else(|_| "libx264".to_string());

    let dir = recordings_dir()?;
    let st = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    let stamp = format!(
        "{:04}{:02}{:02}_{:02}{:02}{:02}",
        st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond
    );
    let final_output_path = dir.join(format!("Zenith_{stamp}.mp4"));
    let include_audio = req.include_system_audio || req.include_mic;
    let video_temp_path = if include_audio {
        dir.join(format!(".zenith_tmp_{stamp}.mp4"))
    } else {
        final_output_path.clone()
    };

    let window_rect = if mode == "window" {
        req.window_hwnd.and_then(resolve_window_capture_rect)
    } else {
        None
    };

    let args = build_ffmpeg_video_args(
        mode,
        selected_monitor.as_ref(),
        req.window_title.as_deref(),
        window_rect,
        fps,
        &encoder,
        &video_temp_path,
    );
    let child = Command::new(&ffmpeg_exe)
        .args(&args)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed starting FFmpeg: {e}"))?;

    let audio_stop = Arc::new(AtomicBool::new(false));
    let audio_samples = Arc::new(Mutex::new(Vec::new()));
    let audio_handle = if include_audio {
        Some(spawn_screen_audio_capture(
            req.include_system_audio,
            req.include_mic,
            audio_samples.clone(),
            audio_stop.clone(),
        ))
    } else {
        None
    };

    let ticker_stop = Arc::new(AtomicBool::new(false));
    let started_at = Instant::now();

    {
        let mut guard = lock_recover(session_mutex());
        *guard = Some(ActiveScreenSession {
            child,
            audio_stop,
            audio_handle,
            audio_samples,
            include_audio,
            video_temp_path,
            final_output_path,
            ffmpeg_exe,
            started_at,
            target_label: target_label.clone(),
            encoder: encoder.clone(),
            ticker_stop: ticker_stop.clone(),
        });
    }

    let initial_status = ScreenRecordStatus {
        recording: true,
        finalizing: false,
        elapsed_ms: 0,
        target_label: target_label.clone(),
        encoder: encoder.clone(),
        output_path: None,
        error: None,
    };
    set_and_emit_status(&app, initial_status.clone());

    let app_tick = app.clone();
    tauri::async_runtime::spawn(async move {
        while !ticker_stop.load(Ordering::Acquire) {
            tokio::time::sleep(Duration::from_millis(500)).await;
            if ticker_stop.load(Ordering::Acquire) {
                break;
            }
            let st = ScreenRecordStatus {
                recording: true,
                finalizing: false,
                elapsed_ms: started_at.elapsed().as_millis() as u64,
                target_label: target_label.clone(),
                encoder: encoder.clone(),
                output_path: None,
                error: None,
            };
            set_and_emit_status(&app_tick, st);
        }
    });

    Ok(initial_status)
}

#[tauri::command]
pub async fn screen_recorder_stop(app: AppHandle) -> Result<ScreenRecordStatus, String> {
    let sess = {
        let mut guard = lock_recover(session_mutex());
        guard.take()
    };
    let Some(mut sess) = sess else {
        return Ok(screen_recorder_status());
    };

    sess.ticker_stop.store(true, Ordering::Release);
    sess.audio_stop.store(true, Ordering::Release);

    set_and_emit_status(
        &app,
        ScreenRecordStatus {
            recording: false,
            finalizing: true,
            elapsed_ms: sess.started_at.elapsed().as_millis() as u64,
            target_label: sess.target_label.clone(),
            encoder: sess.encoder.clone(),
            output_path: None,
            error: None,
        },
    );

    if let Some(mut stdin) = sess.child.stdin.take() {
        let _ = stdin.write_all(b"q\n");
        let _ = stdin.flush();
    }

    let mut child = sess.child;
    let audio_handle = sess.audio_handle;
    let video_temp_path = sess.video_temp_path.clone();
    let final_output_path = sess.final_output_path.clone();
    let ffmpeg_exe = sess.ffmpeg_exe.clone();
    let audio_samples = sess.audio_samples.clone();
    let include_audio = sess.include_audio;

    let res = tokio::task::spawn_blocking(move || -> Result<PathBuf, String> {
        let deadline = Instant::now() + Duration::from_secs(6);
        loop {
            match child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) if Instant::now() < deadline => {
                    std::thread::sleep(Duration::from_millis(80));
                }
                _ => {
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
            }
        }

        if let Some(ah) = audio_handle {
            let _ = ah.join();
        }

        if include_audio {
            let samples = lock_recover(&audio_samples).clone();
            if !samples.is_empty() && video_temp_path.is_file() {
                let wav_path = video_temp_path.with_extension("wav");
                let wav_bytes = crate::voice::encode_wav_16k_mono(&samples);
                std::fs::write(&wav_path, wav_bytes)
                    .map_err(|e| format!("Failed writing audio temp file: {e}"))?;

                let mux_status = Command::new(&ffmpeg_exe)
                    .args([
                        "-y",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-i",
                        &video_temp_path.to_string_lossy(),
                        "-i",
                        &wav_path.to_string_lossy(),
                        "-c:v",
                        "copy",
                        "-c:a",
                        "aac",
                        "-b:a",
                        "192k",
                        "-shortest",
                        "-movflags",
                        "+faststart",
                        &final_output_path.to_string_lossy(),
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .status();

                let _ = std::fs::remove_file(&wav_path);
                if matches!(mux_status, Ok(s) if s.success()) {
                    let _ = std::fs::remove_file(&video_temp_path);
                } else {
                    let _ = std::fs::rename(&video_temp_path, &final_output_path);
                }
            } else if video_temp_path.is_file() {
                let _ = std::fs::rename(&video_temp_path, &final_output_path);
            }
        }

        Ok(final_output_path)
    })
    .await
    .map_err(|e| format!("Finalize task failed: {e}"))??;

    let final_status = ScreenRecordStatus {
        recording: false,
        finalizing: false,
        elapsed_ms: sess.started_at.elapsed().as_millis() as u64,
        target_label: sess.target_label,
        encoder: sess.encoder,
        output_path: Some(res.to_string_lossy().into_owned()),
        error: None,
    };
    set_and_emit_status(&app, final_status.clone());
    Ok(final_status)
}

#[tauri::command]
pub fn screen_recorder_open_folder() -> Result<(), String> {
    let dir = recordings_dir()?;
    Command::new("explorer.exe")
        .arg(dir)
        .spawn()
        .map_err(|e| format!("Failed opening recordings folder: {e}"))?;
    Ok(())
}

pub fn shutdown() {
    if let Some(mut sess) = lock_recover(session_mutex()).take() {
        sess.ticker_stop.store(true, Ordering::Release);
        sess.audio_stop.store(true, Ordering::Release);
        if let Some(mut stdin) = sess.child.stdin.take() {
            let _ = stdin.write_all(b"q\n");
            let _ = stdin.flush();
        }
        std::thread::sleep(Duration::from_millis(200));
        let _ = sess.child.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_ffmpeg_video_args_covers_monitor_and_window_modes() {
        let mon = MonitorSource {
            index: 1,
            name: "DISPLAY2".to_string(),
            x: 1920,
            y: 0,
            width: 2560,
            height: 1440,
            is_primary: false,
        };
        let mon_args = build_ffmpeg_video_args(
            "monitor",
            Some(&mon),
            None,
            None,
            60,
            "h264_qsv",
            Path::new("out.mp4"),
        );
        assert!(mon_args.contains(&"gdigrab".to_string()));
        assert!(mon_args.contains(&"2560x1440".to_string()));
        assert!(mon_args.contains(&"h264_qsv".to_string()));
        assert!(mon_args.contains(&"nv12".to_string()));

        let win_args = build_ffmpeg_video_args(
            "window",
            None,
            Some("Google Meet"),
            Some((100, 50, 1280, 720)),
            30,
            "libx264",
            Path::new("win.mp4"),
        );
        assert!(win_args.contains(&"gdigrab".to_string()));
        assert!(win_args.contains(&"1280x720".to_string()));
        assert!(win_args.contains(&"libx264".to_string()));
        assert!(win_args.contains(&"yuv420p".to_string()));
    }
}
