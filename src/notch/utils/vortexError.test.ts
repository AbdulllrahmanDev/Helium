// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
import { classifyVortexError, mayNeedToolUpdate } from "./vortexError";

describe("classifyVortexError", () => {
	const cases: [string, string][] = [
		[
			"ERROR: [youtube] abc: Sign in to confirm you’re not a bot. Use --cookies-from-browser or --cookies for the authentication.",
			"blocked"
		],
		["ERROR: unable to download video data: HTTP Error 403: Forbidden", "blocked"],
		["ERROR: [generic] Unable to download webpage: HTTP Error 429: Too Many Requests", "blocked"],
		["ERROR: [youtube] abc: The page needs to be reloaded.", "blocked"],
		[
			"ERROR: [youtube] abc: Private video. Sign in if you've been granted access to this video",
			"private"
		],
		["ERROR: [youtube] abc: Sign in to confirm your age. Use --cookies", "private"],
		["ERROR: [Instagram] abc: rate-limit reached or login required. Use --cookies", "private"],
		["ERROR: Unsupported URL: https://example.org", "unsupported"],
		["Timed out while fetching media info", "network"],
		["ERROR: [youtube] abc: Requested format is not available", "generic"]
	];
	for (const [message, kind] of cases) {
		test(`${kind}: ${message.slice(0, 60)}`, () => {
			expect(classifyVortexError(message)).toBe(kind);
		});
	}

	test("offers a tool update only when it could help", () => {
		expect(mayNeedToolUpdate("blocked")).toBe(true);
		expect(mayNeedToolUpdate("private")).toBe(false);
		expect(mayNeedToolUpdate("network")).toBe(false);
	});
});
