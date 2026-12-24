// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
import { contrastRatio, inkOn, visibleAccent } from "./colorContrast";

describe("color contrast", () => {
	test("black on white is 21:1", () => {
		expect(contrastRatio("#000", "#ffffff")).toBeCloseTo(21, 1);
	});

	test("picks readable ink for the theme accents", () => {
		expect(inkOn("#56B4FC")).toBe("#0D1220");
		expect(inkOn("#1D4ED8")).toBe("#FFFFFF");
	});

	test("keeps an accent that is already visible", () => {
		expect(visibleAccent("#56B4FC", "#191919")).toBe("#56b4fc");
	});

	test("rescues an accent that disappears into the background", () => {
		for (const [accent, bg] of [["#000000", "#191919"], ["#ffffff", "#f5f5f5"], ["#123456", "#123456"]]) {
			expect(contrastRatio(visibleAccent(accent, bg), bg)).toBeGreaterThanOrEqual(3);
		}
	});
});
