// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
import { contrastRatio } from "../utils/colorContrast";
import { notchLook } from "./notchLook";

const dark = { tint: [25, 25, 25] as [number, number, number], light: false, colored: false };
const hex = (c: number[]) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

describe("notchLook", () => {
	test("text stays readable on any picked colour", () => {
		for (const picked of ["#ff0000", "#1E4F8F", "#ffff00", "#808080", "#00ff88", "#ffffff"]) {
			const { color, light } = notchLook(dark, picked, 0.2);
			expect(contrastRatio(hex(color), light ? "#1c1c1e" : "#ffffff")).toBeGreaterThan(10);
		}
	});

	test("follows the theme when no colour is picked", () => {
		expect(notchLook(dark, null, 0.2)).toMatchObject({ color: [25, 25, 25], light: false });
	});

	test("an open panel never gets as see-through as the resting notch", () => {
		const look = notchLook(dark, null, 1);
		expect(look.pill).toBe(0);
		expect(look.panel).toBe(0.82);
		expect(look.clear).toBe(true);
	});
});
