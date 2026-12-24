// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { expect, test } from "bun:test";
// @ts-expect-error -- node types are not installed; Bun provides the module
import { readdirSync, readFileSync } from "node:fs";
import { ar } from "../../i18n/ar";
import { en } from "../../i18n/en";
import { RADIAL_SOUNDS } from "../../radial/radialSound";
import { SYSTEM_ACTION_PRESETS } from "../../radial/types";

const folder = new URL(".", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const read = (dict: unknown, path: string) =>
	path
		.split(".")
		.reduce((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict);

// A name followed by "+" is only the start of one, so it is left out.
test("every text the settings window names exists in both languages", () => {
	const missing: string[] = [];
	for (const file of readdirSync(decodeURIComponent(folder)) as string[]) {
		if (!/\.tsx?$/.test(file) || file.endsWith(".test.ts")) continue;
		const code: string = readFileSync(decodeURIComponent(folder) + file, "utf8");
		for (const [, key] of code.matchAll(/"([a-zA-Z]+(?:\.[a-zA-Z]\w*)+)"(?!\s*\+)/g)) {
			if (!(key.split(".")[0] in en)) continue;
			for (const dict of [en, ar])
				if (!["string", "function"].includes(typeof read(dict, key)))
					missing.push(`${file}: ${key}`);
		}
	}
	expect(missing).toEqual([]);
});

test("every wheel sound and system action has a name in both languages", () => {
	for (const { mouse } of [en, ar]) {
		expect(RADIAL_SOUNDS.filter(({ id }) => !(id in mouse.radialSounds))).toEqual([]);
		expect(SYSTEM_ACTION_PRESETS.filter((p) => !(p.target in mouse.systemActions))).toEqual([]);
	}
});
