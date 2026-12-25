// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
// @ts-expect-error -- node types are not installed
import { readFileSync } from "node:fs";
import { LIVE_BUDGET_MS, VOICE_MODELS, voiceModelId, voiceModelNote } from "./voiceModels";

const status = {
	ready: true,
	runtime_ready: true,
	active_model: "turbo-ar",
	measured_ms: 1200 as number | null,
	measuring: false
};

describe("voice models", () => {
	test("the list matches the backend's", () => {
		const rust = readFileSync(new URL("../../src-tauri/src/voice/models.rs", import.meta.url), "utf8");
		const list = rust.slice(0, rust.indexOf("#[cfg(test)]"));
		const ids = [...list.matchAll(/^\s+id: "([^"]+)"/gm)].map((m) => m[1]);
		const sizes = [...list.matchAll(/approx_mb: ([\d.]+)/g)].map((m) => Number(m[1]));
		expect(ids).toEqual(Object.keys(VOICE_MODELS));
		expect(sizes).toEqual(Object.values(VOICE_MODELS).map((m) => m.mb));
	});

	test("the speed limit matches the backend's", () => {
		const rust = readFileSync(new URL("../../src-tauri/src/voice/engine.rs", import.meta.url), "utf8");
		const limit = /LIVE_BUDGET_MS: u64 = ([\d_]+)/.exec(rust)?.[1].replace("_", "");
		expect(Number(limit)).toBe(LIVE_BUDGET_MS);
	});

	test("unknown settings mean Base", () => {
		expect(voiceModelId("medium-egy")).toBe("medium-egy");
		expect(voiceModelId("toString")).toBe("base");
		expect(voiceModelId(null)).toBe("base");
	});

	test("says why another model is in use", () => {
		expect(voiceModelNote("turbo-ar", status)).toBeNull();
		expect(voiceModelNote("turbo-ar", { ...status, measured_ms: 6113 })).toBe("slow-alone");
		const other = { ...status, active_model: "small-egy" };
		expect(voiceModelNote("turbo-ar", { ...other, measured_ms: 6113 })).toBe("slow");
		expect(voiceModelNote("turbo-ar", { ...other, measured_ms: null })).toBe("unmeasured");
		expect(voiceModelNote("turbo-ar", { ...other, measured_ms: null, measuring: true })).toBe(
			"measuring"
		);
		expect(voiceModelNote("turbo-ar", { ...other, ready: false, measured_ms: null })).toBe(
			"missing"
		);
	});
});
