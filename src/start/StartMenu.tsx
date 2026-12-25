import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type DragEvent,
	type MouseEvent as ReactMouseEvent,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { open as pickFiles } from "@tauri-apps/plugin-dialog";
import { useI18n } from "../i18n";
import { useTauriEvent } from "../hooks/useTauriEvent";
import {
	hydrateSettingsFromBackend,
	subscribeTauriSettingsSync,
	useSettingBool,
	useSettingString
} from "../settings/settingsStore";
import { initTheme } from "../theme";
import { AppIcon, Picture } from "./AppIcon";
import { Icon, type IconName } from "./Icon";
import {
	calculate,
	CATEGORIES,
	categoryOf,
	displayName,
	filesOf,
	flipLayout,
	norm,
	recentFor,
	reorder,
	score,
	scoreApp,
	whenText,
	WORKSPACE_NAMES,
	type AppGroup,
	type RecentFile,
	type StartApp,
	type StartStore,
	type Text
} from "./model";
import { useStartData, type StartFolder } from "./useStartData";
import "./StartMenu.css";

type Mode = "home" | "all" | "group" | "edit";

/** A user's group or a category, ready to show. */
interface GroupView {
	key: string;
	name: string;
	apps: StartApp[];
	own?: AppGroup;
}

interface Draft {
	key: string | null;
	name: string;
	apps: string[];
}

interface Tool {
	id: string;
	icon: IconName;
	name: Text;
	letter: string;
	words: string;
	shortcut?: string;
	on: boolean;
	run: () => void;
}

type Popup = { x: number; y: number } & (
	| { kind: "app"; app: StartApp }
	| { kind: "group"; key: string }
	| { kind: "pick"; app: StartApp }
	| { kind: "power" }
);

type Result = { name: string; sub: string } & (
	| { kind: "app"; app: StartApp }
	| { kind: "file"; file: RecentFile }
	| { kind: "tool"; tool: Tool }
	| { kind: "group"; key: string }
	| { kind: "folder"; folder: StartFolder }
	| { kind: "setting"; icon: IconName; target: string }
	| { kind: "calc" | "ai" | "web"; icon: IconName; query: string }
);

const FOLDER_NAMES: Record<StartFolder["id"], Text> = {
	downloads: ["Downloads", "التنزيلات"],
	documents: ["Documents", "المستندات"],
	pictures: ["Pictures", "الصور"],
	pc: ["This PC", "هذا الكمبيوتر"]
};

const WINDOWS_SETTINGS: readonly {
	icon: IconName;
	name: Text;
	words: string;
	page: string;
}[] = [
	{ icon: "monitor", name: ["Display", "الشاشة"], words: "screen resolution دقة", page: "display" },
	{
		icon: "wifi",
		name: ["Wi-Fi", "الواي فاي"],
		words: "network شبكة انترنت",
		page: "network-wifi"
	},
	{ icon: "bluetooth", name: ["Bluetooth", "البلوتوث"], words: "", page: "bluetooth" },
	{ icon: "volume-2", name: ["Sound", "الصوت"], words: "audio volume", page: "sound" },
	{
		icon: "battery-medium",
		name: ["Power and battery", "الطاقة والبطارية"],
		words: "sleep سكون",
		page: "powersleep"
	},
	{
		icon: "keyboard",
		name: ["Language and keyboard", "اللغة ولوحة المفاتيح"],
		words: "input",
		page: "regionlanguage"
	},
	{
		icon: "palette",
		name: ["Personalization", "التخصيص"],
		words: "theme wallpaper خلفية",
		page: "personalization"
	},
	{
		icon: "rotate-cw",
		name: ["Windows Update", "تحديثات ويندوز"],
		words: "",
		page: "windowsupdate"
	}
];

/** Shutting down and restarting ask for a second click. */
const POWER: readonly { id: string; icon: IconName; name: Text; sure?: Text }[] = [
	{ id: "lock", icon: "lock", name: ["Lock", "قفل"] },
	{ id: "sleep", icon: "moon", name: ["Sleep", "سكون"] },
	{
		id: "shut-down",
		icon: "power",
		name: ["Shut down", "إيقاف التشغيل"],
		sure: ["Click again to shut down", "اضغط مرة أخرى للإيقاف"]
	},
	{
		id: "restart",
		icon: "rotate-cw",
		name: ["Restart", "إعادة التشغيل"],
		sure: ["Click again to restart", "اضغط مرة أخرى للإعادة"]
	}
];

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ#"];
const isGroupKey = (key: string) => /^[gc]:/.test(key);
const closeMenu = () => void invoke("start_menu_close").catch(() => {});
const inNotch = (mode: string, text?: string) => {
	closeMenu();
	emit("notch-open-panel", { target: "main", mode, text }).catch(() => {});
};

export function StartMenu() {
	const { lang, dir } = useI18n();
	const rtl = dir === "rtl";
	const t = (en: string, ar: string) => (lang === "ar" ? ar : en);
	const tx = (text: Text) => t(text[0], text[1]);

	const [shown, setShown] = useState(false);
	const { apps, recent, info, store, storeRef, save } = useStartData(shown);

	const [ws, setWs] = useState(0);
	const [turn, setTurn] = useState(0);
	const [mode, setMode] = useState<Mode>("home");
	const [base, setBase] = useState<"home" | "all">("home");
	const [view, setView] = useState<"groups" | "letters">("groups");
	const [groupKey, setGroupKey] = useState("");
	const [renaming, setRenaming] = useState(false);
	const [draft, setDraft] = useState<Draft | null>(null);
	const [filter, setFilter] = useState("");
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState(0);
	const [popup, setPopup] = useState<Popup | null>(null);
	const [altHeld, setAltHeld] = useState(false);
	const [preview, setPreview] = useState(false);
	const [message, setMessage] = useState<{ text: string; undo?: () => void } | null>(null);
	const [drag, setDrag] = useState<{ from: string; over?: string; merge?: boolean } | null>(null);

	const rootRef = useRef<HTMLDivElement>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const mainRef = useRef<HTMLDivElement>(null);
	const powerRef = useRef<HTMLButtonElement>(null);
	const focusSearch = () => searchRef.current?.focus();

	const edge = useSettingString("helium-dock-position", "bottom");
	const notchOn = useSettingBool("helium-notch-enabled", true);
	const translatorOn = useSettingBool("helium-translator-enabled", true);
	const voiceOn = useSettingBool("helium-voice-enabled", true);
	const clipboardOn = useSettingBool("helium-clipboard-enabled", true);
	const tasksOn = useSettingBool("helium-tasks-enabled", true);
	const notesOn = useSettingBool("helium-tasks-show-notes", true);
	const converterOn = useSettingBool("helium-converter-enabled", true);
	const aiOn = useSettingBool("helium-ai-chat-enabled", true) && notchOn;
	const translateKeys = useSettingString("helium-translator-hotkey-screen", "Ctrl+Alt+S");
	const voiceKeys = useSettingString("helium-voice-hotkey", "Win+Alt");

	useEffect(() => {
		initTheme();
		const stop = subscribeTauriSettingsSync();
		void hydrateSettingsFromBackend();
		invoke<boolean>("start_menu_is_open")
			.then((isOpen) => isOpen && setShown(true))
			.catch(() => {});
		return stop;
	}, []);

	useTauriEvent<boolean>("start-menu-state", (isOpen) => {
		setShown(isOpen);
		setPopup(null);
		setAltHeld(false);
		setPreview(false);
		setDrag(null);
		if (!isOpen) return;
		setMessage(null);
		setQuery("");
		setDraft(null);
		setMode("home");
		setBase("home");
		setTurn(0);
	});
	useEffect(() => {
		if (shown) focusSearch();
	}, [shown]);

	useEffect(() => {
		if (!message) return;
		const timer = window.setTimeout(() => setMessage(null), message.undo ? 7000 : 2600);
		return () => window.clearTimeout(timer);
	}, [message]);

	/* ---------- Data ---------- */
	const say = (text: string, undo?: () => void) => setMessage({ text, undo });
	const nameOf = (app: StartApp) => displayName(app, lang);
	const byPath = useMemo(() => new Map(apps.map((a) => [a.path, a])), [apps]);
	const present = (paths: string[]) =>
		paths.map((p) => byPath.get(p)).filter((a): a is StartApp => !!a);
	const sorted = useMemo(
		() => [...apps].sort((a, b) => a.name.localeCompare(b.name, "en")),
		[apps]
	);
	const categories = useMemo<GroupView[]>(() => {
		const sets = new Map<string, StartApp[]>();
		for (const app of sorted) {
			const id = categoryOf(app.name);
			sets.set(id, [...(sets.get(id) ?? []), app]);
		}
		return CATEGORIES.filter((c) => sets.has(c.id)).map((c) => ({
			key: `c:${c.id}`,
			name: c.name[lang === "ar" ? 1 : 0],
			apps: sets.get(c.id) ?? []
		}));
	}, [sorted, lang]);
	const ownGroups: GroupView[] = store.groups.map((own) => ({
		key: `g:${own.id}`,
		name: own.name,
		apps: present(own.apps),
		own
	}));
	const group = (key: string) => [...ownGroups, ...categories].find((g) => g.key === key);

	const workspace = store.workspaces[ws] ?? { id: "main", pins: [], open: [] };
	const wsName = tx(WORKSPACE_NAMES[workspace.id] ?? [workspace.id, workspace.id]);
	// A pin whose program is gone stays saved, in case it comes back.
	const pins = workspace.pins.filter((key) => (isGroupKey(key) ? !!group(key) : byPath.has(key)));
	const openSet = present(workspace.open.filter((p) => workspace.pins.includes(p)));

	/** Applies a change to a copy of the store and saves it. */
	const change = (edit: (next: StartStore) => void) => {
		const next = structuredClone(storeRef.current);
		edit(next);
		save(next).catch(() =>
			say(
				t(
					"This change could not be saved. It lasts until Helium restarts.",
					"تعذر حفظ التغيير. سيبقى حتى إعادة تشغيل Helium فقط."
				)
			)
		);
	};
	const restore = (before: StartStore) => () => change((s) => Object.assign(s, before));
	const failed = () => say(t("Windows could not open this.", "تعذر على ويندوز فتح هذا."));

	/* ---------- Actions ---------- */
	const launch = (list: StartApp[]) => {
		// Start them while the menu still has the foreground, so they may take it.
		list.forEach((app) => invoke("start_menu_launch", { path: app.path }).catch(() => {}));
		closeMenu();
	};
	const openTarget = (target: string) =>
		invoke("start_menu_open_target", { target }).then(closeMenu, failed);
	const reveal = (path: string) =>
		invoke<boolean>("start_menu_reveal", { path }).then(
			(found) =>
				found
					? closeMenu()
					: say(t("Store apps have no file to show.", "برامج المتجر ليس لها ملف لعرضه.")),
			failed
		);
	const convertFile = async (paths?: string[]) => {
		if (paths) {
			closeMenu();
			return invoke("start_menu_convert", { paths }).catch(() => {});
		}
		closeMenu();
		const picked = await pickFiles({ multiple: true }).catch(() => null);
		if (picked?.length) await invoke("start_menu_convert", { paths: picked }).catch(() => {});
	};

	const allTools: Tool[] = [
		{
			id: "translate",
			icon: "t-screen",
			name: ["Translate screen", "ترجمة الشاشة"],
			letter: "T",
			words: "translate ocr",
			shortcut: translateKeys,
			on: translatorOn,
			run: () => void invoke("start_menu_translate_screen").catch(() => {})
		},
		{
			id: "dictate",
			icon: "t-mic",
			name: ["Dictate", "إملاء صوتي"],
			letter: "D",
			words: "voice صوت",
			shortcut: voiceKeys,
			on: voiceOn,
			run: () => void invoke("start_menu_dictate").catch(() => {})
		},
		{
			id: "record",
			icon: "t-rec",
			name: ["Record the screen", "تسجيل الشاشة"],
			letter: "R",
			words: "record فيديو",
			on: notchOn,
			run: () => inNotch("screen-recorder")
		},
		{
			id: "clipboard",
			icon: "t-clip",
			name: ["Clipboard history", "سجل الحافظة"],
			letter: "V",
			words: "copy paste نسخ",
			on: notchOn && clipboardOn,
			run: () => inNotch("clipboard")
		},
		{
			id: "note",
			icon: "t-note",
			name: ["New note", "ملاحظة جديدة"],
			letter: "N",
			words: "write كتابة",
			on: notchOn && tasksOn && notesOn,
			run: () => inNotch("new-note")
		},
		{
			id: "convert",
			icon: "t-conv",
			name: ["Convert a file", "تحويل ملف"],
			letter: "C",
			words: "converter صيغة",
			on: converterOn,
			run: () => void convertFile()
		},
		{
			id: "ai",
			icon: "ai",
			name: ["Ask Helium AI", "اسأل ذكاء Helium"],
			letter: "A",
			words: "ai chat",
			on: aiOn,
			run: () => inNotch("ai-chat")
		}
	];
	const tools = allTools.filter((tool) => tool.on);

	const goTo = (index: number) => {
		const count = store.workspaces.length || 1;
		setTurn((n) => (Math.abs(n) + 1) * (Math.sign(index - ws) || 1));
		setWs((index + count) % count);
		setQuery("");
		setDraft(null);
		setMode("home");
		setBase("home");
	};
	const goAll = () => {
		setQuery("");
		setDraft(null);
		setMode("all");
		setBase("all");
	};
	const openGroup = (key: string, rename = false) => {
		setPopup(null);
		setQuery("");
		setDraft(null);
		setGroupKey(key);
		setRenaming(rename);
		setMode("group");
		if (!rename) focusSearch();
	};
	const startEdit = (key: string | null, app?: StartApp) => {
		const own = key ? group(key)?.own : undefined;
		setPopup(null);
		setQuery("");
		setFilter("");
		setDraft({
			key,
			name: own?.name ?? "",
			apps: own ? [...own.apps] : app ? [app.path] : []
		});
		setMode("edit");
	};
	const goBack = () => {
		if (mode === "edit" && draft?.key && group(draft.key)) {
			setGroupKey(draft.key);
			setMode("group");
		} else setMode(base);
		setDraft(null);
		focusSearch();
	};
	/** A new group is called after its category when all its apps share one. */
	const suggestedName = (paths: string[]) =>
		categories.find((c) => paths.every((p) => c.apps.some((a) => a.path === p)))?.name ??
		t("New group", "مجموعة جديدة");
	const addGroup = (s: StartStore, name: string, members: string[]) => {
		const id = Math.max(0, ...s.groups.map((g) => g.id)) + 1;
		s.groups.push({ id, name: name || suggestedName(members), apps: members });
		return `g:${id}`;
	};
	const saveDraft = () => {
		if (!draft || draft.apps.length === 0) return;
		let key = draft.key ?? "";
		const name = draft.name.trim();
		change((s) => {
			const own = s.groups.find((g) => `g:${g.id}` === key);
			if (own) {
				if (name) own.name = name;
				own.apps = draft.apps;
			} else {
				key = addGroup(s, name, draft.apps);
				s.workspaces[ws]?.pins.push(key);
			}
		});
		if (!draft.key) say(t(`Group pinned to ${wsName}`, `تم تثبيت المجموعة في ${wsName}`));
		openGroup(key);
	};
	const deleteGroup = (key: string) => {
		const before = structuredClone(storeRef.current);
		const name = group(key)?.name ?? "";
		change((s) => {
			s.groups = s.groups.filter((g) => `g:${g.id}` !== key);
			s.workspaces.forEach((w) => (w.pins = w.pins.filter((p) => p !== key)));
		});
		if (mode === "group" && groupKey === key) setMode(base);
		focusSearch();
		say(
			t(
				`${name} deleted. Its apps are still installed.`,
				`تم حذف ${name}. برامجها ما زالت مثبتة على الجهاز.`
			),
			restore(before)
		);
	};
	const togglePin = (key: string, name: string) => {
		const pinned = workspace.pins.includes(key);
		change((s) => {
			const w = s.workspaces[ws];
			if (!w) return;
			w.pins = pinned ? w.pins.filter((p) => p !== key) : [...w.pins, key];
			w.open = w.open.filter((p) => w.pins.includes(p));
		});
		say(
			pinned
				? t(`${name} unpinned`, `تم إلغاء تثبيت ${name}`)
				: t(`${name} pinned to ${wsName}`, `تم تثبيت ${name} في ${wsName}`)
		);
	};
	const addToGroup = (key: string, app: StartApp) => {
		const target = group(key);
		change((s) => {
			const own = s.groups.find((g) => `g:${g.id}` === key);
			if (own && !own.apps.includes(app.path)) own.apps.push(app.path);
		});
		say(t(`${nameOf(app)} is in ${target?.name}`, `${nameOf(app)} موجود في ${target?.name}`));
	};
	const removeFromGroup = (app: StartApp) => {
		const own = group(groupKey)?.own;
		if (!own) return;
		if (own.apps.length < 2) return deleteGroup(groupKey);
		change((s) => {
			const g = s.groups.find((x) => x.id === own.id);
			if (g) g.apps = g.apps.filter((p) => p !== app.path);
		});
	};

	/* ---------- Search ---------- */
	const search = (q: string): Result[] => {
		const k = norm(q);
		if (!k) return [];
		const found: { s: number; r: Result }[] = [];
		const add = (s: number, bonus: number, r: Result) => s && found.push({ s: s + bonus, r });
		for (const app of sorted) {
			add(scoreApp(k, app), 0.5, { kind: "app", app, name: nameOf(app), sub: t("App", "برنامج") });
		}
		for (const tool of tools) {
			add(score(k, tool.name, tool.words), 0.3, {
				kind: "tool",
				tool,
				name: tx(tool.name),
				sub: t("Helium tool", "أداة من Helium")
			});
		}
		for (const g of [...ownGroups, ...categories]) {
			const n = g.apps.length;
			add(score(k, [g.name]), 0.25, {
				kind: "group",
				key: g.key,
				name: g.name,
				sub: t(`Group · ${n} apps`, `مجموعة · ${n} برامج`)
			});
		}
		for (const file of recent) {
			add(score(k, [file.name]), 0.2, {
				kind: "file",
				file,
				name: file.name,
				sub: `${t("File", "ملف")} · ${whenText(file.modified, lang)}`
			});
		}
		for (const folder of info.folders) {
			add(score(k, FOLDER_NAMES[folder.id]), 0.1, {
				kind: "folder",
				folder,
				name: tx(FOLDER_NAMES[folder.id]),
				sub: t("Folder", "مجلد")
			});
		}
		for (const s of WINDOWS_SETTINGS) {
			add(score(k, s.name, s.words), 0, {
				kind: "setting",
				icon: s.icon,
				target: `ms-settings:${s.page}`,
				name: tx(s.name),
				sub: t("Windows setting", "إعداد في ويندوز")
			});
		}
		return found.sort((a, b) => b.s - a.s).map((f) => f.r);
	};

	const typed = query.trim();
	const results: Result[] = [];
	let corrected = "";
	let nothing = false;
	if (typed) {
		const sum = calculate(typed);
		let found = search(typed);
		if (!found.length && !sum) {
			const other = flipLayout(typed);
			found = search(other);
			if (found.length) corrected = other;
		}
		results.push(...found.slice(0, 7));
		if (sum) {
			results.unshift({
				kind: "calc",
				icon: "square-check",
				query: sum,
				name: sum,
				sub: t("Press Enter to copy the result", "اضغط Enter لنسخ الناتج")
			});
		}
		nothing = results.length === 0;
		if (aiOn) {
			results.push({
				kind: "ai",
				icon: "ai",
				query: typed,
				name: t(`Ask Helium AI: ${typed}`, `اسأل ذكاء Helium: ${typed}`),
				sub: ""
			});
		}
		results.push({
			kind: "web",
			icon: "globe",
			query: typed,
			name: t(`Search the web: ${typed}`, `ابحث في الويب: ${typed}`),
			sub: ""
		});
	}
	const current = results[Math.min(selected, results.length - 1)];

	const run = (r: Result | undefined) => {
		if (!r) return;
		if (r.kind === "app") launch([r.app]);
		else if (r.kind === "file") void openTarget(r.file.path);
		else if (r.kind === "tool") r.tool.run();
		else if (r.kind === "group") openGroup(r.key);
		else if (r.kind === "folder") void openTarget(r.folder.path);
		else if (r.kind === "setting") void openTarget(r.target);
		else if (r.kind === "ai") inNotch("ai-chat", r.query);
		else if (r.kind === "web") {
			void openTarget(`https://www.google.com/search?q=${encodeURIComponent(r.query)}`);
		} else {
			writeText(r.query).then(
				() => say(t(`Copied ${r.query}`, `تم نسخ ${r.query}`)),
				() => say(t("Could not copy.", "تعذر النسخ."))
			);
		}
	};
	const select = (index: number) => {
		const next = (index + results.length) % results.length;
		setSelected(next);
		document.getElementById(`sm-r${next}`)?.scrollIntoView({ block: "nearest" });
	};

	/* ---------- Keyboard ---------- */
	/** Arrow keys move to the nearest control in that direction. */
	const moveFocus = (key: string) => {
		const from = document.activeElement;
		const root = rootRef.current?.querySelector(popup ? ".ctx" : ".sm");
		if (!from || !root) return;
		const a = from.getBoundingClientRect();
		const vertical = key === "ArrowUp" || key === "ArrowDown";
		const sign = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
		let best: HTMLElement | null = null;
		let bestCost = Infinity;
		for (const el of root.querySelectorAll<HTMLElement>("button:not(:disabled)")) {
			const b = el.getBoundingClientRect();
			if (el === from || !b.width) continue;
			const dx = b.left + b.width / 2 - a.left - a.width / 2;
			const dy = b.top + b.height / 2 - a.top - a.height / 2;
			const along = (vertical ? dy : dx) * sign;
			const across = Math.abs(vertical ? dx : dy);
			if (along < 6 || (!vertical && across > 30)) continue;
			const cost = along + across * (vertical ? 1.4 : 3);
			if (cost < bestCost) {
				bestCost = cost;
				best = el;
			}
		}
		if (best) best.focus();
		else if (key === "ArrowUp" && !popup) focusSearch();
	};

	const onKeyDown = (e: KeyboardEvent) => {
		if (!shown) return;
		if (e.key === "Alt") {
			e.preventDefault();
			setAltHeld(true);
			return;
		}
		const inSearch = document.activeElement === searchRef.current;
		if (e.altKey && !e.ctrlKey) {
			const digit = /^Digit([1-9])$/.exec(e.code);
			const tool = tools.find((x) => e.code === `Key${x.letter}`);
			if (digit && !typed && (mode === "home" || mode === "group")) {
				e.preventDefault();
				const keys = mode === "group" ? (group(groupKey)?.apps ?? []).map((a) => a.path) : pins;
				const key = keys[Number(digit[1]) - 1];
				if (key && isGroupKey(key)) openGroup(key);
				else if (key) launch(present([key]));
			} else if (tool) {
				e.preventDefault();
				tool.run();
			} else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !typed) {
				e.preventDefault();
				goTo(ws + ((e.key === "ArrowRight") === !rtl ? 1 : -1));
			}
			return;
		}
		if (e.key === "Escape") {
			e.preventDefault();
			if (popup) {
				setPopup(null);
				if (popup.kind === "power") powerRef.current?.focus();
				else focusSearch();
			} else if (query) {
				setQuery("");
				focusSearch();
			} else if (mode === "group" || mode === "edit") goBack();
			else if (mode === "all") {
				goTo(ws);
				focusSearch();
			} else closeMenu();
			return;
		}
		if (!inSearch && document.activeElement instanceof HTMLInputElement) {
			if (e.key === "Enter") {
				e.preventDefault();
				if (mode === "edit") saveDraft();
				else focusSearch();
			}
			return;
		}
		const arrow = e.key.startsWith("Arrow");
		if (inSearch) {
			if (typed && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
				e.preventDefault();
				select(selected + (e.key === "ArrowDown" ? 1 : -1));
			} else if (typed && e.key === "Enter") {
				e.preventDefault();
				run(current);
			} else if (e.key === "ArrowDown") {
				e.preventDefault();
				mainRef.current?.querySelector<HTMLElement>(".pin, .row, .quad > button")?.focus();
			}
		} else if (arrow) {
			e.preventDefault();
			moveFocus(e.key);
		} else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey) {
			// Focus moves before the character is typed, so it lands in the search.
			setPopup(null);
			focusSearch();
		}
	};
	const keyHandler = useRef(onKeyDown);
	keyHandler.current = onKeyDown;
	const wheelHandler = useRef<(e: WheelEvent) => void>(() => {});
	const lastWheel = useRef(0);
	wheelHandler.current = (e) => {
		if (mode === "all" || !(e.target as Element).closest?.(".tabs")) return;
		e.preventDefault();
		if (Date.now() - lastWheel.current < 220) return;
		lastWheel.current = Date.now();
		goTo(ws + (e.deltaY > 0 ? 1 : -1));
	};
	useEffect(() => {
		const main = mainRef.current;
		const down = (e: KeyboardEvent) => keyHandler.current(e);
		const wheel = (e: WheelEvent) => wheelHandler.current(e);
		const up = (e: KeyboardEvent) => {
			if (e.key !== "Alt") return;
			e.preventDefault();
			setAltHeld(false);
		};
		const blur = () => setAltHeld(false);
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		window.addEventListener("blur", blur);
		main?.addEventListener("wheel", wheel, { passive: false });
		return () => {
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
			window.removeEventListener("blur", blur);
			main?.removeEventListener("wheel", wheel);
		};
	}, []);

	/* ---------- Dragging pins ---------- */
	/** Over the middle of a tile the two become a group; near its sides it moves there. */
	const dragMerges = (key: string, e: DragEvent) => {
		if (!drag || key === drag.from || isGroupKey(drag.from) || key.startsWith("c:")) return false;
		const b = e.currentTarget.getBoundingClientRect();
		return Math.abs(e.clientX - b.left - b.width / 2) < b.width * 0.25;
	};
	const dropOn = (key: string, e: DragEvent) => {
		e.preventDefault();
		if (!drag) return;
		const { from } = drag;
		const merge = dragMerges(key, e);
		setDrag(null);
		if (from === key) return;
		if (!merge) {
			change((s) => {
				const w = s.workspaces[ws];
				if (w) w.pins = reorder(w.pins, from, key);
			});
			return;
		}
		let made = "";
		change((s) => {
			const w = s.workspaces[ws];
			if (!w) return;
			const own = s.groups.find((g) => `g:${g.id}` === key);
			if (own) {
				if (!own.apps.includes(from)) own.apps.push(from);
			} else {
				made = addGroup(s, "", [key, from]);
				w.pins[w.pins.indexOf(key)] = made;
			}
			w.pins = w.pins.filter((p) => p !== from);
			w.open = w.open.filter((p) => w.pins.includes(p));
		});
		if (made) openGroup(made, true);
		else say(t(`Added to ${group(key)?.name}`, `تمت الإضافة إلى ${group(key)?.name}`));
	};

	/* ---------- Pieces ---------- */
	const menuAt = (e: ReactMouseEvent, make: (at: { x: number; y: number }) => Popup) => {
		e.preventDefault();
		e.stopPropagation();
		// The menu key reports no position; open beside the control instead.
		const b = e.currentTarget.getBoundingClientRect();
		const keyboard = e.clientX === 0 && e.clientY === 0;
		setPopup(make(keyboard ? { x: b.left + 30, y: b.top + 30 } : { x: e.clientX, y: e.clientY }));
	};
	const appMenu = (app: StartApp) => (e: ReactMouseEvent) =>
		menuAt(e, (at) => ({ kind: "app", app, ...at }));
	const groupMenu = (key: string) => (e: ReactMouseEvent) =>
		menuAt(e, (at) => ({ kind: "group", key, ...at }));

	const tile = (key: string, index: number, inWorkspace: boolean): ReactNode => {
		const g = isGroupKey(key) ? group(key) : undefined;
		const app = byPath.get(key);
		if (!g && !app) return null;
		const inSet = g ? g.apps.some((a) => openSet.includes(a)) : openSet.some((a) => a.path === key);
		const classes = ["pin"];
		if (inSet) classes.push("inset");
		if (drag?.from === key) classes.push("drag");
		else if (drag?.over === key) classes.push(drag.merge ? "merge" : "over");
		return (
			<button
				key={key}
				className={classes.join(" ")}
				onClick={() => (g ? openGroup(key) : app && launch([app]))}
				onContextMenu={g ? groupMenu(key) : app && appMenu(app)}
				draggable={inWorkspace}
				onDragStart={(e) => {
					e.dataTransfer.effectAllowed = "move";
					e.dataTransfer.setData("text/plain", key);
					setDrag({ from: key });
				}}
				onDragOver={(e) => {
					if (!drag || !inWorkspace) return;
					e.preventDefault();
					const merge = dragMerges(key, e);
					if (drag.over !== key || drag.merge !== merge) setDrag({ ...drag, over: key, merge });
				}}
				onDrop={(e) => dropOn(key, e)}
				onDragEnd={() => setDrag(null)}
			>
				{g ? (
					<span className="gi">
						{g.apps.slice(0, 4).map((a) => (
							<AppIcon key={a.path} app={a} />
						))}
					</span>
				) : (
					app && <AppIcon app={app} />
				)}
				<span className="n">{g ? g.name : app && nameOf(app)}</span>
				{index < 9 && <span className="key">{index + 1}</span>}
			</button>
		);
	};

	const openCount = openSet.length;
	const tabs = (
		<div className="tabs">
			<div role="tablist">
				{store.workspaces.map((w, i) => (
					<button
						key={w.id}
						role="tab"
						aria-selected={base === "home" && i === ws}
						onClick={() => goTo(i)}
					>
						{tx(WORKSPACE_NAMES[w.id] ?? [w.id, w.id])}
					</button>
				))}
				<button role="tab" aria-selected={base === "all"} onClick={goAll}>
					{t("All apps", "كل البرامج")}
				</button>
			</div>
			<span className="sp" />
			{mode === "home" && !typed && openCount > 1 && (
				<button
					className="set"
					onClick={() => launch(openSet)}
					onMouseEnter={() => setPreview(true)}
					onMouseLeave={() => setPreview(false)}
					onFocus={() => setPreview(true)}
					onBlur={() => setPreview(false)}
				>
					<Icon name="layers" />
					{t(
						`Open ${openCount} together`,
						openCount === 2 ? "افتح برنامجين معًا" : `افتح ${openCount} برامج معًا`
					)}
				</button>
			)}
		</div>
	);

	const fileRow = (file: RecentFile) => (
		<button key={file.path} className="tool" onClick={() => void openTarget(file.path)}>
			<Picture src={file.icon} name={file.name} />
			<span>
				<bdi>{file.name}</bdi>
			</span>
		</button>
	);

	const home = () => {
		const files = recentFor(recent, workspace.id).slice(0, 6);
		return (
			<>
				<div
					key={`${ws}:${turn}`}
					className={`pins${turn ? " swap" : ""}${preview ? " pre" : ""}`}
					style={{ ["--dx" as string]: `${(turn < 0 ? -14 : 14) * (rtl ? -1 : 1)}px` }}
				>
					{pins.map((key, i) => tile(key, i, true))}
					<button className="pin add" onClick={goAll}>
						<span className="plus">
							<Icon name="plus" />
						</span>
						<span className="n">{t("Add app", "إضافة برنامج")}</span>
					</button>
				</div>
				<h2>{t("Recent files", "الملفات الأخيرة")}</h2>
				{files.length === 0 && (
					<p className="none">
						{t("Files you open will show up here.", "الملفات التي تفتحها ستظهر هنا.")}
					</p>
				)}
				<div className="rec">
					{files.map((file) => (
						<button key={file.path} className="row" onClick={() => void openTarget(file.path)}>
							<Picture src={file.icon} name={file.name} />
							<div>
								<b>
									<bdi>{file.name}</bdi>
								</b>
								<small>{whenText(file.modified, lang)}</small>
							</div>
						</button>
					))}
				</div>
			</>
		);
	};

	const card = (g: GroupView) => {
		const more = g.apps.length > 4;
		return (
			<div className="card" key={g.key} onContextMenu={groupMenu(g.key)}>
				<div className="quad">
					{g.apps.slice(0, more ? 3 : 4).map((app) => (
						<button
							key={app.path}
							title={nameOf(app)}
							aria-label={nameOf(app)}
							onClick={() => launch([app])}
							onContextMenu={appMenu(app)}
						>
							<AppIcon app={app} />
						</button>
					))}
					{more && (
						<button
							className="mini"
							title={t("Show all", "عرض الكل")}
							aria-label={g.name}
							onClick={() => openGroup(g.key)}
						>
							{g.apps.slice(3, 7).map((app) => (
								<AppIcon key={app.path} app={app} />
							))}
						</button>
					)}
				</div>
				<button className="cn" onClick={() => openGroup(g.key)}>
					{g.name}
				</button>
			</div>
		);
	};
	const viewSwitch = (
		<div className="seg">
			<button aria-pressed={view === "groups"} onClick={() => setView("groups")}>
				{t("Groups", "مجموعات")}
			</button>
			<button aria-pressed={view === "letters"} onClick={() => setView("letters")}>
				{t("A to Z", "أبجدي")}
			</button>
		</div>
	);

	const allApps = () => {
		if (view === "groups") {
			const newGroup = t("New group", "مجموعة جديدة");
			return (
				<>
					<div className="view">
						<h2>{t("My groups", "مجموعاتي")}</h2>
						{viewSwitch}
					</div>
					<div className="cards">
						{ownGroups.map(card)}
						<div className="card">
							<button className="quad new" aria-label={newGroup} onClick={() => startEdit(null)}>
								<Icon name="plus" />
							</button>
							<span className="cn">{newGroup}</span>
						</div>
					</div>
					<div className="view next">
						<h2>{t("Categories", "التصنيفات")}</h2>
					</div>
					<div className="cards">{categories.map(card)}</div>
				</>
			);
		}
		const letters = new Map<string, StartApp[]>();
		for (const app of sorted) {
			const first = app.name.charAt(0).toUpperCase();
			const letter = /[A-Z]/.test(first) ? first : "#";
			letters.set(letter, [...(letters.get(letter) ?? []), app]);
		}
		return (
			<>
				<div className="view">
					<h2>{t("All apps", "كل البرامج")}</h2>
					{viewSwitch}
				</div>
				<div className="az">
					{LETTERS.map((letter) => (
						<button
							key={letter}
							disabled={!letters.has(letter)}
							onClick={() => document.getElementById(`sm-az-${letter}`)?.scrollIntoView()}
						>
							{letter}
						</button>
					))}
				</div>
				{LETTERS.filter((letter) => letters.has(letter)).map((letter) => (
					<section className="grp" id={`sm-az-${letter}`} key={letter}>
						<b>{letter}</b>
						<div>
							{letters.get(letter)?.map((app) => (
								<button
									key={app.path}
									className="row"
									title={app.name}
									onClick={() => launch([app])}
									onContextMenu={appMenu(app)}
								>
									<AppIcon app={app} />
									<span>
										<bdi>{app.name}</bdi>
									</span>
								</button>
							))}
						</div>
					</section>
				))}
			</>
		);
	};

	const backButton = (
		<button
			className="ibtn"
			onClick={goBack}
			aria-label={t("Back", "رجوع")}
			title={t("Back", "رجوع")}
		>
			<Icon name="arrow-left" flip />
		</button>
	);
	const pinLabel = (pinned: boolean) =>
		pinned
			? t(`Unpin from ${wsName}`, `إلغاء التثبيت من ${wsName}`)
			: t(`Pin to ${wsName}`, `تثبيت في ${wsName}`);

	const groupPage = () => {
		const g = group(groupKey);
		if (!g) return null;
		const pinned = workspace.pins.includes(g.key);
		const nameLabel = t("Group name", "اسم المجموعة");
		const removeLabel = t("Delete group", "حذف المجموعة");
		return (
			<>
				<div className="ghead">
					{backButton}
					{g.own ? (
						<input
							key={g.key}
							className="fld"
							maxLength={32}
							defaultValue={g.name}
							aria-label={nameLabel}
							autoFocus={renaming}
							onFocus={(e) => renaming && e.currentTarget.select()}
							onBlur={(e) => {
								setRenaming(false);
								const name = e.currentTarget.value.trim();
								if (!name) e.currentTarget.value = g.name;
								else if (name !== g.name) {
									change((s) => {
										const own = s.groups.find((x) => `g:${x.id}` === g.key);
										if (own) own.name = name;
									});
								}
							}}
						/>
					) : (
						<h2>{g.name}</h2>
					)}
					<button
						className="ibtn"
						aria-pressed={pinned}
						aria-label={pinLabel(pinned)}
						title={pinLabel(pinned)}
						onClick={() => togglePin(g.key, g.name)}
					>
						<Icon name="pin" />
					</button>
					{g.own && (
						<>
							<button
								className="ibtn"
								aria-label={removeLabel}
								title={removeLabel}
								onClick={() => deleteGroup(g.key)}
							>
								<Icon name="trash-2" />
							</button>
							<button className="set" onClick={() => launch(g.apps)}>
								<Icon name="layers" />
								{t("Open all", "افتح الكل")}
							</button>
						</>
					)}
				</div>
				<div className="pins swap" key={g.key}>
					{g.apps.map((app, i) => tile(app.path, i, false))}
					{g.own && (
						<button className="pin add" onClick={() => startEdit(g.key)}>
							<span className="plus">
								<Icon name="plus" />
							</span>
							<span className="n">{t("Add or remove", "إضافة أو إزالة")}</span>
						</button>
					)}
				</div>
			</>
		);
	};

	// The chosen apps lead the list, in the order it had when the form opened.
	const editing = mode === "edit";
	const pickList = useMemo(() => {
		const first = new Set(draft?.apps);
		return [...sorted].sort((a, b) => Number(first.has(b.path)) - Number(first.has(a.path)));
	}, [editing, sorted]); // eslint-disable-line react-hooks/exhaustive-deps
	const editPage = () => {
		if (!draft) return null;
		const k = norm(filter);
		const count = draft.apps.length;
		const label = draft.key ? t("Save", "حفظ") : t("Create group", "إنشاء المجموعة");
		return (
			<>
				<div className="ghead">
					{backButton}
					<input
						className="fld"
						maxLength={32}
						autoFocus
						value={draft.name}
						placeholder={t("Group name", "اسم المجموعة")}
						aria-label={t("Group name", "اسم المجموعة")}
						onChange={(e) => setDraft({ ...draft, name: e.target.value })}
					/>
					<button className="set" disabled={count === 0} onClick={saveDraft}>
						{label}
						{count > 0 && ` (${count})`}
					</button>
				</div>
				<div className="view">
					<input
						className="fld"
						value={filter}
						placeholder={t("Filter apps", "تصفية البرامج")}
						aria-label={t("Filter apps", "تصفية البرامج")}
						onChange={(e) => setFilter(e.target.value)}
					/>
				</div>
				<div className="pickr">
					{pickList
						.filter((app) => !k || scoreApp(k, app) > 0)
						.map((app) => {
							const on = draft.apps.includes(app.path);
							return (
								<button
									key={app.path}
									className="row"
									aria-pressed={on}
									title={app.name}
									onClick={() =>
										setDraft({
											...draft,
											apps: on
												? draft.apps.filter((p) => p !== app.path)
												: [...draft.apps, app.path]
										})
									}
								>
									<AppIcon app={app} />
									<span>
										<bdi>{nameOf(app)}</bdi>
									</span>
									<i className="box">
										<Icon name="check" />
									</i>
								</button>
							);
						})}
				</div>
			</>
		);
	};

	const picture = (r: Result): ReactNode => {
		if (r.kind === "app") return <AppIcon app={r.app} />;
		if (r.kind === "file") return <Picture src={r.file.icon} name={r.name} />;
		if (r.kind === "folder") return <Picture src={r.folder.icon} name={r.name} />;
		return (
			<Icon name={r.kind === "tool" ? r.tool.icon : r.kind === "group" ? "t-group" : r.icon} />
		);
	};
	const marked = (name: string): ReactNode => {
		const k = norm(corrected || typed);
		const at = name.toLowerCase().indexOf(k);
		// Marking part of an Arabic word would break the joining of its letters.
		if (at < 0 || /[\u0600-\u06FF]/.test(name)) return name;
		return (
			<>
				{name.slice(0, at)}
				<mark>{name.slice(at, at + k.length)}</mark>
				{name.slice(at + k.length)}
			</>
		);
	};
	const resultList = () => (
		<>
			{corrected ? (
				<p className="fix">
					{t(
						"Keyboard was on the other language. Showing results for",
						"لوحة المفاتيح كانت على اللغة الأخرى. هذه نتائج"
					)}{" "}
					<b>
						<bdi>{corrected}</bdi>
					</b>
				</p>
			) : (
				nothing && (
					<p className="fix">
						{t("No app, file or setting matches this.", "لا يوجد برنامج أو ملف أو إعداد بهذا الاسم.")}
					</p>
				)
			)}
			<div className="results" id="sm-results" role="listbox">
				{results.map((r, i) => {
					const plain = r.kind === "calc" || r.kind === "ai" || r.kind === "web";
					const icon = picture(r);
					const own = r.kind === "app" || r.kind === "file" || r.kind === "folder";
					return (
						<div
							key={i}
							id={`sm-r${i}`}
							role="option"
							aria-selected={r === current}
							className={i === 0 && !nothing ? "res top" : "res"}
							onClick={() => run(r)}
							onContextMenu={
								r.kind === "app"
									? appMenu(r.app)
									: r.kind === "group"
										? groupMenu(r.key)
										: undefined
							}
						>
							{own ? icon : <span className="ib">{icon}</span>}
							<div>
								<b>
									<bdi>{plain ? r.name : marked(r.name)}</bdi>
								</b>
								{r.sub && <small>{r.sub}</small>}
							</div>
							<kbd>Enter</kbd>
						</div>
					);
				})}
			</div>
		</>
	);

	const row = (icon: IconName, label: string, act: () => void, extra = "", keep = false) => (
		<button
			key={label}
			className={`tool ${extra}`}
			onClick={() => {
				if (!keep) setPopup(null);
				act();
			}}
		>
			<Icon name={icon} flip={icon === "arrow-right"} />
			<span>{label}</span>
		</button>
	);
	const appActions = (app: StartApp) => {
		const pinned = workspace.pins.includes(app.path);
		const together = workspace.open.includes(app.path);
		return (
			<>
				{row("t-shield", t("Run as administrator", "تشغيل كمسؤول"), () => {
					invoke("start_menu_run_as_admin", { path: app.path }).then(closeMenu, failed);
				})}
				{row("folder", t("Open file location", "فتح مكان الملف"), () => void reveal(app.path))}
				{row("pin", pinLabel(pinned), () => togglePin(app.path, nameOf(app)))}
				{pinned &&
					row(
						together ? "check" : "layers",
						together
							? t('In "Open together"', "ضمن «افتح معًا»")
							: t('Add to "Open together"', "إضافة إلى «افتح معًا»"),
						() =>
							change((s) => {
								const w = s.workspaces[ws];
								if (!w) return;
								w.open = together ? w.open.filter((p) => p !== app.path) : [...w.open, app.path];
							})
					)}
				{row(
					"t-group",
					t("Add to group", "إضافة إلى مجموعة"),
					() => {
						const b = document.activeElement?.getBoundingClientRect();
						setPopup({
							kind: "pick",
							app,
							x: popup?.x ?? (rtl ? (b?.left ?? 0) : (b?.right ?? 0)),
							y: popup?.y ?? b?.top ?? 0
						});
					},
					"",
					true
				)}
				{row("panel-bottom", t("Keep in dock", "إبقاء في الـ Dock"), () => {
					emit("dock-pin-app", { name: app.name, path: app.path }).catch(() => {});
					say(t(`${nameOf(app)} stays in the dock`, `${nameOf(app)} سيبقى في الـ Dock`));
				})}
				{row(
					"trash-2",
					t("Uninstall in Settings", "إزالة من الإعدادات"),
					() => {
						invoke("open_system_action", { action: "installed-apps" }).then(closeMenu, failed);
					},
					"bad"
				)}
			</>
		);
	};
	const appFiles = (app: StartApp) => {
		const files = filesOf(app, recent).slice(0, 3);
		return files.length ? files.map(fileRow) : null;
	};

	const side = () => {
		if (current) {
			const files = current.kind === "app" ? appFiles(current.app) : null;
			return (
				<>
					<div className="info">
						{picture(current)}
						<b>
							<bdi>{current.name}</bdi>
						</b>
						<small>{current.sub}</small>
					</div>
					{current.kind === "app" && appActions(current.app)}
					{current.kind === "file" && (
						<>
							{row("folder", t("Open file location", "فتح مكان الملف"), () => {
								void reveal(current.file.path);
							})}
							{converterOn &&
								row("t-conv", t("Convert this file", "تحويل هذا الملف"), () => {
									void convertFile([current.file.path]);
								})}
						</>
					)}
					{files && (
						<>
							<h2>{t("Recent files", "الملفات الأخيرة")}</h2>
							{files}
						</>
					)}
				</>
			);
		}
		return (
			<>
				{tools.length > 0 && <h2>{t("Helium tools", "أدوات Helium")}</h2>}
				{tools.map((tool) => (
					<button key={tool.id} className="tool" onClick={tool.run}>
						<Icon name={tool.icon} />
						<span>{tx(tool.name)}</span>
						{tool.shortcut && <kbd>{tool.shortcut.replace(/\+/g, " + ")}</kbd>}
						<span className="key">{tool.letter}</span>
					</button>
				))}
				<h2>{t("Folders", "المجلدات")}</h2>
				{info.folders.map((folder) => (
					<button key={folder.id} className="tool" onClick={() => void openTarget(folder.path)}>
						<Picture src={folder.icon} name={tx(FOLDER_NAMES[folder.id])} />
						<span>{tx(FOLDER_NAMES[folder.id])}</span>
					</button>
				))}
			</>
		);
	};

	const popupBody = (p: Popup): ReactNode => {
		if (p.kind === "power") return <PowerRows text={tx} onFail={failed} />;
		if (p.kind === "pick") {
			return (
				<>
					<p>{t("Add to group", "إضافة إلى مجموعة")}</p>
					{ownGroups.map((g) =>
						row(g.own?.apps.includes(p.app.path) ? "check" : "t-group", g.name, () =>
							addToGroup(g.key, p.app)
						)
					)}
					{ownGroups.length > 0 && <hr />}
					{row("plus", t("New group", "مجموعة جديدة"), () => startEdit(null, p.app))}
				</>
			);
		}
		if (p.kind === "app") {
			const files = appFiles(p.app);
			return (
				<>
					{row("arrow-right", t(`Open ${nameOf(p.app)}`, `فتح ${nameOf(p.app)}`), () =>
						launch([p.app])
					)}
					{files && (
						<>
							<p>{t("Recent files", "الملفات الأخيرة")}</p>
							{files}
						</>
					)}
					<hr />
					{mode === "group" &&
						!typed &&
						group(groupKey)?.own &&
						row("x", t("Remove from group", "إزالة من المجموعة"), () => removeFromGroup(p.app))}
					{appActions(p.app)}
				</>
			);
		}
		const g = group(p.key);
		if (!g) return null;
		return (
			<>
				{row("arrow-right", t("Open group", "فتح المجموعة"), () => openGroup(g.key))}
				{g.own && row("layers", t("Open all apps in it", "تشغيل كل برامجها"), () => launch(g.apps))}
				<hr />
				{g.own && row("pencil", t("Rename", "إعادة تسمية"), () => openGroup(g.key, true))}
				{g.own &&
					row("plus", t("Add or remove apps", "إضافة أو إزالة برامج"), () => startEdit(g.key))}
				{row("pin", pinLabel(workspace.pins.includes(g.key)), () => togglePin(g.key, g.name))}
				{g.own &&
					row("trash-2", t("Delete group", "حذف المجموعة"), () => deleteGroup(g.key), "bad")}
			</>
		);
	};

	const placeholder = t(
		"Search apps, files and settings, or calculate",
		"ابحث عن برنامج أو ملف أو إعداد، أو احسب"
	);
	const powerOpen = popup?.kind === "power";
	return (
		<div
			ref={rootRef}
			className={`sm-root${altHeld ? " alt" : ""}`}
			dir={dir}
			data-edge={edge}
			onMouseDown={(e) => {
				if (e.target === e.currentTarget) closeMenu();
			}}
			onClick={(e) => {
				const target = e.target as Element;
				if (popup && !target.closest(".ctx, [data-keep]")) setPopup(null);
			}}
		>
			<section
				className={shown ? "sm" : "sm shut"}
				role="dialog"
				aria-label={t("Start menu", "قائمة ابدأ")}
			>
				<div className="find">
					<Icon name="search" />
					<input
						ref={searchRef}
						type="text"
						role="combobox"
						aria-controls="sm-results"
						aria-expanded={!!typed}
						aria-activedescendant={typed ? `sm-r${selected}` : undefined}
						aria-label={placeholder}
						autoComplete="off"
						spellCheck={false}
						placeholder={placeholder}
						value={query}
						onChange={(e) => {
							setQuery(e.target.value);
							setSelected(0);
							setPopup(null);
						}}
					/>
					<span className="hint">
						<kbd>Alt</kbd>
						{t("Hold to see shortcuts", "اضغط مطولًا لإظهار الاختصارات")}
					</span>
				</div>
				<div className="body">
					<div className="main" ref={mainRef}>
						{typed ? (
							resultList()
						) : (
							<>
								{tabs}
								{mode === "all"
									? allApps()
									: mode === "group"
										? groupPage()
										: mode === "edit"
											? editPage()
											: home()}
							</>
						)}
					</div>
					<aside>{side()}</aside>
				</div>
				<footer>
					<button className="me" onClick={() => void openTarget("ms-settings:yourinfo")}>
						<i>{info.user.trim().charAt(0).toUpperCase()}</i>
						<bdi>{info.user}</bdi>
					</button>
					<span className="sp" />
					<button
						className="ibtn"
						aria-label={t("Helium settings", "إعدادات Helium")}
						title={t("Helium settings", "إعدادات Helium")}
						onClick={() => {
							closeMenu();
							invoke("open_settings_window").catch(() => {});
						}}
					>
						<Icon name="settings" />
					</button>
					<button
						ref={powerRef}
						className="ibtn"
						data-keep
						aria-haspopup="menu"
						aria-expanded={powerOpen}
						aria-label={t("Power", "الطاقة")}
						title={t("Power", "الطاقة")}
						onClick={(e) => {
							const b = e.currentTarget.getBoundingClientRect();
							setPopup(
								powerOpen ? null : { kind: "power", x: rtl ? b.left : b.right, y: b.top - 8 }
							);
						}}
					>
						<Icon name="power" />
					</button>
				</footer>
			</section>
			{popup && shown && (
				<PopupMenu key={`${popup.kind}:${popup.x}:${popup.y}`} at={popup} rtl={rtl}>
					{popupBody(popup)}
				</PopupMenu>
			)}
			{message && shown && (
				<div className="say" role="status" key={message.text}>
					{message.text}
					{message.undo && (
						<button
							onClick={() => {
								message.undo?.();
								setMessage(null);
							}}
						>
							{t("Undo", "تراجع")}
						</button>
					)}
				</div>
			)}
		</div>
	);
}

function PowerRows({ text, onFail }: { text: (x: Text) => string; onFail: () => void }) {
	const [sure, setSure] = useState("");
	return POWER.map((p) => {
		const asking = sure === p.id && !!p.sure;
		return (
			<button
				key={p.id}
				role="menuitem"
				className={asking ? "tool sure" : "tool"}
				onClick={() => {
					if (p.sure && !asking) return setSure(p.id);
					invoke("start_menu_power", { action: p.id }).catch(onFail);
				}}
			>
				<Icon name={p.icon} />
				<span>{text(asking && p.sure ? p.sure : p.name)}</span>
			</button>
		);
	});
}

/** Opens at the pointer and stays inside the window; the power menu opens upward. */
function PopupMenu({ at, rtl, children }: { at: Popup; rtl: boolean; children: ReactNode }) {
	const ref = useRef<HTMLDivElement>(null);
	const up = at.kind === "power";
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const { offsetWidth: w, offsetHeight: h } = el;
		// The pointer's corner is the menu's start; the button's end is the power menu's.
		const x = rtl !== up ? at.x - w : at.x;
		el.style.left = `${Math.max(8, Math.min(x, window.innerWidth - w - 8))}px`;
		el.style.top = `${Math.max(8, Math.min(up ? at.y - h : at.y, window.innerHeight - h - 8))}px`;
		el.querySelector("button")?.focus({ preventScroll: true });
	}, []); // eslint-disable-line react-hooks/exhaustive-deps
	return (
		<div ref={ref} role="menu" className={up ? "ctx up" : "ctx"}>
			{children}
		</div>
	);
}
