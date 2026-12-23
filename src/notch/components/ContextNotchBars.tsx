import {
	BookmarkPlus,
	Code2,
	Download,
	FileText,
	Film,
	Image as ImageIcon,
	Languages,
	Loader2,
	Mic,
	MicOff,
	Music,
	RefreshCw,
	SlidersHorizontal,
	Sparkles,
	Square,
	Video,
	X
} from "lucide-react";

export interface MeetingContextState {
	active: boolean;
	app_name: string;
	mic_active: boolean;
	mic_muted: boolean;
	cam_active: boolean;
}

export interface ClipboardPulseEvent {
	id: string;
	kind: "foreign-text" | "image" | "code-or-long-url" | "media-url";
	preview: string;
	text?: string | null;
	image_path?: string | null;
}

interface ContextMeetingBarProps {
	meeting: MeetingContextState;
	recording: boolean;
	liveCaption?: string;
	screenRecording?: boolean;
	screenRecordElapsedMs?: number;
	onToggleMute: () => void;
	onToggleRecord: () => void;
	onOpenLiveNote?: () => void;
	onToggleScreenRecord?: () => void;
	labels: {
		mute: string;
		unmute: string;
		record: string;
		stopRecord: string;
		listening?: string;
		screenRecord?: string;
		stopScreenRecord?: string;
	};
}

function formatRecClock(ms: number): string {
	const totalSec = Math.max(0, Math.floor(ms / 1000));
	const m = Math.floor(totalSec / 60);
	const s = totalSec % 60;
	return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function ContextMeetingBar({
	meeting,
	recording,
	liveCaption,
	screenRecording = false,
	screenRecordElapsedMs = 0,
	onToggleMute,
	onToggleRecord,
	onOpenLiveNote,
	onToggleScreenRecord,
	labels
}: ContextMeetingBarProps) {
	return (
		<div
			className="context-meeting-bar"
			onClick={(e) => e.stopPropagation()}
		>
			<div className="context-meeting-badge">
				<span className="context-meeting-dot" aria-hidden="true" />
				{!recording && <span className="context-meeting-app">{meeting.app_name}</span>}
			</div>
			{recording && (
				<div
					className="context-meeting-caption-viewport"
					title={labels.listening}
					onClick={(e) => {
						e.stopPropagation();
						onOpenLiveNote?.();
					}}
				>
					<span className="context-meeting-caption-track">
						{liveCaption?.trim() ? liveCaption : (labels.listening ?? "Listening...")}
					</span>
				</div>
			)}
			<div className="context-meeting-actions">
				{onToggleScreenRecord && (
					<button
						type="button"
						className={`context-meeting-btn is-rec-screen ${screenRecording ? "is-active" : ""}`}
						title={screenRecording ? labels.stopScreenRecord : labels.screenRecord}
						onClick={(e) => {
							e.stopPropagation();
							onToggleScreenRecord();
						}}
					>
						{screenRecording ? (
							<>
								<span className="context-rec-dot" aria-hidden="true" />
								<span className="context-rec-timer">
									{formatRecClock(screenRecordElapsedMs)}
								</span>
							</>
						) : (
							<Video size={14} />
						)}
					</button>
				)}
				<button
					type="button"
					className={`context-meeting-btn is-mic ${meeting.mic_muted ? "is-muted" : ""}`}
					title={meeting.mic_muted ? labels.unmute : labels.mute}
					onClick={(e) => {
						e.stopPropagation();
						onToggleMute();
					}}
				>
					{meeting.mic_muted ? <MicOff size={14} /> : <Mic size={14} />}
				</button>
				<button
					type="button"
					className={`context-meeting-btn is-ai ${recording ? "is-recording" : ""}`}
					title={recording ? labels.stopRecord : labels.record}
					onClick={(e) => {
						e.stopPropagation();
						onToggleRecord();
					}}
				>
					{recording ? (
						<Square size={9} fill="currentColor" stroke="none" />
					) : (
						<span className="context-meeting-ai-label">AI</span>
					)}
				</button>
			</div>
		</div>
	);
}

interface ContextClipboardPulseBarProps {
	pulse: ClipboardPulseEvent;
	ocrBusy: boolean;
	onTranslate: () => void;
	onOcr: () => void;
	onConvert: () => void;
	onSummarize: () => void;
	onSaveShelf: () => void;
	onDownloadVideo?: () => void;
	onDownloadAudio?: () => void;
	onDownloadOptions?: () => void;
	onDismiss: () => void;
	labels: {
		translate: string;
		ocr: string;
		convert: string;
		summarizeAi: string;
		saveShelf: string;
		downloadVideo?: string;
		downloadAudio?: string;
		downloadOptions?: string;
	};
}

export function ContextClipboardPulseBar({
	pulse,
	ocrBusy,
	onTranslate,
	onOcr,
	onConvert,
	onSummarize,
	onSaveShelf,
	onDownloadVideo,
	onDownloadAudio,
	onDownloadOptions,
	onDismiss,
	labels
}: ContextClipboardPulseBarProps) {
	return (
		<div
			className="context-pulse-bar"
			onClick={(e) => e.stopPropagation()}
		>
			<span className="context-pulse-kind" aria-hidden="true">
				{pulse.kind === "foreign-text" ? (
					<Languages size={13} />
				) : pulse.kind === "image" ? (
					<ImageIcon size={13} />
				) : pulse.kind === "media-url" ? (
					<Download size={13} />
				) : (
					<Code2 size={13} />
				)}
			</span>
			<div className="context-pulse-actions">
				{pulse.kind === "foreign-text" && (
					<button
						type="button"
						className="context-pulse-btn is-primary"
						onClick={(e) => {
							e.stopPropagation();
							onTranslate();
						}}
					>
						<Languages size={12} />
						<span>{labels.translate}</span>
					</button>
				)}
				{pulse.kind === "image" && (
					<>
						<button
							type="button"
							className="context-pulse-btn is-primary"
							disabled={ocrBusy}
							onClick={(e) => {
								e.stopPropagation();
								onOcr();
							}}
						>
							{ocrBusy ? <Loader2 size={12} className="spin" /> : <FileText size={12} />}
							<span>{labels.ocr}</span>
						</button>
						<button
							type="button"
							className="context-pulse-btn"
							onClick={(e) => {
								e.stopPropagation();
								onConvert();
							}}
						>
							<RefreshCw size={12} />
							<span>{labels.convert}</span>
						</button>
					</>
				)}
				{pulse.kind === "media-url" && (
					<>
						<button
							type="button"
							className="context-pulse-btn is-primary"
							onClick={(e) => {
								e.stopPropagation();
								onDownloadVideo?.();
							}}
						>
							<Film size={12} />
							<span>{labels.downloadVideo ?? "Video"}</span>
						</button>
						<button
							type="button"
							className="context-pulse-btn"
							onClick={(e) => {
								e.stopPropagation();
								onDownloadAudio?.();
							}}
						>
							<Music size={12} />
							<span>{labels.downloadAudio ?? "Audio"}</span>
						</button>
						<button
							type="button"
							className="context-pulse-btn"
							onClick={(e) => {
								e.stopPropagation();
								onDownloadOptions?.();
							}}
						>
							<SlidersHorizontal size={12} />
							<span>{labels.downloadOptions ?? "Options"}</span>
						</button>
					</>
				)}
				{pulse.kind === "code-or-long-url" && (
					<>
						<button
							type="button"
							className="context-pulse-btn is-primary"
							onClick={(e) => {
								e.stopPropagation();
								onSummarize();
							}}
						>
							<Sparkles size={12} />
							<span>{labels.summarizeAi}</span>
						</button>
						<button
							type="button"
							className="context-pulse-btn"
							onClick={(e) => {
								e.stopPropagation();
								onSaveShelf();
							}}
						>
							<BookmarkPlus size={12} />
							<span>{labels.saveShelf}</span>
						</button>
					</>
				)}
			</div>
			<button
				type="button"
				className="context-pulse-dismiss"
				aria-label="Dismiss"
				onClick={(e) => {
					e.stopPropagation();
					onDismiss();
				}}
			>
				<X size={11} />
			</button>
		</div>
	);
}
