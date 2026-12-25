import type { VoiceStateEvent } from "../../components/VoiceNotchBar";

const MIN_LINES = 2;
const MAX_LINES = 7;
const CHARS_PER_LINE = 46;
const LINE_HEIGHT = 21;

/** Everything heard so far, the still uncertain words last. */
export function voiceText(state: VoiceStateEvent): string {
	return [state.final_text.trim(), state.partial_text.trim()].filter(Boolean).join(" ");
}

/** The note area: open from the start of a dictation that has no text field to go to. */
export function showsVoiceNote(state: VoiceStateEvent): boolean {
	if (state.status === "error") return voiceText(state).length > 0;
	return state.route === "note";
}

/** The dictation stays on screen until it is dismissed. */
export function keepsVoiceOpen(state: VoiceStateEvent): boolean {
	return showsVoiceNote(state) && voiceText(state).length > 0;
}

export function voiceNotchSize(state: VoiceStateEvent): { width: number; height: number } {
	const text = voiceText(state);
	if (showsVoiceNote(state)) {
		const lines = Math.min(MAX_LINES, Math.max(MIN_LINES, Math.ceil(text.length / CHARS_PER_LINE)));
		return { width: 380, height: 38 + lines * LINE_HEIGHT + 22 };
	}
	if (state.status === "error") return { width: 320, height: 38 };
	if (state.status === "done") return { width: state.route !== "field" && text ? 280 : 88, height: 38 };
	return { width: text ? 320 : 156, height: 38 };
}
