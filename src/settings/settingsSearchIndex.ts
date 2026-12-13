import type { SettingsTab } from "./types";

export interface SettingsSearchEntry {
	id: string;
	tab: SettingsTab;
	titleEn: string;
	titleAr: string;
	keywords: string;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
	{
		id: "gen-lang",
		tab: "general",
		titleEn: "Language & Region",
		titleAr: "اللغة والمنطقة",
		keywords: "language english arabic ar en time format 24h"
	},
	{
		id: "gen-startup",
		tab: "general",
		titleEn: "Autostart & Power",
		titleAr: "بدء التشغيل والطاقة",
		keywords: "autostart startup battery threshold update restart quit reset"
	},
	{
		id: "gen-backup",
		tab: "general",
		titleEn: "Backup, Export & Import",
		titleAr: "النسخ الاحتياطي والتصدير والاستيراد",
		keywords: "export import backup diagnostics"
	},
	{
		id: "app-theme",
		tab: "appearance",
		titleEn: "Theme, Accent & Scale",
		titleAr: "المظهر واللون والحجم",
		keywords: "theme dark light mode accent color scale corners"
	},
	{
		id: "notch-mode",
		tab: "notch",
		titleEn: "Notch Mode & Display",
		titleAr: "وضع النوتش والشاشة",
		keywords: "notch mode smart work peek fixed display floating wings"
	},
	{
		id: "notch-palette",
		tab: "notch",
		titleEn: "Command Palette (Alt+Space)",
		titleAr: "لوحة الأوامر السريعة (Alt+Space)",
		keywords: "command palette alt+space launcher calculator color picker"
	},
	{
		id: "notch-timer",
		tab: "notch",
		titleEn: "Calendar, Timer & Auto DND",
		titleAr: "التقويم والمؤقت وعدم الإزعاج التلقائي",
		keywords: "calendar timer pomodoro focus dnd silent sound"
	},
	{
		id: "notch-features",
		tab: "notch",
		titleEn: "Shelf, Clipboard, Weather & Prayer",
		titleAr: "الرف والحافظة والطقس ومواقيت الصلاة",
		keywords: "shelf clipboard weather prayer athan media visualizer"
	},
	{
		id: "dock-mode",
		tab: "dock",
		titleEn: "Dock Mode, Position & Work Mode",
		titleAr: "وضع الدوك والموضع ووضع العمل",
		keywords: "dock fixed smart work peek ctrl position bottom left right floating adaptive"
	},
	{
		id: "dock-actions",
		tab: "dock",
		titleEn: "Window Actions, Snap Layouts & Wings",
		titleAr: "إجراءات النوافذ وتقسيمها والأجنحة",
		keywords: "snap layout tiling preview pin display wings tray audio output"
	},
	{
		id: "tasks-sync",
		tab: "tasks",
		titleEn: "Tasks & Notes (Google / Notion)",
		titleAr: "المهام والملاحظات (Google / Notion)",
		keywords: "tasks notes google notion sync"
	},
	{
		id: "ai-chat",
		tab: "ai",
		titleEn: "Zenith AI Chat & Screen Vision",
		titleAr: "محادثة الذكاء الاصطناعي وتحليل الشاشة",
		keywords: "ai chat gemini openai groq screen capture vision"
	},
	{
		id: "ai-voice",
		tab: "ai",
		titleEn: "Voice Typing & Hotkeys",
		titleAr: "الكتابة الصوتية والاختصارات",
		keywords: "voice dictation microphone hotkey whisper groq"
	},
	{
		id: "auto-workflows",
		tab: "automations",
		titleEn: "Automations, n8n & Telegram",
		titleAr: "الأتمتة و n8n وتيليجرام",
		keywords: "automations n8n telegram webhook pomodoro low battery event trigger"
	},
	{
		id: "ov-huds",
		tab: "overlays",
		titleEn: "Side HUDs (Volume, Brightness, Mic, Night Light)",
		titleAr: "الأشرطة الجانبية (الصوت، السطوع، الميكروفون، الوضع الليلي)",
		keywords: "overlay hud volume brightness mic warmth keyboard work mode"
	},
	{
		id: "ov-excluded",
		tab: "overlays",
		titleEn: "Excluded Apps",
		titleAr: "استثناء التطبيقات",
		keywords: "excluded apps fullscreen hide suppress game exe"
	},
	{
		id: "mouse-radial",
		tab: "mouse-compass",
		titleEn: "Mouse Radial Menu",
		titleAr: "القائمة الدائرية للماوس",
		keywords: "mouse radial compass wheel button trigger"
	},
	{
		id: "mouse-conv",
		tab: "mouse-converter",
		titleEn: "File Converter",
		titleAr: "محول الملفات",
		keywords: "converter pdf image audio video drag trigger explorer"
	},
	{
		id: "tr-global",
		tab: "translator",
		titleEn: "Global Translator, OCR & Hotkeys",
		titleAr: "المترجم الشامل والتعرف على النص والاختصارات",
		keywords: "translator ocr screen translate hotkey local runtime"
	},
	{
		id: "shortcuts-hub",
		tab: "shortcuts",
		titleEn: "Global Shortcuts & Conflict Hub",
		titleAr: "مركز الاختصارات وكشف التعارضات",
		keywords: "shortcuts hotkeys conflict duplicate keybind"
	},
	{
		id: "about-info",
		tab: "about",
		titleEn: "About Zenith & Updates",
		titleAr: "حول Zenith والتحديثات",
		keywords: "about version update check license"
	}
];

export function searchSettingsIndex(query: string): SettingsSearchEntry[] {
	const q = query.trim().toLowerCase();
	if (!q) return [];
	return SETTINGS_SEARCH_INDEX.filter(
		(entry) =>
			entry.titleEn.toLowerCase().includes(q) ||
			entry.titleAr.toLowerCase().includes(q) ||
			entry.keywords.toLowerCase().includes(q)
	);
}
