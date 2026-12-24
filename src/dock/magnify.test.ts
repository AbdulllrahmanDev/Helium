// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
import { swell } from "./magnify";

const centres = [0, 43, 86, 129, 172];
const icons = centres.map(() => true);

describe("swell", () => {
	test("the icon under the pointer is the largest, and far icons keep their size", () => {
		const { scale } = swell([...centres, 400], [...icons, true], 36, 86);
		expect(scale[2]).toBeCloseTo(1.62);
		expect(scale[1]).toBeLessThan(scale[2]);
		expect(scale[1]).toBeCloseTo(scale[3]);
		expect(scale[5]).toBe(1);
	});

	test("neighbours never overlap more than they did at rest", () => {
		const { scale, shift } = swell(centres, icons, 36, 60);
		for (let i = 1; i < centres.length; i++) {
			const gap =
				centres[i] + shift[i] - (centres[i - 1] + shift[i - 1]) - 18 * (scale[i] + scale[i - 1]);
			expect(gap).toBeCloseTo(43 - 36);
		}
	});

	test("the ends move by exactly what the bar grows, so items stay inside it", () => {
		const { scale, shift, grow } = swell(centres, icons, 36, 86);
		expect(shift[0] - 18 * (scale[0] - 1)).toBeCloseTo(-grow);
		expect(shift[4] + 18 * (scale[4] - 1)).toBeCloseTo(grow);
	});

	test("separators move aside but never grow", () => {
		expect(swell([0, 43], [true, false], 36, 43).scale[1]).toBe(1);
	});
});
