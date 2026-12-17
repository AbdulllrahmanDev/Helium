import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
	AppWindow,
	Clock,
	Download,
	FolderOpen,
	Gauge,
	Layers,
	Mic,
	Monitor,
	RefreshCw,
	Square,
	Video,
	Volume2
} from "lucide-react";
import { useI18n } from "../i18n";
import { SettingRow } from "./SettingRow";
import { ZenithSelect } from "../components/ZenithSelect";
import type { ScreenRecordSources, ScreenRecordStatus } from "../components/ScreenRecorderPanel";
import type { MeetingAiStatus } from "../components/MeetingAiPanel";

interface NotchRecordingTabProps {
	screenRecMode: "monitor" | "window";
	handleScreenRecModeChange: (val: "monitor" | "window") => void;
	screenRecFps: "30" | "60";
	handleScreenRecFpsChange: (val: "30" | "60") => void;
	screenRecSystemAudio: boolean;
	toggleScreenRecSystemAudio: () => void;
	screenRecMic: boolean;
	toggleScreenRecMic: () => void;
	meetingAiDefaultMode: "audio_vision" | "vision_only" | "audio_only";
	handleMeetingAiDefaultModeChange: (val: "audio_vision" | "vision_only" | "audio_only") => void;
	meetingAiVisionInterval: "8" | "12" | "20" | "30";
	handleMeetingAiVisionIntervalChange: (val: "8" | "12" | "20" | "30") => void;
}

function formatEncoder(enc: string | undefined | null): string | null {
	if (!enc) return null;
	if (enc.includes("nvenc")) return "NVENC";
	if (enc.includes("amf")) return "AMF";
	if (enc.includes("qsv")) return "QSV";
	return "x264";
}

function formatClock(ms: number): string {
	const totalSec = Math.max(0, Math.floor(ms / 1000));
	const m = Math.floor(totalSec / 60);
	const s = totalSec % 60;
	return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function NotchRecordingTab({
	screenRecMode,
	handleScreenRecModeChange,
	screenRecFps,
	handleScreenRecFpsChange,
	screenRecSystemAudio,
	toggleScreenRecSystemAudio,
	screenRecMic,
	toggleScreenRecMic,
	meetingAiDefaultMode,
	handleMeetingAiDefaultModeChange,
	meetingAiVisionInterval,
	handleMeetingAiVisionIntervalChange
}: NotchRecordingTabProps) {
	const { t } = useI18n();
	const n = t.notch;
	const [sources, setSources] = useState<ScreenRecordSources | null>(null);
	const [loadingSources, setLoadingSources] = useState(true);
	const [selectedMonitor, setSelectedMonitor] = useState<number>(0);
	const [selectedWindowHwnd, setSelectedWindowHwnd] = useState<number | null>(null);
	const [selectedWindowTitle, setSelectedWindowTitle] = useState<string>("");
	const [recStatus, setRecStatus] = useState<ScreenRecordStatus>({
		recording: false,
		finalizing: false,
		elapsed_ms: 0,
		target_label: "",
		encoder: "",
		output_path: null,
		error: null
	});
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [previewError, setPreviewError] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [installingFfmpeg, setInstallingFfmpeg] = useState(false);
	const [ffmpegProgress, setFfmpegProgress] = useState<number | null>(null);
	const [meetingActive, setMeetingActive] = useState(false);
	const previewBusyRef = useRef(false);

	const loadSources = useCallback(async () => {
		setLoadingSources(true);
		try {
			const res = await invoke<ScreenRecordSources>("screen_recorder_list_sources");
			setSources(res);
			const primary = res.monitors.find((m) => m.is_primary) ?? res.monitors[0];
			if (primary) {
				setSelectedMonitor((prev) =>
					res.monitors.some((m) => m.index === prev) ? prev : primary.index
				);
			}
			if (res.windows.length > 0) {
				setSelectedWindowHwnd((prev) => {
					const found = res.windows.find((w) => w.hwnd === prev);
					const chosen = found ?? res.windows[0];
					setSelectedWindowTitle(chosen.title);
					return chosen.hwnd;
				});
			} else {
				setSelectedWindowHwnd(null);
				setSelectedWindowTitle("");
			}
		} catch (e) {
			setActionError(String(e));
		} finally {
			setLoadingSources(false);
		}
	}, []);

	useEffect(() => {
		void loadSources();
		invoke<ScreenRecordStatus>("screen_recorder_status")
			.then((st) => setRecStatus(st))
			.catch(() => {});
		invoke<MeetingAiStatus>("meeting_ai_status")
			.then((st) =>
				setMeetingActive(Boolean(st.active || st.phase === "running" || st.phase === "starting"))
			)
			.catch(() => {});

		let unlisten: (() => void) | undefined;
		let unlistenProgress: (() => void) | undefined;
		listen<ScreenRecordStatus>("screen-recorder-status", (ev) => {
			if (ev.payload) setRecStatus(ev.payload);
		})
			.then((fn) => {
				unlisten = fn;
			})
			.catch(() => {});
		listen<{ id?: string; fraction?: number | null; percent?: number | null }>(
			"converter-engine-progress",
			(ev) => {
				if (ev.payload?.id !== "ffmpeg") return;
				if (typeof ev.payload.fraction === "number") {
					setFfmpegProgress(Math.round(ev.payload.fraction * 100));
				} else if (typeof ev.payload.percent === "number") {
					setFfmpegProgress(Math.round(ev.payload.percent));
				}
			}
		)
			.then((fn) => {
				unlistenProgress = fn;
			})
			.catch(() => {});
		return () => {
			unlisten?.();
			unlistenProgress?.();
		};
	}, [loadSources]);

	useEffect(() => {
		let mounted = true;
		const fetchPreview = async () => {
			if (previewBusyRef.current) return;
			if (screenRecMode === "window" && !selectedWindowHwnd) {
				if (mounted) {
					setPreviewUrl(null);
					setPreviewError(n.recPreviewUnavailable);
				}
				return;
			}
			previewBusyRef.current = true;
			try {
				const url = await invoke<string>("screen_recorder_preview", {
					mode: screenRecMode,
					monitorIndex: screenRecMode === "monitor" ? selectedMonitor : null,
					windowHwnd: screenRecMode === "window" ? selectedWindowHwnd : null
				});
				if (mounted) {
					setPreviewUrl(url);
					setPreviewError(null);
				}
			} catch (e) {
				if (mounted) {
					setPreviewError(String(e));
				}
			} finally {
				previewBusyRef.current = false;
			}
		};

		void fetchPreview();
		const timer = window.setInterval(() => {
			void fetchPreview();
		}, 1500);

		return () => {
			mounted = false;
			window.clearInterval(timer);
		};
	}, [screenRecMode, selectedMonitor, selectedWindowHwnd, n.recPreviewUnavailable]);

	const handleOpenFolder = () => {
		void invoke("screen_recorder_open_folder").catch(() => {});
	};

	const handleStartRecording = async () => {
		setActionError(null);
		try {
			const next = await invoke<ScreenRecordStatus>("screen_recorder_start", {
				req: {
					mode: screenRecMode,
					monitor_index: screenRecMode === "monitor" ? selectedMonitor : null,
					window_title: screenRecMode === "window" ? selectedWindowTitle : null,
					window_hwnd: screenRecMode === "window" ? selectedWindowHwnd : null,
					fps: Number(screenRecFps) || 60,
					include_system_audio: screenRecSystemAudio,
					include_mic: screenRecMic
				}
			});
			setRecStatus(next);
		} catch (e) {
			setActionError(String(e));
		}
	};

	const handleStopRecording = async () => {
		setActionError(null);
		try {
			const next = await invoke<ScreenRecordStatus>("screen_recorder_stop");
			setRecStatus(next);
		} catch (e) {
			setActionError(String(e));
		}
	};

	const handleStopMeeting = () => {
		void invoke<MeetingAiStatus>("meeting_ai_stop")
			.then((st) => setMeetingActive(Boolean(st.active)))
			.catch(() => {});
	};

	const handleInstallFfmpeg = async () => {
		if (installingFfmpeg) return;
		setInstallingFfmpeg(true);
		setFfmpegProgress(null);
		setActionError(null);
		try {
			await invoke("converter_ensure_core");
			await invoke("converter_install_engine", { id: "ffmpeg" });
			await loadSources();
		} catch (e) {
			setActionError(String(e));
		} finally {
			setInstallingFfmpeg(false);
			setFfmpegProgress(null);
		}
	};

	const encoder = formatEncoder(sources?.encoder);
	const recordingActive = Boolean(recStatus.recording);
	const recordingBusy = Boolean(recStatus.recording || recStatus.finalizing);

	return (
		<>
			<div className="setting-group-label">{n.recordingGroup}</div>
			<div className="setting-group">
				<div className="rec-settings-preview-wrap">
					<div className="rec-settings-preview-stage">
						{previewUrl ? (
							<img
								src={previewUrl}
								alt={n.recPreviewTitle}
								className="rec-settings-preview-img"
							/>
						) : (
							<span className="rec-settings-preview-empty">
								{previewError ? n.recPreviewUnavailable : n.recPreviewLoading}
							</span>
						)}
					</div>
					<div className="rec-settings-preview-bar">
						<div className="rec-settings-preview-meta">
							<span>{n.recPreviewTitle}</span>
							{recordingActive && (
								<span className="rec-settings-preview-clock">
									{formatClock(recStatus.elapsed_ms)}
								</span>
							)}
						</div>
						<button
							type="button"
							className="settings-btn-detect"
							disabled={recStatus.finalizing || (!recordingActive && Boolean(sources && !sources.ffmpeg_available))}
							onClick={() => {
								if (recordingActive) {
									void handleStopRecording();
								} else {
									void handleStartRecording();
								}
							}}
						>
							{recStatus.finalizing ? (
								<span>{n.recFinalizing}</span>
							) : recordingActive ? (
								<>
									<Square size={11} />
									<span>{n.recStopBtn}</span>
								</>
							) : (
								<>
									<Video size={12} />
									<span>{n.recStartBtn}</span>
								</>
							)}
						</button>
					</div>
					{actionError && <div className="rec-settings-error">{actionError}</div>}
				</div>

				{sources && !sources.ffmpeg_available && (
					<SettingRow
						icon={Download}
						label={n.recEngineMissing}
						desc={n.recEngineMissingDesc}
					>
						<button
							type="button"
							className="settings-btn-detect"
							disabled={installingFfmpeg}
							onClick={() => void handleInstallFfmpeg()}
						>
							<Download size={12} />
							<span>
								{installingFfmpeg ? n.recInstallingEngine(ffmpegProgress) : n.recInstallEngine}
							</span>
						</button>
					</SettingRow>
				)}

				<SettingRow icon={Monitor} label={n.recDefaultMode} desc={n.recDefaultModeDesc}>
					<ZenithSelect
						className="settings-select"
						value={screenRecMode}
						disabled={recordingBusy}
						onChange={(e) => handleScreenRecModeChange(e.target.value as "monitor" | "window")}
					>
						<option value="monitor">{n.recModeMonitor}</option>
						<option value="window">{n.recModeWindow}</option>
					</ZenithSelect>
				</SettingRow>

				<SettingRow
					icon={screenRecMode === "monitor" ? Monitor : AppWindow}
					label={n.recSourceTarget}
					desc={n.recSourceTargetDesc}
				>
					<div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
						<button
							type="button"
							className="settings-btn-detect"
							disabled={recordingBusy || loadingSources}
							title={n.recRefreshSources}
							onClick={() => void loadSources()}
							style={{ padding: "5px 8px" }}
						>
							<RefreshCw size={12} className={loadingSources ? "animate-spin" : ""} />
						</button>
						{screenRecMode === "monitor" ? (
							<ZenithSelect
								className="settings-select"
								value={String(selectedMonitor)}
								disabled={recordingBusy || !sources?.monitors.length}
								onChange={(e) => setSelectedMonitor(Number(e.target.value))}
								style={{ maxWidth: 185 }}
							>
								{(sources?.monitors ?? []).map((m) => (
									<option key={m.index} value={String(m.index)}>
										{m.name.includes(`${m.width}x${m.height}`) ||
										m.name.includes(`${m.width}×${m.height}`)
											? m.name
											: `${m.name} (${m.width}x${m.height})`}
									</option>
								))}
							</ZenithSelect>
						) : (
							<ZenithSelect
								className="settings-select"
								value={selectedWindowHwnd ? String(selectedWindowHwnd) : ""}
								disabled={recordingBusy || !sources?.windows.length}
								onChange={(e) => {
									const hwnd = Number(e.target.value);
									setSelectedWindowHwnd(hwnd);
									const win = sources?.windows.find((w) => w.hwnd === hwnd);
									setSelectedWindowTitle(win?.title ?? "");
								}}
								style={{ maxWidth: 185 }}
							>
								{(sources?.windows ?? []).map((w) => (
									<option key={w.hwnd} value={String(w.hwnd)}>
										{w.title || w.process_name}
									</option>
								))}
							</ZenithSelect>
						)}
					</div>
				</SettingRow>

				<SettingRow icon={Gauge} label={n.recDefaultFps} desc={n.recDefaultFpsDesc}>
					<ZenithSelect
						className="settings-select"
						value={screenRecFps}
						disabled={recordingBusy}
						onChange={(e) => handleScreenRecFpsChange(e.target.value as "30" | "60")}
					>
						<option value="60">60 FPS</option>
						<option value="30">30 FPS</option>
					</ZenithSelect>
				</SettingRow>

				<SettingRow icon={Volume2} label={n.recSystemAudio} desc={n.recSystemAudioDesc}>
					<label className="toggle-switch">
						<input
							type="checkbox"
							checked={screenRecSystemAudio}
							disabled={recordingBusy}
							onChange={toggleScreenRecSystemAudio}
						/>
						<span className="slider"></span>
					</label>
				</SettingRow>

				<SettingRow icon={Mic} label={n.recMic} desc={n.recMicDesc}>
					<label className="toggle-switch">
						<input
							type="checkbox"
							checked={screenRecMic}
							disabled={recordingBusy}
							onChange={toggleScreenRecMic}
						/>
						<span className="slider"></span>
					</label>
				</SettingRow>

				<SettingRow
					icon={FolderOpen}
					label={n.recFolder}
					desc={n.recFolderDesc(encoder)}
					divider={false}
				>
					<button
						type="button"
						className="settings-btn-detect"
						onClick={handleOpenFolder}
					>
						<FolderOpen size={12} />
						<span>{n.recOpenFolder}</span>
					</button>
				</SettingRow>
			</div>

			<div className="setting-group-label">{n.meetingGroup}</div>
			<div className="setting-group">
				<SettingRow icon={Layers} label={n.meetingDefaultMode} desc={n.meetingDefaultModeDesc}>
					<ZenithSelect
						className="settings-select"
						value={meetingAiDefaultMode}
						onChange={(e) =>
							handleMeetingAiDefaultModeChange(
								e.target.value as "audio_vision" | "vision_only" | "audio_only"
							)
						}
					>
						<option value="audio_vision">{n.meetingModeAudioVision}</option>
						<option value="vision_only">{n.meetingModeVisionOnly}</option>
						<option value="audio_only">{n.meetingModeAudioOnly}</option>
					</ZenithSelect>
				</SettingRow>

				<SettingRow
					icon={Clock}
					label={n.meetingVisionInterval}
					desc={n.meetingVisionIntervalDesc}
				>
					<ZenithSelect
						className="settings-select"
						value={meetingAiVisionInterval}
						onChange={(e) =>
							handleMeetingAiVisionIntervalChange(e.target.value as "8" | "12" | "20" | "30")
						}
					>
						<option value="8">8s</option>
						<option value="12">12s</option>
						<option value="20">20s</option>
						<option value="30">30s</option>
					</ZenithSelect>
				</SettingRow>

				<SettingRow
					icon={Video}
					label={n.meetingStatusLabel}
					desc={meetingActive ? n.meetingStatusActive : n.meetingStatusIdle}
					divider={false}
				>
					{meetingActive && (
						<button
							type="button"
							className="settings-btn-detect"
							onClick={handleStopMeeting}
						>
							<Square size={11} />
							<span>{n.meetingStopBtn}</span>
						</button>
					)}
				</SettingRow>
			</div>
		</>
	);
}
