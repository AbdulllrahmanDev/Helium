import { useLayoutEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertCircle, Check, CheckSquare, FileText, Inbox, X } from "lucide-react";
import { useI18n } from "../i18n";
import { showsVoiceNote, voiceText } from "../notch/utils/voiceView";
import "./VoiceNotchBar.css";

export interface VoiceStateEvent {
	status: "idle" | "starting" | "recording" | "transcribing" | "done" | "error";
	target: string;
	route: "" | "field" | "note" | "shelf" | "task" | "ai-chat";
	partial_text: string;
	final_text: string;
	note_id: string | null;
	level: number;
	elapsed_ms: number;
	error: string | null;
}

interface VoiceNotchBarProps {
	state: VoiceStateEvent;
	level: number;
	onDismissError: () => void;
	onOpenNote?: (noteId: string) => void;
}

const BAR_WEIGHTS = [0.35, 0.58, 0.85, 0.72, 1.0, 0.9, 1.0, 0.72, 0.85, 0.58, 0.35];

function Wave({ level }: { level: number }) {
	const reactive = Math.pow(Math.max(0, Math.min(1, level)), 0.75);
	return (
		<div className="voice-pill-wave" aria-hidden="true">
			{BAR_WEIGHTS.map((w, idx) => (
				<span
					key={idx}
					className="voice-pill-bar"
					style={{ height: `${Math.max(4, Math.min(22, Math.round(4 + reactive * 18 * w)))}px` }}
				/>
			))}
		</div>
	);
}

/** Ends the dictation at once, while it records or while it is being transcribed. */
function StopButton({ onFailed }: { onFailed: () => void }) {
	const { t } = useI18n();
	return (
		<button
			type="button"
			className="voice-note-close"
			aria-label={t.aiSettings.voiceStop}
			title={t.aiSettings.voiceStop}
			onClick={() => void invoke("voice_cancel_recording").catch(onFailed)}
		>
			<X size={13} />
		</button>
	);
}

/** The dictation as a note, under the waveform. */
function VoiceNote({ state, level, onDismissError, onOpenNote }: VoiceNotchBarProps) {
	const { t } = useI18n();
	const bodyRef = useRef<HTMLDivElement>(null);
	const text = voiceText(state);
	const ended = state.status === "done" || state.status === "error";
	const noteId = state.note_id;
	const canOpen = ended && noteId !== null && onOpenNote !== undefined;

	useLayoutEffect(() => {
		const body = bodyRef.current;
		if (body) body.scrollTop = body.scrollHeight;
	}, [text]);

	return (
		<div className="voice-note" onClick={(e) => e.stopPropagation()}>
			<div className="voice-note-head" role="status">
				{state.status === "recording" && <Wave level={level} />}
				{(state.status === "starting" || state.status === "transcribing") && (
					<span className="voice-pill-spinner" aria-label={t.aiSettings.voiceTranscribing} />
				)}
				{state.status === "done" && (
					<span className="voice-pill-done-icons">
						<Check size={13} strokeWidth={2.75} />
						<span className="voice-note-label">{t.aiSettings.voiceNoteSaved}</span>
					</span>
				)}
				{state.status === "error" && (
					<span className="voice-pill-err-text" dir="auto" title={state.error ?? undefined}>
						{state.error || t.aiSettings.voiceError}
					</span>
				)}
				{ended ? (
					<button
						type="button"
						className="voice-note-close"
						aria-label={t.aiSettings.voiceNoteClose}
						onClick={onDismissError}
					>
						<X size={13} />
					</button>
				) : (
					<StopButton onFailed={onDismissError} />
				)}
			</div>
			<div
				ref={bodyRef}
				className={`voice-note-body${canOpen ? " is-link" : ""}`}
				dir="auto"
				title={canOpen ? t.aiSettings.voiceNoteOpen : undefined}
				onClick={canOpen ? () => onOpenNote(noteId) : undefined}
			>
				{text ? (
					<>
						{state.final_text.trim()}
						{state.partial_text.trim() && (
							<span className="voice-note-partial"> {state.partial_text.trim()}</span>
						)}
					</>
				) : (
					<span className="voice-note-partial">{t.aiSettings.voiceListening}</span>
				)}
			</div>
		</div>
	);
}

export function VoiceNotchBar(props: VoiceNotchBarProps) {
	const { state, level, onDismissError } = props;
	if (showsVoiceNote(state)) return <VoiceNote {...props} />;

	if (state.status === "error") {
		return (
			<div
				className="voice-pill is-error"
				dir="auto"
				onClick={(e) => {
					e.stopPropagation();
					onDismissError();
				}}
			>
				<AlertCircle size={14} className="voice-pill-err-icon" />
				<span className="voice-pill-err-text">{state.error || "Voice error"}</span>
			</div>
		);
	}

	if (state.status === "done") {
		const preview = state.final_text.trim();
		const isRichDest =
			preview.length > 0 &&
			(state.target === "shelf" || state.target === "note" || state.target === "task");
		if (isRichDest) {
			const DestIcon =
				state.target === "note"
					? FileText
					: state.target === "task"
						? CheckSquare
						: Inbox;
			return (
				<div
					className="voice-pill is-done-preview"
					dir="auto"
					onClick={(e) => {
						e.stopPropagation();
						onDismissError();
					}}
				>
					<span className="voice-pill-done-icons">
						<Check size={13} strokeWidth={2.75} />
						<DestIcon size={12} strokeWidth={2.2} />
					</span>
					<span className="voice-pill-done-text">{preview}</span>
				</div>
			);
		}
		return (
			<div className="voice-pill is-done" onClick={(e) => e.stopPropagation()}>
				<div className="voice-pill-check">
					<Check size={14} strokeWidth={2.75} />
				</div>
			</div>
		);
	}

	const text = voiceText(state);
	return (
		<div
			className={`voice-pill is-running ${text ? "has-text" : ""}`}
			onClick={(e) => e.stopPropagation()}
		>
			{state.status === "recording" ? (
				<Wave level={level} />
			) : (
				<span className="voice-pill-spinner" aria-hidden="true" />
			)}
			{text && (
				// Isolated, so clipping always hides the oldest words.
				<span className="voice-pill-live" dir="auto">
					<span>{text}</span>
				</span>
			)}
			<StopButton onFailed={onDismissError} />
		</div>
	);
}
