import { useCallback, useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Eye, FileText, Headphones, Layers, Monitor, Sparkles, Square, X } from "lucide-react";
import type { MonitorSource, ScreenRecordSources } from "./ScreenRecorderPanel";

export type MeetingAiMode = "audio_vision" | "vision_only" | "audio_only";

export interface MeetingAiStatus {
	active: boolean;
	phase: "idle" | "starting" | "running" | "error";
	mode: MeetingAiMode;
	note_id: string | null;
	error: string | null;
}

interface MeetingAiPanelProps {
	lang: string;
	status: MeetingAiStatus;
	onStatusChange: (status: MeetingAiStatus) => void;
	onOpenLiveNote: () => void;
	onStartedBackground: () => void;
	onClose: () => void;
}

export function MeetingAiPanel({
	lang,
	status,
	onStatusChange,
	onOpenLiveNote,
	onStartedBackground,
	onClose
}: MeetingAiPanelProps) {
	const isAr = lang === "ar";
	const [selectedMode, setSelectedMode] = useState<MeetingAiMode>(() => {
		if (status.active && status.mode) return status.mode;
		const saved = localStorage.getItem("helium-meeting-ai-default-mode");
		return saved === "vision_only" || saved === "audio_only" ? saved : "audio_vision";
	});
	const [monitors, setMonitors] = useState<MonitorSource[]>([]);
	const [selectedMonitor, setSelectedMonitor] = useState<number>(0);
	const [localError, setLocalError] = useState<string | null>(null);

	useEffect(() => {
		invoke<ScreenRecordSources>("screen_recorder_list_sources")
			.then((res) => {
				setMonitors(res.monitors);
				const primary = res.monitors.find((m) => m.is_primary) ?? res.monitors[0];
				if (primary) setSelectedMonitor(primary.index);
			})
			.catch(() => {});
	}, []);

	const handleStart = useCallback(async () => {
		setLocalError(null);
		onStatusChange({
			...status,
			active: true,
			phase: "starting",
			mode: selectedMode,
			error: null
		});
		onStartedBackground();
		try {
			const rawInterval = Number(localStorage.getItem("helium-meeting-ai-vision-interval") || "12");
			const visionIntervalSecs = Number.isFinite(rawInterval) ? rawInterval : 12;
			const next = await invoke<MeetingAiStatus>("meeting_ai_start", {
				mode: selectedMode,
				monitorIndex: selectedMode === "audio_only" ? null : selectedMonitor,
				visionIntervalSecs
			});
			onStatusChange(next);
		} catch (e) {
			const msg = String(e);
			setLocalError(msg);
			onStatusChange({
				...status,
				active: false,
				phase: "error",
				mode: selectedMode,
				error: msg
			});
		}
	}, [selectedMode, selectedMonitor, status, onStatusChange, onStartedBackground]);

	const handleStop = useCallback(async () => {
		setLocalError(null);
		try {
			const next = await invoke<MeetingAiStatus>("meeting_ai_stop");
			onStatusChange(next);
		} catch (e) {
			setLocalError(String(e));
		}
	}, [onStatusChange]);

	const modes: Array<{
		id: MeetingAiMode;
		title: string;
		desc: string;
		icon: ReactNode;
	}> = [
		{
			id: "audio_vision",
			title: isAr ? "الصوت والصورة معاً" : "Audio + Screen",
			desc: isAr
				? "يسمع الصوت ويشاهد الشاشة ويلخصهما في الملاحظات"
				: "Listens to audio & reads screen into smart Notes",
			icon: <Layers size={14} />
		},
		{
			id: "vision_only",
			title: isAr ? "صورة فقط" : "Screen Only",
			desc: isAr
				? "يقرأ الشرائح والنصوص من الشاشة دون صوت"
				: "Captures slides & on-screen text silently",
			icon: <Eye size={14} />
		},
		{
			id: "audio_only",
			title: isAr ? "صوت فقط" : "Audio Only",
			desc: isAr
				? "يسمع صوت النظام والمايك ويكتب الكلام أولاً بأول"
				: "Transcribes system & mic audio live into Notes",
			icon: <Headphones size={14} />
		}
	];

	const displayError = localError || status.error;
	const isActive = status.active || status.phase === "starting" || status.phase === "running";

	return (
		<div className="meeting-ai-panel" onClick={(e) => e.stopPropagation()}>
			<div className="meeting-ai-header">
				<div className="meeting-ai-title-wrap">
					<Sparkles size={14} />
					<span className="meeting-ai-title">
						{isAr ? "تحليل الاجتماع بالذكاء الاصطناعي" : "AI Meeting Analysis"}
					</span>
				</div>
				<button
					type="button"
					className="screen-rec-icon-btn"
					title={isAr ? "إغلاق" : "Close"}
					onClick={onClose}
				>
					<X size={13} />
				</button>
			</div>

			<div className="meeting-ai-modes">
				{modes.map((m) => (
					<button
						key={m.id}
						type="button"
						disabled={isActive}
						className={`meeting-ai-card ${selectedMode === m.id ? "is-selected" : ""}`}
						onClick={() => setSelectedMode(m.id)}
					>
						<span className="meeting-ai-card-icon">{m.icon}</span>
						<div className="meeting-ai-card-text">
							<span className="meeting-ai-card-title">{m.title}</span>
							<span className="meeting-ai-card-desc">{m.desc}</span>
						</div>
					</button>
				))}
			</div>

			{selectedMode !== "audio_only" && monitors.length > 0 && (
				<div className="meeting-ai-monitors">
					{monitors.map((mon) => (
						<button
							key={mon.index}
							type="button"
							disabled={isActive}
							className={`screen-rec-chip ${selectedMonitor === mon.index ? "is-on" : ""}`}
							onClick={() => setSelectedMonitor(mon.index)}
						>
							<Monitor size={11} />
							<span>{mon.name}</span>
						</button>
					))}
				</div>
			)}

			{displayError && <div className="screen-rec-notice is-error">{displayError}</div>}

			<div className="meeting-ai-footer">
				{isActive ? (
					<>
						<button type="button" className="screen-rec-chip is-on" onClick={onOpenLiveNote}>
							<FileText size={12} />
							<span>
								{status.phase === "starting"
									? isAr
										? "جاري التجهيز..."
										: "Starting..."
									: isAr
										? "فتح الملاحظة"
										: "Open Note"}
							</span>
						</button>
						<button
							type="button"
							className="screen-rec-action is-stop"
							onClick={() => void handleStop()}
						>
							<Square size={11} fill="currentColor" />
							<span>{isAr ? "إيقاف" : "Stop"}</span>
						</button>
					</>
				) : (
					<button
						type="button"
						className="screen-rec-action is-start"
						style={{ width: "100%", justifyContent: "center" }}
						onClick={() => void handleStart()}
					>
						<Sparkles size={13} />
						<span>{isAr ? "بدء التحليل في الخلفية" : "Start in Background"}</span>
					</button>
				)}
			</div>
		</div>
	);
}
