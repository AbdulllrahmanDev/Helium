// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
import type { VoiceStateEvent } from "../../components/VoiceNotchBar";
import { keepsVoiceOpen, showsVoiceNote, voiceNotchSize, voiceText } from "./voiceView";

const state = (over: Partial<VoiceStateEvent>): VoiceStateEvent => ({
	status: "recording",
	target: "note",
	route: "note",
	partial_text: "",
	final_text: "",
	note_id: null,
	level: 0,
	elapsed_ms: 0,
	error: null,
	...over
});

describe("voice note area", () => {
	test("opens empty when there is no text field", () => {
		expect(showsVoiceNote(state({}))).toBe(true);
		expect(voiceNotchSize(state({})).height).toBeGreaterThan(60);
	});

	test("stays closed when the text goes into a field", () => {
		const field = state({ route: "field", target: "paste", final_text: "hello" });
		expect(showsVoiceNote(field)).toBe(false);
		expect(voiceNotchSize(field).height).toBe(38);
		expect(keepsVoiceOpen({ ...field, status: "done" })).toBe(false);
	});

	test("shows certain and uncertain words together", () => {
		expect(voiceText(state({ final_text: "افتح الـ", partial_text: "settings" }))).toBe("افتح الـ settings");
		expect(voiceText(state({ partial_text: "settings" }))).toBe("settings");
	});

	test("a finished note stays, an empty one does not", () => {
		expect(keepsVoiceOpen(state({ status: "done", final_text: "ملاحظة" }))).toBe(true);
		expect(keepsVoiceOpen(state({ status: "done" }))).toBe(false);
	});

	test("an error keeps text that was already recognised", () => {
		expect(keepsVoiceOpen(state({ status: "error", error: "x", final_text: "نص" }))).toBe(true);
		expect(keepsVoiceOpen(state({ status: "error", error: "x" }))).toBe(false);
	});

	test("grows with the text up to a limit", () => {
		const long = voiceNotchSize(state({ final_text: "x".repeat(200) })).height;
		expect(long).toBeGreaterThan(voiceNotchSize(state({})).height);
		expect(voiceNotchSize(state({ final_text: "x".repeat(9000) })).height).toBeLessThan(220);
	});
});
