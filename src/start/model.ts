import { evaluateMath } from "../notch/utils/safeCalc";
import type { AppLanguage } from "../i18n";

export type Text = readonly [en: string, ar: string];

export interface StartApp {
	name: string;
	path: string;
}

export interface Workspace {
	id: string;
	/** App paths, `g:<id>` for the user's groups, `c:<id>` for categories. */
	pins: string[];
	open: string[];
}

export interface AppGroup {
	id: number;
	name: string;
	apps: string[];
}

export interface StartStore {
	workspaces: Workspace[];
	groups: AppGroup[];
}

export interface RecentFile {
	name: string;
	path: string;
	modified: number;
	icon: string | null;
	app: string | null;
}

/* ---------- Names ---------- */

/** Arabic names of common programs, by their exact English name. */
const ARABIC_NAMES: Record<string, string> = {
	whatsapp: "واتساب",
	telegram: "تيليجرام",
	"telegram desktop": "تيليجرام",
	discord: "ديسكورد",
	notepad: "المفكرة",
	calculator: "الحاسبة",
	"sticky notes": "الملاحظات اللاصقة",
	whiteboard: "السبورة",
	"microsoft whiteboard": "السبورة",
	"command prompt": "موجه الأوامر",
	clock: "الساعة",
	"file explorer": "مستكشف الملفات",
	"google chrome": "كروم",
	"google drive": "جوجل درايف",
	helium: "هيليوم",
	"microsoft store": "متجر مايكروسوفت",
	paint: "الرسام",
	photos: "الصور",
	settings: "الإعدادات",
	"snipping tool": "أداة القص",
	"task manager": "إدارة المهام",
	terminal: "الطرفية",
	camera: "الكاميرا",
	"control panel": "لوحة التحكم",
	"media player": "مشغل الوسائط",
	"phone link": "الربط بالهاتف",
	"sound recorder": "مسجل الصوت",
	weather: "الطقس",
	news: "الأخبار",
	magnifier: "المكبر",
	narrator: "الراوي",
	"on-screen keyboard": "لوحة المفاتيح على الشاشة",
	"character map": "خريطة الأحرف",
	"windows security": "أمان ويندوز",
	"registry editor": "محرر السجل",
	"remote desktop connection": "الاتصال بسطح المكتب البعيد",
	run: "تشغيل"
};

/** Words people also search a program by. */
const EXTRA_WORDS: readonly (readonly [RegExp, string])[] = [
	[/chrome|edge|brave|firefox|\bzen\b|opera|vivaldi/i, "browser internet متصفح انترنت"],
	[/autocad/i, "dwg cad اوتوكاد رسم"],
	[/civil 3d/i, "autodesk cad سيفيل هندسة"],
	[/calculator/i, "calc الة"],
	[/visual studio code/i, "vscode code"],
	[/command prompt/i, "cmd"],
	[/obs studio/i, "record تسجيل"],
	[/illustrator|photoshop/i, "adobe تصميم"],
	[/capcut|clipchamp|premiere|resolve/i, "video montage مونتاج فيديو"],
	[/vlc|media player/i, "video music فيديو موسيقى"],
	[/snipping/i, "screenshot لقطة شاشة"],
	[/outlook|thunderbird/i, "mail email بريد"],
	[/zoom/i, "meeting زووم اجتماع"],
	[/teams/i, "meeting تيمز اجتماع"],
	[/pgadmin/i, "postgres database قاعدة بيانات"],
	[/\bword\b/i, "document وورد مستند"],
	[/excel/i, "sheet اكسل جدول"],
	[/clock/i, "alarm timer منبه"],
	[/to do/i, "tasks مهام"]
];

export const arabicName = (name: string): string | undefined =>
	ARABIC_NAMES[name.trim().toLowerCase()];

export const displayName = (app: StartApp, lang: AppLanguage): string =>
	(lang === "ar" && arabicName(app.name)) || app.name;

/* ---------- Categories: every program is in exactly one ---------- */

export const CATEGORIES: readonly { id: string; name: Text; match: RegExp }[] = [
	{
		id: "ai",
		name: ["AI", "ذكاء اصطناعي"],
		match: /^(claude|chatgpt|gemini|copilot|perplexity|grok|ollama|lm studio)\b/i
	},
	{
		id: "web",
		name: ["Browsers", "متصفحات"],
		match: /\b(chrome|microsoft edge|brave|firefox|opera|vivaldi|arc|zen|tor browser)\b/i
	},
	{
		id: "chat",
		name: ["Communication", "تواصل"],
		match:
			/whatsapp|telegram|discord|\bzoom\b|teams|outlook|thunderbird|slack|skype|signal|messenger|phone link/i
	},
	{
		id: "eng",
		name: ["Engineering", "هندسة"],
		match:
			/autocad|autodesk|civil 3d|revit|sketchup|solidworks|\betabs\b|\bsap ?2000\b|\bsafe\b|navisworks|arcgis|qgis|matlab|primavera|\brhino\b|fusion|cadcraft|gridcraft|archicad|tekla|lumion|subassembly|data shortcuts editor|batch standards|reference manager/i
	},
	{
		id: "dev",
		name: ["Development", "تطوير"],
		match:
			/visual studio|vscode|\bcode\b|\bgit\b|github|cursor|antigravity|android studio|\bzed\b|zcode|opencode|warp|terminal|powershell|command prompt|docker|pgadmin|postgres|sql shell|\bsql\b|xampp|laragon|python|\bidle\b|node\.js|postman|insomnia|intellij|pycharm|webstorm|\brider\b|\bwsl\b|inno setup|dev home|sublime|notepad\+\+/i
	},
	{
		id: "media",
		name: ["Design and media", "تصميم ووسائط"],
		match:
			/illustrator|photoshop|premiere|after effects|lightroom|figma|canva|capcut|obs studio|photos|clipchamp|paint|\bvlc\b|media player|camera|sound recorder|spotify|blender|davinci|audacity|vectorcraft|open design|artcraft|gimp|inkscape|lively wallpaper|snipping/i
	},
	{
		id: "work",
		name: ["Productivity", "إنتاجية"],
		match:
			/notion|obsidian|notepad|sticky notes|calculator|\bpdf|acrobat|google drive|onedrive|dropbox|^(microsoft )?to do|whiteboard|clock|weather|\bword\b|excel|powerpoint|onenote|^(microsoft )?access$|calendar|evernote|todoist|power automate|libreoffice/i
	},
	{
		id: "sys",
		name: ["System tools", "أدوات النظام"],
		match:
			/^(settings|file explorer|run|services|helium|yasb)$|task manager|microsoft store|control panel|winrar|7-zip|vmware|virtualbox|hyper-v|windows |system |registry|disk|drives|monitor|event viewer|firewall|computer management|component services|security|odbc|iscsi|scheduler|print management|remote desktop|rustdesk|anydesk|teamviewer|quick assist|character map|magnifier|narrator|on-screen|voice access|live captions|recorder|recovery|nvidia|intel|\bdell\b|vpn|get help|feedback hub|lmtools|network editor|gpuview/i
	},
	{ id: "other", name: ["Other", "أخرى"], match: /./ }
];

export const categoryOf = (name: string): string =>
	CATEGORIES.find((c) => c.match.test(name))?.id ?? "other";

/* ---------- Workspaces ---------- */

export const WORKSPACE_NAMES: Record<string, Text> = {
	main: ["Main", "الرئيسية"],
	eng: ["Engineering", "هندسة"],
	code: ["Code", "برمجة"],
	media: ["Content", "محتوى"]
};

const SEEDS: readonly { id: string; open: number; want: readonly RegExp[] }[] = [
	{
		id: "main",
		open: 0,
		want: [
			/^whatsapp/i,
			/^telegram/i,
			/^notepad$/i,
			/^calculator$/i,
			/^file explorer$/i,
			/^settings$/i,
			/^sticky notes$/i,
			/^photos$/i,
			/^microsoft store$/i
		]
	},
	{
		id: "eng",
		open: 3,
		want: [
			/^autocad \d+/i,
			/^civil 3d.*metric/i,
			/^civil 3d/i,
			/^revit/i,
			/^sketchup/i,
			/^pdfgear$|acrobat/i,
			/^calculator$/i,
			/^google drive$|^onedrive$/i,
			/^excel$/i,
			/^file explorer$/i
		]
	},
	{
		id: "code",
		open: 3,
		want: [
			/^visual studio code$/i,
			/^terminal$/i,
			/^github desktop$/i,
			/^cursor$/i,
			/^antigravity$/i,
			/^zed$/i,
			/^android studio$/i,
			/^docker desktop$/i,
			/^pgadmin/i,
			/^git bash$/i,
			/^claude$/i
		]
	},
	{
		id: "media",
		open: 3,
		want: [
			/illustrator/i,
			/photoshop/i,
			/^capcut$/i,
			/^obs studio/i,
			/^photos$/i,
			/^snipping tool$/i,
			/^vlc media player$/i,
			/^figma$/i,
			/^microsoft clipchamp$/i
		]
	}
];

/** The first set of pins: the dock's apps in Main, and what fits each other tab. */
export function seedStore(apps: StartApp[], dockNames: string[]): StartStore {
	const find = (re: RegExp) => apps.find((a) => re.test(a.name))?.path;
	const fromDock = dockNames
		.map((n) => apps.find((a) => a.name.toLowerCase() === n.trim().toLowerCase())?.path)
		.filter((p): p is string => !!p);
	return {
		groups: [],
		workspaces: SEEDS.map(({ id, open, want }) => {
			const wanted = want.map(find).filter((p): p is string => !!p);
			const pins = [...new Set(id === "main" ? [...fromDock, ...wanted] : wanted)].slice(0, 11);
			return { id, pins, open: pins.length > 1 ? pins.slice(0, open) : [] };
		})
	};
}

const RECENT_TYPES: Record<string, RegExp> = {
	eng: /\.(dwg|dxf|dwt|dgn|rvt|rfa|ifc|skp|pdf|xlsx?|csv|docx?)$/i,
	code: /\.(tsx?|jsx?|mjs|rs|py|css|scss|html?|json|toml|ya?ml|md|sql|cs|cpp|c|h|java|kt|go|php|rb|sh|ps1|xml|ipynb|dart|swift|vue|svelte)$/i,
	media: /\.(ai|psd|eps|svg|png|jpe?g|webp|gif|bmp|mp4|mov|mkv|avi|webm|mp3|wav|m4a|prproj|aep)$/i
};

export const recentFor = (files: RecentFile[], workspace: string): RecentFile[] => {
	const types = RECENT_TYPES[workspace];
	return types ? files.filter((f) => types.test(f.name)) : files;
};

/** Windows names the program behind a file type; "Photos" also opens for "Microsoft Photos". */
export function filesOf(app: StartApp, files: RecentFile[]): RecentFile[] {
	const name = norm(app.name);
	// "AutoCAD DWG Launcher" opens the files of "AutoCAD 2026".
	const brand = (n: string) =>
		/^(microsoft|windows|google|adobe|visual)\b/.test(n) ? "" : (/^[a-z]{6,}/.exec(n)?.[0] ?? "");
	return files.filter((f) => {
		const other = norm(f.app ?? "");
		return (
			!!other &&
			(other === name ||
				(!!brand(name) && brand(name) === brand(other)) ||
				(name.length > 3 && other.startsWith(name)) ||
				(other.length > 3 && name.startsWith(other)))
		);
	});
}

export function reorder(pins: string[], from: string, to: string): string[] {
	const target = pins.indexOf(to);
	if (from === to || target < 0 || !pins.includes(from)) return pins;
	const next = pins.filter((p) => p !== from);
	next.splice(target, 0, from);
	return next;
}

/* ---------- Search ---------- */

export const norm = (s: string): string =>
	s
		.toLowerCase()
		.replace(/[\u064B-\u0652\u0640]/g, "")
		.replace(/[أإآ]/g, "ا")
		.replace(/ة/g, "ه")
		.replace(/ى/g, "ي")
		.trim();

const AR_TO_EN: Record<string, string> = {};
[..."ضصثقفغعهخحشسيبلاتنمئءؤرىةوزظ"].forEach((c, i) => {
	AR_TO_EN[c] = "qwertyuiopasdfghjklzxcvnm,./"[i];
});
const EN_TO_AR: Record<string, string> = {
	...Object.fromEntries(Object.entries(AR_TO_EN).map(([ar, en]) => [en, ar])),
	b: "لا"
};

/** The same keys on the other keyboard layout: "ىخفثحشي" is "notepad". */
export const flipLayout = (s: string): string =>
	/[\u0600-\u06FF]/.test(s)
		? s.replace(/لا/g, "b").replace(/./g, (c) => AR_TO_EN[c] ?? c)
		: s.toLowerCase().replace(/./g, (c) => EN_TO_AR[c] ?? c);

/** How well a normalised query fits: 4 starts the name, 3 a word, 2 inside, 1 a related word. */
export function score(q: string, names: readonly (string | undefined)[], extra = ""): number {
	let best = 0;
	for (const raw of names) {
		const name = norm(raw ?? "");
		if (!name) continue;
		const s = name.startsWith(q)
			? 4
			: name.split(/\s+/).some((w) => w.startsWith(q) || w.replace(/^ال/, "").startsWith(q))
				? 3
				: q.length > 1 && name.includes(q)
					? 2
					: 0;
		best = Math.max(best, s);
	}
	if (best) return best;
	return norm(extra)
		.split(" ")
		.some((w) => w && w.startsWith(q))
		? 1
		: 0;
}

export const scoreApp = (q: string, app: StartApp): number =>
	score(
		q,
		[app.name, arabicName(app.name)],
		EXTRA_WORDS.filter(([re]) => re.test(app.name))
			.map(([, words]) => words)
			.join(" ")
	);

/** Accepts Arabic digits too. Needs two numbers, so a name like "7-zip" is not a sum. */
export function calculate(raw: string): string | null {
	const q = raw.replace(/^=/, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
	return /\d[\s)]*[-+*/×÷^%][\s(+-]*[\d.]/.test(q) ? evaluateMath(q) : null;
}

/** "Today, 5:12 PM", "Yesterday", "3 days ago", then the date. */
export function whenText(ms: number, lang: AppLanguage, now = Date.now()): string {
	const locale = lang === "ar" ? "ar-EG-u-nu-latn" : "en-US";
	const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
	const days = Math.round((midnight(now) - midnight(ms)) / 86_400_000);
	const words = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
		-Math.max(days, 0),
		"day"
	);
	const label = words.charAt(0).toUpperCase() + words.slice(1);
	if (days <= 1) {
		const time = new Date(ms).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
		return `${label}${lang === "ar" ? "، " : ", "}${time}`;
	}
	return days < 7
		? label
		: new Date(ms).toLocaleDateString(locale, { day: "numeric", month: "long" });
}
