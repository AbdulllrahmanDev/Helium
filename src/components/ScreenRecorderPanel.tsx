import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
	AppWindow,
	FolderOpen,
	Mic,
	Monitor,
	RefreshCw,
	Square,
	Video,
	Volume2,
	X
} from "lucide-react";

export interface MonitorSource {
	index: number;
	name: string;
	x: number;
	y: number;
	width: number;
	height: number;
	is_primary: boolean;
}

export interface WindowSource {
	hwnd: number;
	title: string;
	process_name: string;
	width: number;
	height: number;
}

export interface ScreenRecordSources {
	monitors: MonitorSource[];
	windows: WindowSource[];
	ffmpeg_available: boolean;
	encoder: string;
}

export interface ScreenRecordStatus {
	recording: boolean;
	finalizing: boolean;
	elapsed_ms: number;
	target_label: string;
	encoder: string;
	output_path: string | null;
	error: string | null;
}

interface ScreenRecorderPanelProps {
	lang: string;
	status: ScreenRecordStatus;
	onStatusChange: (status: ScreenRecordStatus) => void;
	onClose: () => void;
}

function formatClock(ms: number): string {
	const totalSec = Math.max(0, Math.floor(ms / 1000));
	const m = Math.floor(totalSec / 60);
	const s = totalSec % 60;
	return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function encoderLabel(enc: string): string {
	if (enc.includes("nvenc")) return "NVENC";
	if (enc.includes("amf")) return "AMF";
	if (enc.includes("qsv")) return "QSV";
	return "x264";
}

export function ScreenRecorderPanel({
	lang,
	status,
	onStatusChange,
	onClose
}: ScreenRecorderPanelProps) {
	const isAr = lang === "ar";
	const [sources, setSources] = useState<ScreenRecordSources | null>(null);
	const [loading, setLoading] = useState(true);
	const [mode, setMode] = useState<"monitor" | "window">(() =>
		localStorage.getItem("zenith-screen-rec-mode") === "window" ? "window" : "monitor"
	);
	const [selectedMonitor, setSelectedMonitor] = useState<number>(0);
	const [selectedWindow, setSelectedWindow] = useState<string>("");
	const [selectedWindowHwnd, setSelectedWindowHwnd] = useState<number | null>(null);
	const [fps, setFps] = useState<number>(() =>
		localStorage.getItem("zenith-screen-rec-fps") === "30" ? 30 : 60
	);
	const [includeSystemAudio, setIncludeSystemAudio] = useState(
		() => localStorage.getItem("zenith-screen-rec-system-audio") !== "false"
	);
	const [includeMic, setIncludeMic] = useState(
		() => localStorage.getItem("zenith-screen-rec-mic") === "true"
	);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [previewError, setPreviewError] = useState<string | null>(null);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const previewBusyRef = useRef(false);

	const loadSources = useCallback(async () => {
		setLoading(true);
		try {
			const res = await invoke<ScreenRecordSources>("screen_recorder_list_sources");
			setSources(res);
			const primary = res.monitors.find((m) => m.is_primary) ?? res.monitors[0];
			if (primary) setSelectedMonitor(primary.index);
			if (!selectedWindow && res.windows[0]) {
				setSelectedWindow(res.windows[0].title);
				setSelectedWindowHwnd(res.windows[0].hwnd);
			}
		} catch (e) {
			setErrorMsg(String(e));
		} finally {
			setLoading(false);
		}
	}, [selectedWindow]);

	useEffect(() => {
		void loadSources();
	}, [loadSources]);

	useEffect(() => {
		let mounted = true;
		const fetchPreview = async () => {
			if (previewBusyRef.current) return;
			if (mode === "window" && !selectedWindowHwnd) return;
			previewBusyRef.current = true;
			try {
				const url = await invoke<string>("screen_recorder_preview", {
					mode,
					monitorIndex: mode === "monitor" ? selectedMonitor : null,
					windowHwnd: mode === "window" ? selectedWindowHwnd : null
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
		}, 1200);

		return () => {
			mounted = false;
			window.clearInterval(timer);
		};
	}, [mode, selectedMonitor, selectedWindowHwnd]);

	const handleStart = async () => {
		setErrorMsg(null);
		try {
			const next = await invoke<ScreenRecordStatus>("screen_recorder_start", {
				req: {
					mode,
					monitor_index: mode === "monitor" ? selectedMonitor : null,
					window_title: mode === "window" ? selectedWindow : null,
					window_hwnd: mode === "window" ? selectedWindowHwnd : null,
					fps,
					include_system_audio: includeSystemAudio,
					include_mic: includeMic
				}
			});
			onStatusChange(next);
		} catch (e) {
			setErrorMsg(String(e));
		}
	};

	const handleStop = async () => {
		setErrorMsg(null);
		try {
			const next = await invoke<ScreenRecordStatus>("screen_recorder_stop");
			onStatusChange(next);
		} catch (e) {
			setErrorMsg(String(e));
		}
	};

	const handleOpenFolder = () => {
		void invoke("screen_recorder_open_folder").catch(() => {});
	};

	const busy = status.recording || status.finalizing;

	return (
		<div className="screen-rec-panel" onClick={(e) => e.stopPropagation()}>
			<div className="screen-rec-header">
				<div className="screen-rec-title-wrap">
					<Video size={14} />
					<span className="screen-rec-title">{isAr ? "مسجل الشاشة" : "Screen Recorder"}</span>
					{sources && <span className="screen-rec-badge">{encoderLabel(sources.encoder)}</span>}
				</div>
				<div className="screen-rec-header-actions">
					<button
						type="button"
						className="screen-rec-icon-btn"
						title={isAr ? "فتح مجلد التسجيلات" : "Open recordings folder"}
						onClick={handleOpenFolder}
					>
						<FolderOpen size={12} />
					</button>
					<button
						type="button"
						className="screen-rec-icon-btn"
						title={isAr ? "تحديث المصادر" : "Refresh sources"}
						disabled={busy}
						onClick={() => void loadSources()}
					>
						<RefreshCw size={12} className={loading ? "spin" : ""} />
					</button>
					<button
						type="button"
						className="screen-rec-icon-btn"
						title={isAr ? "إغلاق" : "Close"}
						onClick={onClose}
					>
						<X size={13} />
					</button>
				</div>
			</div>

			<div className="screen-rec-body">
				<div className="screen-rec-sources-col">
					<div className="screen-rec-tabs">
						<button
							type="button"
							className={`screen-rec-tab ${mode === "monitor" ? "is-active" : ""}`}
							disabled={busy}
							onClick={() => setMode("monitor")}
						>
							<Monitor size={12} />
							<span>{isAr ? "الشاشات" : "Monitors"}</span>
						</button>
						<button
							type="button"
							className={`screen-rec-tab ${mode === "window" ? "is-active" : ""}`}
							disabled={busy}
							onClick={() => setMode("window")}
						>
							<AppWindow size={12} />
							<span>{isAr ? "النوافذ" : "Windows"}</span>
						</button>
					</div>

					<div className="screen-rec-list">
						{mode === "monitor" &&
							(sources?.monitors ?? []).map((m) => (
								<button
									key={m.index}
									type="button"
									disabled={busy}
									className={`screen-rec-item ${selectedMonitor === m.index ? "is-selected" : ""}`}
									onClick={() => setSelectedMonitor(m.index)}
								>
									<Monitor size={13} />
									<span className="screen-rec-item-name">{m.name}</span>
									{m.is_primary && (
										<span className="screen-rec-tag">{isAr ? "أساسية" : "Primary"}</span>
									)}
								</button>
							))}

						{mode === "window" &&
							(sources?.windows ?? []).map((w) => (
								<button
									key={w.hwnd}
									type="button"
									disabled={busy}
									className={`screen-rec-item ${selectedWindowHwnd === w.hwnd ? "is-selected" : ""}`}
									onClick={() => {
										setSelectedWindow(w.title);
										setSelectedWindowHwnd(w.hwnd);
									}}
								>
									<AppWindow size={13} />
									<span className="screen-rec-item-name">{w.title}</span>
									{w.process_name && <span className="screen-rec-tag">{w.process_name}</span>}
								</button>
							))}
					</div>
				</div>

				<div className="screen-rec-preview-col">
					<div className="screen-rec-preview-box">
						{previewUrl ? (
							<img src={previewUrl} alt="Live capture preview" className="screen-rec-preview-img" />
						) : (
							<div className="screen-rec-preview-empty">
								{previewError
									? isAr
										? "تعذر عرض المعاينة (قد تكون النافذة مصغّرة)"
										: "Preview unavailable"
									: isAr
										? "جاري تحميل المعاينة..."
										: "Loading preview..."}
							</div>
						)}
						<span className={`screen-rec-preview-pill ${status.recording ? "is-rec" : ""}`}>
							<span className="screen-rec-preview-dot" aria-hidden="true" />
							{status.recording
								? `REC ${formatClock(status.elapsed_ms)}`
								: isAr
									? "معاينة حية"
									: "LIVE"}
						</span>
					</div>
				</div>
			</div>

			<div className="screen-rec-controls">
				<div className="screen-rec-toggles">
					<button
						type="button"
						disabled={busy}
						className={`screen-rec-chip ${fps === 60 ? "is-on" : ""}`}
						onClick={() => setFps((f) => (f === 60 ? 30 : 60))}
					>
						<span>{fps} FPS</span>
					</button>
					<button
						type="button"
						disabled={busy}
						className={`screen-rec-chip ${includeSystemAudio ? "is-on" : ""}`}
						onClick={() => setIncludeSystemAudio((v) => !v)}
					>
						<Volume2 size={12} />
						<span>{isAr ? "صوت النظام" : "System"}</span>
					</button>
					<button
						type="button"
						disabled={busy}
						className={`screen-rec-chip ${includeMic ? "is-on" : ""}`}
						onClick={() => setIncludeMic((v) => !v)}
					>
						<Mic size={12} />
						<span>{isAr ? "المايك" : "Mic"}</span>
					</button>
				</div>

				{status.recording ? (
					<button
						type="button"
						className="screen-rec-action is-stop"
						onClick={() => void handleStop()}
					>
						<Square size={11} fill="currentColor" />
						<span>
							{isAr ? "إيقاف" : "Stop"} ({formatClock(status.elapsed_ms)})
						</span>
					</button>
				) : status.finalizing ? (
					<button type="button" className="screen-rec-action" disabled>
						<span>{isAr ? "جاري الحفظ..." : "Finalizing..."}</span>
					</button>
				) : (
					<button
						type="button"
						className="screen-rec-action is-start"
						disabled={!sources?.ffmpeg_available || (mode === "window" && !selectedWindowHwnd)}
						onClick={() => void handleStart()}
					>
						<Video size={13} />
						<span>{isAr ? "بدء التسجيل" : "Start Recording"}</span>
					</button>
				)}
			</div>

			{sources && !sources.ffmpeg_available && (
				<div className="screen-rec-notice is-error">
					{isAr
						? "FFmpeg غير موجود — ثبّت محرك FFmpeg من تبويب المحوّل أولاً."
						: "FFmpeg not found — install the FFmpeg engine in Converter tab first."}
				</div>
			)}

			{errorMsg && <div className="screen-rec-notice is-error">{errorMsg}</div>}
		</div>
	);
}
