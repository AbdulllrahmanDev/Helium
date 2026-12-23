export type NotchPanel =
	| "calendar"
	| "command-center"
	| "prayer"
	| "tasks"
	| "ai-chat"
	| "automations"
	| "clipboard"
	| "vortex";

export const NOTCH_PANELS: readonly NotchPanel[] = [
	"command-center",
	"calendar",
	"prayer",
	"tasks",
	"ai-chat",
	"automations",
	"clipboard",
	"vortex"
];

export const asNotchPanel = (value: unknown): NotchPanel | null =>
	NOTCH_PANELS.includes(value as NotchPanel) ? (value as NotchPanel) : null;

// Pomodoro timer limit.
export const MAX_TIMER_SECONDS = 180 * 60;
/** Gap (CSS px) between the top screen edge and a floating notch. */
export const NOTCH_FLOAT_GAP = 8;

// The shelf is a short-lived stash: one row, newest first, oldest evicted.
export const SHELF_MAX_ITEMS = 10;

// Inline timer editing: digits fill from the right and the colon is inserted
// automatically ("130" -> 1:30, "2500" -> 25:00, "45" -> 0:45).
export const timerDigitsToSeconds = (digits: string): number | null => {
	if (!digits) return null;
	const secs = parseInt(digits.slice(-2) || "0", 10);
	const mins = parseInt(digits.slice(0, -2) || "0", 10);
	const total = mins * 60 + secs;
	return total > 0 && total <= MAX_TIMER_SECONDS ? total : null;
};

export const timerSecondsToDigits = (seconds: number): string => {
	const mins = Math.floor(seconds / 60);
	const secs = seconds % 60;
	return `${mins}${secs.toString().padStart(2, "0")}`.replace(/^0+(?=\d)/, "");
};

export const formatTimerDigits = (digits: string): string => {
	if (!digits) return "0:00";
	const secs = digits.slice(-2).padStart(2, "0");
	const mins = parseInt(digits.slice(0, -2) || "0", 10);
	return `${mins}:${secs}`;
};

// Completion chime for the Pomodoro timer. Synthesized with the Web Audio API
// so no audio asset is needed; created on the Start click so the webview's
// autoplay policy lets it play when the timer ends.
let timerChimeCtx: AudioContext | null = null;

export const getTimerChimeCtx = (): AudioContext | null => {
	try {
		if (!timerChimeCtx) timerChimeCtx = new AudioContext();
		if (timerChimeCtx.state === "suspended") timerChimeCtx.resume().catch(() => {});
		return timerChimeCtx;
	} catch {
		return null;
	}
};

export const playTimerChime = () => {
	const ctx = getTimerChimeCtx();
	if (!ctx) return;
	const start = ctx.currentTime + 0.02;
	const master = ctx.createGain();
	master.gain.value = 0.45;
	master.connect(ctx.destination);

	// Soft rising bell arpeggio (A5–C#6–E6) with a quiet octave harmonic.
	const notes = [
		{ freq: 880.0, at: 0 },
		{ freq: 1108.73, at: 0.18 },
		{ freq: 1318.51, at: 0.36 }
	];
	notes.forEach(({ freq, at }) => {
		const osc = ctx.createOscillator();
		const harmonic = ctx.createOscillator();
		const gain = ctx.createGain();
		const harmonicGain = ctx.createGain();
		osc.type = "sine";
		osc.frequency.value = freq;
		harmonic.type = "sine";
		harmonic.frequency.value = freq * 2.01;
		harmonicGain.gain.value = 0.12;
		gain.gain.setValueAtTime(0.0001, start + at);
		gain.gain.exponentialRampToValueAtTime(0.32, start + at + 0.02);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 1.4);
		osc.connect(gain);
		harmonic.connect(harmonicGain);
		harmonicGain.connect(gain);
		gain.connect(master);
		osc.start(start + at);
		harmonic.start(start + at);
		osc.stop(start + at + 1.5);
		harmonic.stop(start + at + 1.5);
	});
};

export interface MediaInfo {
	title: string;
	artist: string;
	is_playing: boolean;
	has_media: boolean;
	artwork?: string[];
	position_ms?: number;
	duration_ms?: number;
	seek_enabled?: boolean;
	position_updated_at?: number;
}

export interface WifiStatus {
	enabled: boolean;
	connected: boolean;
	ssid: string | null;
}

// A shelf file's preview from the backend: a picture when one can be made,
// else the opening text of a document or text file, and whether it's a folder
// (for the placeholder icon).
export interface ShelfPreview {
	thumb: string | null;
	text: string | null;
	folder: boolean;
}

export interface ShelfItem {
	id: string;
	type: "file" | "text";
	name: string;
	path?: string;
	text?: string;
	timestamp: number;
	source?: "local" | "lan-drop";
}

export type NotchPanelMode =
	| "music"
	| "calendar"
	| "command-center"
	| "prayer"
	| "tasks"
	| "ai-chat"
	| "automations"
	| "clipboard"
	| "translator"
	| "converter"
	| "voice"
	| "status"
	| "shelf"
	| "wifi"
	| "bluetooth"
	| "notifications"
	| "palette"
	| "screen-recorder"
	| "meeting-ai"
	| "vortex";

export interface NotchTranslationState {
	id: number;
	status: "loading" | "result";
	title: string;
	text: string;
	error: boolean;
	fontSize: number;
	timeoutSec: number;
}

export interface NotchConverterToastState {
	id: number;
	status: "completed" | "failed";
	targetFormat: string;
	targetLabel: string;
	inputs: string[];
	outputs: string[];
	error?: string;
}

export interface LanDropSession {
	url: string;
	ip: string;
	port: number;
	token: string;
	file_count: number;
	expires_in_secs: number;
	connected: boolean;
}

export interface OnlineShareResult {
	url: string;
	provider: string;
	is_live_tunnel: boolean;
	local_url: string | null;
	expires_label: string;
}

export function converterBaseName(rawPath: string): string {
	const trimmed = rawPath.trim().replace(/[\\/]+$/, "");
	if (!trimmed) return rawPath.trim();
	const parts = trimmed.split(/[\\/]/);
	return parts[parts.length - 1] || trimmed;
}
