export interface VoiceModelInfo {
	name: string;
	mb: number;
	/** 1 slow, 3 fast. */
	speed: 1 | 2 | 3;
	/** 1 basic, 3 highest. */
	accuracy: 1 | 2 | 3;
	/** Trained on Arabic speech with English words in it. */
	arabic?: true;
}

/** Mirrors `MODELS` in src-tauri/src/voice/models.rs. */
export const VOICE_MODELS = {
	base: { name: "Whisper Base", mb: 57, speed: 3, accuracy: 1 },
	small: { name: "Whisper Small", mb: 181, speed: 2, accuracy: 2 },
	turbo: { name: "Whisper Large v3 Turbo", mb: 547, speed: 1, accuracy: 3 },
	"small-egy": { name: "Egyptian Arabic Small", mb: 465, speed: 2, accuracy: 2, arabic: true },
	"medium-egy": { name: "Arabic + English Medium", mb: 1463, speed: 1, accuracy: 3, arabic: true },
	"turbo-ar": { name: "Arabic Dialects Turbo", mb: 547, speed: 1, accuracy: 3, arabic: true }
} as const satisfies Record<string, VoiceModelInfo>;

export type VoiceModelId = keyof typeof VOICE_MODELS;

/** The model a stored setting names; Base for anything unknown. */
export function voiceModelId(value: unknown): VoiceModelId {
	const id = String(value ?? "").trim();
	return Object.keys(VOICE_MODELS).includes(id) ? (id as VoiceModelId) : "base";
}

/** Longest a three second clip may take; `LIVE_BUDGET_MS` in the backend. */
export const LIVE_BUDGET_MS = 3500;

export type VoiceModelNote = "missing" | "measuring" | "unmeasured" | "slow" | "slow-alone";

/** Why dictation does not simply run on the chosen model; null when it does. */
export function voiceModelNote(
	chosen: VoiceModelId,
	status: {
		ready: boolean;
		runtime_ready: boolean;
		active_model: string;
		measured_ms: number | null;
		measuring: boolean;
	}
): VoiceModelNote | null {
	const replaced = status.active_model !== "" && status.active_model !== chosen;
	if (!status.ready) return replaced && status.runtime_ready ? "missing" : null;
	if (status.measured_ms === null) {
		if (status.measuring) return "measuring";
		return replaced ? "unmeasured" : null;
	}
	if (replaced) return "slow";
	return status.measured_ms > LIVE_BUDGET_MS ? "slow-alone" : null;
}
