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
		id: "gen-app-rules",
		tab: "general",
		titleEn: "App Exceptions (Disable per App)",
		titleAr: "استثناءات البرامج (تعطيل خصائص لكل برنامج)",
		keywords: "autocad acad fullscreen app rules exclude disable notch dock overlays mouse"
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
		tab: "notch-general",
		titleEn: "Notch Mode, Display & Widgets",
		titleAr: "إعدادات النوتش العامة والشاشة والويدجتس",
		keywords: "notch mode smart work peek fixed display floating wings widgets"
	},
	{
		id: "notch-palette",
		tab: "notch-general",
		titleEn: "Command Palette (Alt+Space)",
		titleAr: "لوحة الأوامر السريعة (Alt+Space)",
		keywords: "command palette alt+space launcher calculator color picker"
	},
	{
		id: "notch-recording",
		tab: "notch-recording",
		titleEn: "Screen Recording & AI Meeting Notes",
		titleAr: "تسجيل الشاشة وملاحظات الاجتماعات",
		keywords: "screen recorder video fps audio mic meeting ai vision notes"
	},
	{
		id: "notch-prayer",
		tab: "notch-prayer",
		titleEn: "Prayer Times & Athan",
		titleAr: "مواقيت الصلاة والأذان",
		keywords: "prayer athan qibla location method fajr asr maghrib"
	},
	{
		id: "notch-timer",
		tab: "notch-general",
		titleEn: "Calendar, Timer & Auto DND",
		titleAr: "التقويم والمؤقت وعدم الإزعاج التلقائي",
		keywords: "calendar timer pomodoro focus dnd silent sound"
	},
	{
		id: "notch-media",
		tab: "notch-media",
		titleEn: "Media & Music Mode",
		titleAr: "الوسائط والموسيقى",
		keywords: "media music visualizer compact glow ambience"
	},
	{
		id: "notch-notifications",
		tab: "notch-notifications",
		titleEn: "Notch Notifications",
		titleAr: "إشعارات النوتش",
		keywords: "notifications silent banner test toast"
	},
	{
		id: "notch-weather",
		tab: "notch-general",
		titleEn: "Weather & City",
		titleAr: "الطقس والمدينة",
		keywords: "weather temperature celsius fahrenheit city"
	},
	{
		id: "notch-clipboard",
		tab: "notch-clipboard",
		titleEn: "Clipboard History",
		titleAr: "سجل الحافظة",
		keywords: "clipboard history images passwords clear"
	},
	{
		id: "notch-shelf",
		tab: "notch-general",
		titleEn: "Shelf & Online Share",
		titleAr: "الرف والمشاركة السريعة",
		keywords: "shelf persist online share tunnel temp custom"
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
		titleEn: "Helium AI Chat & Screen Vision",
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
		titleEn: "Local Automations & Rules",
		titleAr: "الأتمتة المحلية والقواعد",
		keywords: "automations rules presets pomodoro low battery night light schedule volume brightness dnd"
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
		titleEn: "About Helium & Updates",
		titleAr: "حول Helium والتحديثات",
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
