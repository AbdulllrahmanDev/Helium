import { cap, type Env, type Text } from "./core";
import { BYID, type Page, type Row } from "./pages";

/* Navigation, tabs and search words, as agreed in design/settings-redesign/index.html. */

export const NAV: { heading?: Text; ids: string[] }[] = [
	{ ids: ["general", "appearance", "shortcuts"] },
	{ heading: { en: "Desktop", ar: "سطح المكتب" }, ids: ["notch", "dock", "overlays", "mouse"] },
	{ heading: { en: "Tools", ar: "الأدوات" }, ids: ["ai", "translator", "tasks", "automations"] },
	{ ids: ["about"] }
];

const FAMILY: Record<string, string> = {
	notch: "notch",
	dock: "dock",
	overlays: "edge",
	mouse: "mouse",
	tasks: "tools",
	ai: "tools",
	automations: "tools",
	translator: "tools"
};
export const familyOf = (p: Page) => FAMILY[(p.parent ?? p).id] ?? "app";

export const W2 = {
	less: { en: "Show less", ar: "عرض أقل" },
	reset: { en: "Reset to default", ar: "إعادة للقيمة الافتراضية" },
	undo: { en: "Undo", ar: "تراجع" },
	undid: { en: "Undone", ar: "تم التراجع" },
	back: { en: "Back to ", ar: "رجوع إلى " },
	used: { en: "Also used by: ", ar: "مستخدم أيضًا في: " },
	removed: { en: "Rule removed", ar: "أُزيلت القاعدة" },
	wasreset: { en: "Reset to default", ar: "عادت القيمة الافتراضية" },
	feat: { en: "Features", ar: "الميزات" },
	off: {
		en: "This is turned off. Turn it on to change its settings.",
		ar: "هذه الميزة متوقفة. شغّلها لتعديل إعداداتها."
	},
	on: { en: "Turn on", ar: "تشغيل" }
} satisfies Record<string, Text>;

export const moreOptions = (e: Env, n: number) =>
	e.lang === "ar"
		? n === 1
			? "خيار إضافي واحد"
			: n === 2
				? "خياران إضافيان"
				: n < 11
					? `${n} خيارات إضافية`
					: `${n} خيارًا إضافيًا`
		: n === 1
			? "1 more option"
			: `${n} more options`;

/** Rarely changed settings wait behind "More options". */
export const ADVANCED = new Set(
	`dock-display dock-full-width dock-adaptive dock-icon-only dock-separator-enabled dock-window-actions dock-stacks-enabled
	dock-drag-drop-open dock-task-view dock-win-number-enabled notch-display notch-fixed-wings notch-wing-active-app
	notch-wing-status notch-nav-position notch-remember-panel notch-default-panel overlays-work-mode overlays-cycle-key
	mouse-selection-mode mouse-placement mouse-number-launch mouse-game-mode-enabled mouse-area-wedges mouse-number-labels
	converter-flip-key tasks-show-quick-add tasks-show-completed tasks-show-source-badge tasks-density tasks-default-source
	translator-select-all-fallback prayer-time-offset media-ambience-enabled media-compact-glow-enabled`
		.split(/\s+/)
		.map((key) => `helium-${key}`)
);

/* ---------- Tabs: pages with several topics use them instead of one long scroll ---------- */
const TABBED = new Set([
	"notch",
	"dock",
	"ai",
	"translator",
	"tasks",
	"mouse-compass",
	"mouse-converter",
	"automations"
]);
export const isTabbed = (p: Page) => TABBED.has(p.id);

const SHORT: Record<string, Record<string, Text>> = {
	automations: { 2: { en: "Templates", ar: "قوالب جاهزة" }, 3: { en: "Log", ar: "السجل" } },
	notch: { 1: { en: "Widgets", ar: "العناصر" } },
	dock: { 3: { en: "Extras", ar: "الإضافات" } },
	ai: {
		0: { en: "Provider", ar: "المزوّد" },
		1: { en: "Chat", ar: "المحادثة" },
		2: { en: "Dictation", ar: "الإملاء الصوتي" }
	},
	translator: {
		0: { en: "Translation", ar: "الترجمة" },
		1: { en: "Shortcuts", ar: "الاختصارات" },
		2: { en: "Result card", ar: "بطاقة النتيجة" }
	},
	tasks: {
		0: { en: "Display", ar: "العرض" },
		1: { en: "Google", ar: "Google" },
		2: { en: "Notion", ar: "Notion" },
		3: { en: "Sync", ar: "المزامنة" }
	},
	"mouse-compass": {
		0: { en: "Contents", ar: "المحتوى" },
		1: { en: "Trigger", ar: "التشغيل" }
	}
};

export interface Tab {
	id: string;
	title: string;
	name: string;
}
export const visible = (e: Env, r: Row) => !r.when || r.when(e);
export function tabsOf(e: Env, p: Page): Tab[] {
	if (!TABBED.has(p.id) || !p.g) return [];
	const tab = (id: string, title: Text): Tab => ({
		id,
		title: e.L(title),
		name: e.L(SHORT[p.id]?.[id] ?? title)
	});
	const groups = p.g.flatMap(([title, ...rows], i) =>
		rows.some((r) => !(r.k && r.k === p.m) && visible(e, r)) ? [tab(String(i), title)] : []
	);
	return p.kids ? [tab("kids", W2.feat), ...groups] : groups;
}

export const rowsOf = (p: Page): Row[] => (p.g ?? []).flatMap(([, ...rows]) => rows);
export const rowId = (r: Row) =>
	`c-${(r.k || (typeof r.l === "string" ? r.l : r.l.en)).replace(/[^\w-]/g, "-")}`;
export const labelOf = (e: Env, r: Row) => {
	const text = e.L(r.l, e.s[r.k]);
	return r.lv ? text.replace(/\s*\([^)]*\)$/, "") : text;
};
export function descOf(e: Env, r: Row): string {
	const d =
		typeof r.d === "function" ? r.d(e) : (r.d ?? (typeof r.l === "string" ? `${r.l}Desc` : ""));
	const value = "darg" in r ? r.darg : r.dv ? r.dv(Number(e.s[r.k])) : e.s[r.k];
	const text = e.L(d, value);
	return text === d && /^\w+(\.\w+)+$/.test(text) ? "" : text;
}

/* ---------- Shortcuts that clash ---------- */
export const HOTKEYS: Record<string, string> = {
	"helium-translator-hotkey-toggle": "shortcutsTab.lblTrToggle",
	"helium-translator-hotkey-ar-to-en": "shortcutsTab.lblTrArToEn",
	"helium-translator-hotkey-any-to-ar": "shortcutsTab.lblTrAnyToAr",
	"helium-translator-hotkey-screen": "shortcutsTab.lblTrScreen",
	"helium-translator-hotkey-fullpage": "shortcutsTab.lblTrFullpage",
	"helium-voice-hotkey": "shortcutsTab.lblVoiceMain"
};

/* ---------- Search ---------- */
/** Words people actually type. */
const WORDS: Record<string, string> = {
	"mouse-compass": "workspace wheel launcher shortcut مساحة عمل عجلة اختصارات برامج",
	tasks: "google notion todo client id جوجل نوشن",
	"mouse-converter":
		"convert format preset pack ffmpeg libreoffice pandoc calibre whisper watch folder history donut تحويل صيغة صيغ حزمة حزم مراقبة مجلد سجل دائرة شرائح جودة",
	appearance: "dark light theme color font size داكن فاتح ليلي ثيم لون الوان خط حجم",
	dock: "taskbar start شريط المهام ابدأ دوك",
	notch: "island topbar الجزيرة الشريط العلوي نوتش",
	"notch-prayer": "azan athan adhan اذان صلاة قبلة",
	"notch-clipboard": "copy paste history نسخ لصق",
	overlays: "volume brightness hud صوت سطوع",
	"notch-vortex": "youtube video يوتيوب تنزيل فيديو",
	translator: "ocr translate ترجمة",
	ai: "voice dictation gemini chat صوت املاء محادثة",
	shortcuts: "hotkey keyboard keys كيبورد اختصار",
	automations: "rule trigger schedule webhook action قاعدة قواعد جدولة تلقائي محفز",
	general: "language startup arabic لغة عربي تشغيل بدء",
	about: "update backup export import تحديث نسخ احتياطي تصدير"
};
const norm = (s: string) =>
	s
		.toLowerCase()
		.replace(/[\u064B-\u0652\u0640]/g, "")
		.replace(/[أإآ]/g, "ا")
		.replace(/ة/g, "ه")
		.replace(/ى/g, "ي");

export interface Hit {
	page: Page;
	row?: Row;
}
export function search(e: Env, both: (text: Text) => string, query: string): Hit[] {
	const words = norm(query).split(/\s+/).filter(Boolean);
	const matches = (text: string) => {
		const n = norm(text);
		return words.every((word) => n.includes(word));
	};
	const all = Object.values(BYID);
	const pages: Hit[] = all
		.filter((p) => matches(`${both(p.t)} ${WORDS[p.id] ?? ""}`))
		.map((page) => ({ page }));
	const rows: Hit[] = all.flatMap((page) =>
		rowsOf(page)
			.filter(
				(r) =>
					visible(e, r) &&
					!r.conf &&
					matches(`${both(r.l)} ${labelOf(e, r)} ${r.raw ? "" : descOf(e, r)}`)
			)
			.map((row) => ({ page, row }))
	);
	return [...pages, ...rows].slice(0, 12);
}

/* ---------- One line about each feature ---------- */
export function summaryOf({ L, sv }: Env, id: string): string {
	const text = (key: string) => String(sv(key));
	switch (id) {
		case "notch-recording":
			return `${L(`notch.recMode${cap(text("screen-rec-mode"))}`)} · ${text("screen-rec-fps")} FPS`;
		case "notch-prayer":
			return L(`notch.calcMethods.${text("prayer-method")}`);
		case "notch-media":
			return L(`notch.layout${cap(text("media-layout"))}`);
		case "notch-notifications":
			return L(sv("notifications-silent") ? "notch.silentMode" : "notch.showInNotch");
		case "notch-clipboard":
			return `${L("notch.clipboardMaxItems")}: ${text("clipboard-max-items")}`;
		case "notch-vortex":
			return L(`vortexSettings.type${cap(text("vortex-default-type"))}`);
		case "notch-calendar":
			return L("notch.calendarTimerDesc");
		case "notch-shelf":
			return L(`notch.onlineShareProvider${cap(text("share-provider"))}`);
		default:
			return "";
	}
}
