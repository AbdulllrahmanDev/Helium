// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
import { parseSetting, serializeSetting } from "./schema";
import { createSettingsStore, readSetting, type StorageLike } from "./settingsStore";

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
	const data = new Map<string, string>(Object.entries(initial));
	return {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		}
	};
}

describe("SETTINGS_SCHEMA", () => {
	test("boolean settings respect default true vs default false", () => {
		expect(parseSetting("helium-volume-overlay-enabled", null)).toBe(true);
		expect(parseSetting("helium-volume-overlay-enabled", "false")).toBe(false);
		expect(parseSetting("helium-corners-enabled", null)).toBe(false);
		expect(parseSetting("helium-corners-enabled", "true")).toBe(true);
	});

	test("number settings clamp, parse ints, and fall back on invalid input", () => {
		expect(parseSetting("helium-scale", null)).toBe(1.0);
		expect(parseSetting("helium-scale", "0.1")).toBe(0.5);
		expect(parseSetting("helium-scale", "5.0")).toBe(2.0);
		expect(parseSetting("helium-scale", "not-a-number")).toBe(1.0);
		expect(parseSetting("helium-low-battery-threshold", "15.8")).toBe(15);
	});

	test("enum settings resolve aliases and reject unknown values", () => {
		expect(parseSetting("helium-dock-mode", null)).toBe("smart");
		expect(parseSetting("helium-dock-mode", "auto-hide")).toBe("smart");
		expect(parseSetting("helium-dock-mode", "fixed")).toBe("fixed");
		expect(parseSetting("helium-dock-mode", "bogus")).toBe("smart");
	});

	test("serializeSetting and readSetting round-trip through settingsStore", () => {
		const store = createSettingsStore(
			createMemoryStorage({
				"helium-dock-mode": "peek",
				"helium-scale": "1.25"
			})
		);
		expect(readSetting("helium-dock-mode", store)).toBe("peek");
		expect(readSetting("helium-scale", store)).toBe(1.25);
		expect(serializeSetting("helium-dock-mode", "fixed")).toBe("fixed");
		expect(serializeSetting("helium-volume-overlay-enabled", false)).toBe("false");
	});
});
