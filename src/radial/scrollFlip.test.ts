// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { expect, test } from "bun:test";
import { scrollFlips, type ScrollMark } from "./scrollFlip";

const flips = (events: [number, boolean][]) => {
	let previous: ScrollMark | null = null;
	return events.map(([at, down]) => {
		const next = { at, down };
		const result = scrollFlips(previous, next);
		previous = next;
		return result;
	});
};

test("one long spin switches once", () => {
	expect(flips([0, 20, 40, 60, 80, 100].map((at) => [at, true]))).toEqual([
		true,
		false,
		false,
		false,
		false,
		false
	]);
});

test("separate notches each switch", () => {
	expect(flips([0, 70, 140].map((at) => [at, true]))).toEqual([true, true, true]);
});

test("turning back switches at once", () => {
	expect(
		flips([
			[0, true],
			[15, false]
		])
	).toEqual([true, true]);
});
