// @ts-expect-error -- bun:test is provided by Bun's test runner (@types/bun is not installed)
import { describe, expect, test } from "bun:test";
import {
	calculate,
	categoryOf,
	filesOf,
	flipLayout,
	norm,
	recentFor,
	reorder,
	scoreApp,
	seedStore,
	whenText,
	type RecentFile
} from "./model";

const app = (name: string) => ({ name, path: `path/${name}` });
const file = (name: string, by: string | null = null): RecentFile => ({
	name,
	path: name,
	modified: 0,
	icon: null,
	app: by
});

describe("search", () => {
	test("finds a program by its name, Arabic name and related words", () => {
		expect(scoreApp(norm("note"), app("Notepad"))).toBe(4);
		expect(scoreApp(norm("مفكرة"), app("Notepad"))).toBe(3);
		expect(scoreApp(norm("cmd"), app("Command Prompt"))).toBe(1);
		expect(scoreApp(norm("xyz"), app("Notepad"))).toBe(0);
	});

	test("reads a word typed on the wrong keyboard layout", () => {
		expect(flipLayout("ىخفثحشي")).toBe("notepad");
		expect(flipLayout("فثقةهىشم")).toBe("terminal");
		expect(flipLayout("hgphsfm")).toBe("الحاسبة");
	});

	test("calculates only when there is a sum", () => {
		expect(calculate("12*4")).toBe("48");
		expect(calculate("١٢+٣")).toBe("15");
		expect(calculate("7-zip")).toBeNull();
		expect(calculate("2026")).toBeNull();
	});
});

describe("categories", () => {
	const cases: [string, string][] = [
		["Google Chrome", "web"],
		["Zen", "web"],
		["Zed", "dev"],
		["Visual Studio Code", "dev"],
		["Windows PowerShell", "dev"],
		["AutoCAD 2026 - English", "eng"],
		["Autodesk Access", "eng"],
		["Adobe Illustrator 2022", "media"],
		["WhatsApp", "chat"],
		["Claude", "ai"],
		["PDFgear", "work"],
		["Voice access", "sys"],
		["Task Manager", "sys"],
		["Netmarble Launcher", "other"]
	];
	test.each(cases)("%s is in %s", (name: string, id: string) => {
		expect(categoryOf(name)).toBe(id);
	});
});

describe("first pins", () => {
	const apps = ["Notepad", "Terminal", "Visual Studio Code", "Brave"].map(app);

	test("start with the dock's apps and never repeat one", () => {
		const main = seedStore(apps, ["Brave", "notepad", "Gone"]).workspaces[0];
		expect(main.pins).toEqual(["path/Brave", "path/Notepad"]);
		expect(main.open).toEqual([]);
	});

	test("offer to open a work set together, but not a single app", () => {
		const [, eng, code] = seedStore(apps, []).workspaces;
		expect(eng.pins).toEqual([]);
		expect(code.open).toEqual(["path/Visual Studio Code", "path/Terminal"]);
	});
});

test("a dragged pin takes the place of the one it is dropped on", () => {
	expect(reorder(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
	expect(reorder(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
	expect(reorder(["a", "b"], "a", "gone")).toEqual(["a", "b"]);
});

test("recent files follow the workspace and the program", () => {
	const files = [file("plan.dwg", "AutoCAD DWG Launcher"), file("a.ts"), file("b.txt", "Notepad")];
	expect(recentFor(files, "main")).toHaveLength(3);
	expect(recentFor(files, "eng").map((f) => f.name)).toEqual(["plan.dwg"]);
	expect(filesOf(app("AutoCAD 2026 - English"), files).map((f) => f.name)).toEqual(["plan.dwg"]);
	expect(filesOf(app("Notepad"), files).map((f) => f.name)).toEqual(["b.txt"]);
});

test("dates read naturally", () => {
	const now = new Date(2026, 5, 15, 12).getTime();
	expect(whenText(now - 3_600_000, "en", now)).toStartWith("Today, ");
	expect(whenText(now - 86_400_000, "en", now)).toStartWith("Yesterday, ");
	expect(whenText(now - 3 * 86_400_000, "en", now)).toBe("3 days ago");
});
