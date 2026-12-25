import type { ReactNode } from "react";
import { RADIAL_SOUNDS } from "../../radial/radialSound";
import { Backups, UpdateRow } from "./About";
import {
	AppRules,
	Chips,
	HoverColors,
	Modes,
	OutputFolder,
	Sides,
	StartIcons,
	Themes
} from "./controls";
import { AutomationLog, AutomationRules, AutomationTemplates } from "./Automations";
import { Packs, Presets, QuickConvert, RecentConversions, Slices, WatchFolders } from "./Converter";
import { cap, type Env, type Text } from "./core";
import { LocalModel } from "./LocalModel";
import { AiCheck, VoiceCheck, VoiceModel } from "./Speech";
import { RadialShortcuts } from "./Radial";
import type { Value } from "./model";
import { MeetingRow, RecorderBox, RecorderTarget } from "./Recorder";

/* Every page, tab, row and its order, as agreed in design/settings-redesign/index.html. */

export type ActionId =
	| "restart"
	| "reset"
	| "quit"
	| "recFolder"
	| "testAthan"
	| "testNotification"
	| "clearClipboard"
	| "vortexFolder"
	| "googleSignIn"
	| "export"
	| "import"
	| "resetHooks"
	| "copyReport";

type When = (e: Env) => boolean;
export interface Row {
	type:
		| "toggle"
		| "select"
		| "seg"
		| "range"
		| "step"
		| "color"
		| "hotkey"
		| "text"
		| "button"
		| "custom";
	l: Text;
	/** The settings.json key the row edits. */
	k: string;
	/** Description; the label's own "…Desc" text when missing. */
	d?: Text | ((e: Env) => Text);
	/** Argument of a description that shows a value. */
	darg?: unknown;
	dv?: (v: number) => number;
	when?: When;
	opts: [string, Text][];
	/** Key of the left/right choice next to a switch. */
	side?: string;
	/** Key the reset button acts on when the control is custom. */
	ck?: string;
	stack?: boolean;
	/** The control draws its whole row itself. */
	raw?: boolean;
	/** The label repeats the value in brackets; leave that out. */
	lv?: boolean;
	/** Shown on the shortcuts page: only clashes are described. */
	conf?: boolean;
	pw?: boolean;
	/** Several lines of text. */
	area?: boolean;
	ph: Text | ((e: Env) => Text);
	min: number;
	max: number;
	step: number;
	fmt: (v: number) => string;
	btn: Text;
	act?: ActionId;
	dng?: boolean;
	pri?: boolean;
	render?: () => ReactNode;
}
export type Group = [title: Text, ...rows: Row[]];
export interface Page {
	id: string;
	icon: string;
	t: string;
	/** Key of the page's own on/off switch. */
	m?: string;
	lead?: Text;
	g?: Group[];
	kids?: Page[];
	parent?: Page;
}

type More = Partial<Row>;
const row = (type: Row["type"], l: Text, k: string, o: More = {}): Row => ({
	type,
	l,
	k,
	opts: [],
	ph: "",
	min: 0,
	max: 0,
	step: 1,
	fmt: String,
	btn: "",
	...o
});
type Opts = (string | Text)[][];
const T = (l: Text, k: string, o?: More) => row("toggle", l, k, o);
const O = (l: Text, k: string, opts: Opts, o?: More) =>
	row("select", l, k, { opts: opts as Row["opts"], ...o });
const G = (l: Text, k: string, opts: Opts, o?: More) =>
	row("seg", l, k, { opts: opts as Row["opts"], ...o });
const R = (l: Text, k: string, min: number, max: number, step: number, fmt: Row["fmt"], o?: More) =>
	row("range", l, k, { min, max, step, fmt, ...o });
const H = (l: Text, k: string, o?: More) => row("hotkey", l, k, o);
const X = (l: Text, k: string, ph: Row["ph"], o?: More) => row("text", l, k, { ph, ...o });
const B = (l: Text, btn: Text, act: ActionId, o?: More) => row("button", l, "", { btn, act, ...o });
const C = (l: Text, render: () => ReactNode, o?: More) => row("custom", l, "", { render, ...o });

const on =
	(k: string): When =>
	(e) =>
		Boolean(e.s[k]);
const is =
	(k: string, v: Value): When =>
	(e) =>
		e.s[k] === v;
const both =
	(...f: When[]): When =>
	(e) =>
		f.every((g) => g(e));
const tinted: When = (e) =>
	e.s["helium-theme-mode"] === "custom" || e.s["helium-theme-mode"] === "adaptive";
const pct = (v: number) => Math.round(v * 100) + "%";
const ms = (v: number) => v + " ms";
const px = (v: number) => v + " px";
const w = (v: number) => v + "%";
const LANG: Opts = [
	["English", "translatorTab.languages.en"],
	["Arabic", "translatorTab.languages.ar"],
	["French", "translatorTab.languages.fr"]
];
const SOUNDS: Opts = RADIAL_SOUNDS.map(({ id }) => [id, `mouse.radialSounds.${id}`]);
const cloudAi = is("helium-translator-engine", "cloud");
const customAi = both(cloudAi, is("helium-translator-provider", "custom"));
const customShare = is("helium-share-provider", "custom");
const byFormat =
	(anthropic: string, gemini: string, other: string) =>
	(e: Env): string => {
		const format = e.s["helium-translator-custom-api-format"];
		return format === "anthropic" ? anthropic : format === "gemini" ? gemini : other;
	};
const nOn = on("helium-notch-enabled");
const dOn = on("helium-dock-enabled");
const mOn = on("helium-mouse-radial-enabled");
const tOn = on("helium-translator-enabled");

const PAGES: Page[] = [
	{
		id: "general",
		icon: "settings",
		t: "settingsWindow.tabs.general",
		g: [
			[
				"general.systemGroup",
				G(
					"general.languageLabel",
					"helium-language",
					[
						["en", "general.langEnglish"],
						["ar", "general.langArabic"]
					],
					{ d: "general.languageDesc" }
				),
				T("general.launchAtLogin", "helium-autostart"),
				T("general.updateIndicator", "helium-show-update-indicator"),
				T("general.timeFormat24h", "helium-time-format-24h"),
				H("general.openSettingsHotkey", "helium-translator-hotkey-toggle"),
				R("general.lowBatteryAlert", "helium-low-battery-threshold", 5, 50, 5, w)
			],
			[
				"general.appRulesGroup",
				C("general.appRulesTitle", () => <AppRules />, { d: "general.appRulesDesc", stack: true })
			],
			[
				"general.appGroup",
				B("general.restartHelium", "general.restartHelium", "restart"),
				B("general.resetToDefaults", "general.resetConfirmOk", "reset", { dng: true }),
				B("general.quitHelium", "general.quitHelium", "quit", { dng: true })
			]
		]
	},
	{
		id: "appearance",
		icon: "palette",
		t: "settingsWindow.tabs.appearance",
		g: [
			[
				"appearance.themeGroup",
				C("appearance.themeMode", () => <Themes />, {
					d: "appearance.themeModeDesc",
					stack: true,
					ck: "helium-theme-mode"
				}),
				row("color", "appearance.customColor", "helium-theme-color", {
					when: is("helium-theme-mode", "custom")
				}),
				R("appearance.backgroundOpacity", "helium-theme-opacity", 0.1, 1, 0.05, pct, {
					dv: (v) => Math.round(v * 100)
				}),
				R("appearance.colorSaturation", "helium-theme-saturation", 0, 1, 0.02, pct, {
					dv: (v) => Math.round(v * 100),
					when: tinted
				}),
				R("appearance.backgroundBrightness", "helium-theme-brightness", 0, 1, 0.02, pct, {
					dv: (v) => Math.round(v * 100),
					when: tinted
				})
			],
			[
				"appearance.displayGroup",
				T("appearance.screenCorners", "helium-corners-enabled"),
				T("appearance.floatingNotch", "helium-notch-floating"),
				row("step", "appearance.uiScale", "helium-scale", {
					min: 0.8,
					max: 1.3,
					step: 0.1,
					fmt: pct,
					dv: (v) => Math.round(v * 100)
				})
			]
		]
	},
	{
		id: "notch",
		m: "helium-notch-enabled",
		icon: "panel-top",
		t: "settingsWindow.tabs.notch",
		g: [
			[
				{ en: "Behavior", ar: "السلوك" },
				T("notch.enableNotch", "helium-notch-enabled"),
				C("notch.notchBehavior", () => <Modes w="notch" />, {
					d: "notch.notchBehaviorDesc",
					stack: true,
					when: nOn,
					ck: "helium-notch-mode"
				}),
				R("notch.peekDelay", "helium-notch-edge-delay", 0, 1000, 50, ms, {
					d: "notch.peekDelayMs",
					when: both(nOn, is("helium-notch-mode", "peek"))
				}),
				C("notch.notchPosition", () => <Sides w="notch" sides={["left", "center", "right"]} />, {
					when: nOn,
					ck: "helium-notch-position"
				}),
				O(
					"notch.display",
					"helium-notch-display",
					[
						["primary", "notch.primaryDisplay"],
						["all", "notch.allDisplays"]
					],
					{ d: "notch.displayMultiDesc", when: nOn }
				),
				T("notch.fixedWings", "helium-notch-fixed-wings", {
					when: both(nOn, is("helium-notch-mode", "fixed"))
				}),
				T("notch.wingActiveApp", "helium-notch-wing-active-app", {
					when: both(nOn, is("helium-notch-mode", "fixed"), on("helium-notch-fixed-wings"))
				}),
				T("notch.wingStatus", "helium-notch-wing-status", {
					when: both(nOn, is("helium-notch-mode", "fixed"), on("helium-notch-fixed-wings"))
				}),
				O(
					"notch.navBarPosition",
					"helium-notch-nav-position",
					[
						["integrated", "notch.navIntegrated"],
						["right", "notch.navRight"],
						["left", "notch.navLeft"],
						["off", "notch.navOff"]
					],
					{ when: nOn }
				),
				T("notch.rememberLastPanel", "helium-notch-remember-panel", { when: nOn }),
				O(
					"notch.defaultPanel",
					"helium-notch-default-panel",
					[
						["calendar", "Calendar"],
						["command-center", "CommandCenter"],
						["prayer", "Prayer"],
						["tasks", "Tasks"],
						["ai-chat", "AiChat"]
					].map(([v, x]) => [v, "notch.panel" + x]),
					{ when: both(nOn, (e) => !e.s["helium-notch-remember-panel"]) }
				)
			],
			[
				"notch.widgetsGroup",
				C(
					{ en: "Status widgets", ar: "عناصر الحالة" },
					() => (
						<Chips
							k="helium-status-widgets"
							ids={["cpu", "ram", "net", "battery", "weather", "disk"]}
							prefix="notch.widgetLabels."
						/>
					),
					{ d: "notch.wingStatusDesc", stack: true, when: nOn, ck: "helium-status-widgets" }
				),
				T("notch.paletteEnabled", "helium-notch-palette-enabled")
			],
			[
				"settingsWindow.tabs.appearance",
				G(
					{ en: "Background color", ar: "لون الخلفية" },
					"helium-notch-color-mode",
					[
						["theme", { en: "Same as theme", ar: "مثل المظهر" }],
						["custom", { en: "Its own color", ar: "لون خاص" }]
					],
					{ when: nOn }
				),
				row("color", { en: "Notch color", ar: "لون النوتش" }, "helium-notch-color", {
					d: { en: "Changes the notch only", ar: "يغيّر النوتش وحده" },
					when: both(nOn, is("helium-notch-color-mode", "custom"))
				}),
				R(
					{ en: "Background transparency", ar: "شفافية الخلفية" },
					"helium-notch-transparency",
					0,
					1,
					0.05,
					pct,
					{
						d: {
							en: "Open panels always keep some background, so their text stays readable",
							ar: "اللوحات المفتوحة تحتفظ بجزء من الخلفية ليبقى النص مقروءًا"
						},
						dv: (v) => Math.round(v * 100),
						when: nOn
					}
				)
			]
		],
		kids: [
			{
				id: "notch-calendar",
				icon: "calendar",
				m: "helium-calendar-enabled",
				t: "settingsWindow.tabs.notchCalendar",
				g: [
					[
						"settingsWindow.tabs.notchCalendar",
						T("notch.calendarTimer", "helium-calendar-enabled"),
						T("notch.timerSound", "helium-timer-sound-enabled", {
							when: on("helium-calendar-enabled")
						}),
						T("notch.timerAutoDnd", "helium-timer-auto-dnd", {
							when: on("helium-calendar-enabled")
						})
					]
				]
			},
			{
				id: "notch-recording",
				icon: "video",
				t: "settingsWindow.tabs.notchRecording",
				g: [
					[
						"notch.recordingGroup",
						C("notch.recPreviewTitle", () => <RecorderBox />, { raw: true }),
						G("notch.recDefaultMode", "helium-screen-rec-mode", [
							["monitor", "notch.recModeMonitor"],
							["window", "notch.recModeWindow"]
						]),
						C("notch.recSourceTarget", () => <RecorderTarget />, {
							d: "notch.recSourceTargetDesc"
						}),
						G("notch.recDefaultFps", "helium-screen-rec-fps", [
							["30", "30 FPS"],
							["60", "60 FPS"]
						]),
						T("notch.recSystemAudio", "helium-screen-rec-system-audio"),
						T("notch.recMic", "helium-screen-rec-mic"),
						B("notch.recFolder", "notch.recOpenFolder", "recFolder", { darg: null })
					],
					[
						"notch.meetingGroup",
						O("notch.meetingDefaultMode", "helium-meeting-ai-default-mode", [
							["audio_vision", "notch.meetingModeAudioVision"],
							["vision_only", "notch.meetingModeVisionOnly"],
							["audio_only", "notch.meetingModeAudioOnly"]
						]),
						O(
							"notch.meetingVisionInterval",
							"helium-meeting-ai-vision-interval",
							["8", "12", "20", "30"].map((x) => [x, x + " s"]),
							{ when: (e) => e.s["helium-meeting-ai-default-mode"] !== "audio_only" }
						),
						C("notch.meetingStatusLabel", () => <MeetingRow />, { raw: true })
					]
				]
			},
			{
				id: "notch-prayer",
				m: "helium-prayer-enabled",
				icon: "moon",
				t: "settingsWindow.tabs.notchPrayer",
				g: [
					[
						"notch.prayerGroup",
						T("notch.prayerEnable", "helium-prayer-enabled"),
						O(
							"notch.locationMode",
							"helium-prayer-location-mode",
							[
								["auto", "notch.locationAutoOpt"],
								["manual", "notch.locationManualOpt"]
							],
							{
								d: (e) =>
									"notch.locationMode" + cap(String(e.s["helium-prayer-location-mode"])) + "Desc",
								when: on("helium-prayer-enabled")
							}
						),
						X("notch.city", "helium-prayer-city", "notch.cityPlaceholder", {
							d: "notch.cityCustomDesc",
							when: both(on("helium-prayer-enabled"), is("helium-prayer-location-mode", "manual"))
						}),
						O(
							"notch.calcMethod",
							"helium-prayer-method",
							["4", "5", "3", "2", "1", "13", "8", "9", "10"].map((x) => [
								x,
								"notch.calcMethods." + x
							]),
							{ when: on("helium-prayer-enabled") }
						),
						O(
							"notch.timeOffset",
							"helium-prayer-time-offset",
							[
								["-120", "notch.offsetNeg2"],
								["-60", "notch.offsetNeg1"],
								["0", "notch.offsetZero"],
								["60", "notch.offsetPos1"],
								["120", "notch.offsetPos2"]
							],
							{ when: on("helium-prayer-enabled") }
						)
					],
					[
						"notch.athanAlert",
						O(
							"notch.athanAlert",
							"helium-prayer-alert-type",
							[
								["sound_notification", "notch.alertSoundNotification"],
								["notification_only", "notch.alertNotificationOnly"],
								["off", "notch.alertOff"]
							],
							{ when: on("helium-prayer-enabled") }
						),
						T("notch.preAlert", "helium-prayer-pre-alert", { when: on("helium-prayer-enabled") }),
						B("notch.testAthan", "notch.playAudio", "testAthan", {
							when: on("helium-prayer-enabled")
						})
					]
				]
			},
			{
				id: "notch-media",
				m: "helium-music-mode-enabled",
				icon: "music",
				t: "settingsWindow.tabs.notchMedia",
				g: [
					[
						"settingsWindow.tabs.notchMedia",
						T("notch.musicMode", "helium-music-mode-enabled"),
						T("notch.compactMode", "helium-music-compact-notch", {
							when: on("helium-music-mode-enabled")
						}),
						G(
							"notch.mediaLayout",
							"helium-media-layout",
							[
								["classic", "notch.layoutClassic"],
								["compact", "notch.layoutCompact"]
							],
							{ when: on("helium-music-mode-enabled") }
						),
						T("notch.ambientGlow", "helium-media-ambience-enabled", {
							when: on("helium-music-mode-enabled")
						}),
						T("notch.compactGlow", "helium-media-compact-glow-enabled", {
							when: on("helium-music-mode-enabled")
						})
					]
				]
			},
			{
				id: "notch-notifications",
				m: "helium-notifications-enabled",
				icon: "bell",
				t: "settingsWindow.tabs.notchNotifications",
				g: [
					[
						"notch.notificationsGroup",
						T("notch.enableNotifications", "helium-notifications-enabled"),
						T("notch.silentMode", "helium-notifications-silent", {
							when: on("helium-notifications-enabled")
						}),
						T("notch.showInNotch", "helium-notifications-notch-enabled", {
							d: (e) =>
								e.s["helium-notifications-notch-enabled"]
									? "notch.showInNotchOnDesc"
									: "notch.showInNotchOffDesc",
							when: on("helium-notifications-enabled")
						}),
						B("notch.testNotification", "notch.testNotification", "testNotification", {
							d: "notch.testNotificationNotchDesc",
							when: on("helium-notifications-enabled")
						})
					]
				]
			},
			{
				id: "notch-clipboard",
				m: "helium-clipboard-enabled",
				icon: "clipboard",
				t: "settingsWindow.tabs.notchClipboard",
				g: [
					[
						"notch.clipboardGroup",
						T("notch.clipboardHistory", "helium-clipboard-enabled"),
						O(
							"notch.clipboardMaxItems",
							"helium-clipboard-max-items",
							["20", "40", "80", "100"].map((x) => [x, x]),
							{ when: on("helium-clipboard-enabled") }
						),
						T("notch.clipboardSaveImages", "helium-clipboard-save-images", {
							when: on("helium-clipboard-enabled")
						}),
						T("notch.clipboardIgnorePasswords", "helium-clipboard-ignore-passwords", {
							when: on("helium-clipboard-enabled")
						}),
						T("notch.clipboardClearOnExit", "helium-clipboard-clear-on-exit", {
							when: on("helium-clipboard-enabled")
						}),
						B("notch.clipboardClearNow", "notch.clipboardClearNowBtn", "clearClipboard", {
							dng: true
						})
					]
				]
			},
			{
				id: "notch-shelf",
				icon: "share-2",
				t: "settingsWindow.tabs.notchShelf",
				g: [
					["notch.shelfGroup", T("notch.keepItems", "helium-shelf-persist")],
					[
						"notch.onlineShareGroup",
						O(
							"notch.onlineShareProvider",
							"helium-share-provider",
							[
								["tunnel", "notch.onlineShareProviderTunnel"],
								["temp", "notch.onlineShareProviderTemp"],
								["custom", "notch.onlineShareProviderCustom"]
							],
							{ d: (e) => "notch.onlineShare" + cap(String(e.s["helium-share-provider"])) + "Desc" }
						),
						O(
							"notch.onlineShareTempExpiry",
							"helium-share-temp-expiry",
							["1h", "12h", "24h", "72h"].map((x) => [x, x]),
							{ when: is("helium-share-provider", "temp") }
						),
						X(
							{ en: "Server link", ar: "رابط السيرفر" },
							"helium-share-custom-url",
							"https://example.com/upload",
							{
								d: {
									en: "Files and text are sent here (POST)",
									ar: "تُرسل إليه الملفات والنصوص (POST)"
								},
								when: customShare
							}
						),
						X({ en: "File field name", ar: "اسم حقل الملف" }, "helium-share-custom-field", "file", {
							d: {
								en: "The form field your server reads",
								ar: "اسم الحقل الذي يقرؤه السيرفر"
							},
							when: customShare
						}),
						X(
							{ en: "Where the link is", ar: "مكان الرابط في الرد" },
							"helium-share-custom-json-path",
							"data.url",
							{
								d: {
									en: "Path of the share link in the JSON reply",
									ar: "مسار رابط المشاركة داخل رد JSON"
								},
								when: customShare
							}
						),
						X(
							{ en: "Request headers", ar: "ترويسات الطلب" },
							"helium-share-custom-headers",
							"Authorization: Bearer ...",
							{
								d: {
									en: "Optional. One per line, for example a password your server asks for",
									ar: "اختياري. ترويسة في كل سطر، مثل كلمة مرور يطلبها السيرفر"
								},
								stack: true,
								area: true,
								when: customShare
							}
						),
						T("notch.onlineShareAutoCopy", "helium-share-auto-copy")
					]
				]
			},
			{
				id: "notch-vortex",
				m: "helium-vortex-enabled",
				icon: "download",
				t: "settingsWindow.tabs.notchVortex",
				g: [
					[
						"vortexSettings.sectionTitle",
						T("vortexSettings.enableLabel", "helium-vortex-enabled", {
							d: "vortexSettings.enableDesc"
						}),
						T("vortexSettings.autoDetectLabel", "helium-vortex-auto-detect", {
							when: on("helium-vortex-enabled"),
							d: "vortexSettings.autoDetectDesc"
						}),
						B("vortexSettings.folderLabel", "vortexSettings.browseBtn", "vortexFolder", {
							d: "vortexSettings.folderDesc"
						})
					],
					[
						"vortexSettings.defaultsTitle",
						G(
							"vortexSettings.defaultTypeLabel",
							"helium-vortex-default-type",
							[
								["video", "vortexSettings.typeVideo"],
								["audio", "vortexSettings.typeAudio"]
							],
							{ d: "vortexSettings.defaultTypeDesc" }
						),
						O(
							"vortexSettings.defaultVideoQualityLabel",
							"helium-vortex-default-video-quality",
							[
								["high", "vortexSettings.qualityBest"],
								["1080p", "1080p"],
								["720p", "720p"],
								["480p", "480p"],
								["360p", "360p"]
							],
							{
								d: "vortexSettings.defaultVideoQualityDesc",
								when: is("helium-vortex-default-type", "video")
							}
						),
						O(
							"vortexSettings.defaultAudioQualityLabel",
							"helium-vortex-default-audio-quality",
							[
								["high", "vortexSettings.audioHigh"],
								["medium", "vortexSettings.audioMedium"],
								["low", "vortexSettings.audioLow"]
							],
							{
								d: "vortexSettings.defaultAudioQualityDesc",
								when: is("helium-vortex-default-type", "audio")
							}
						),
						T("vortexSettings.autoShelfLabel", "helium-vortex-auto-shelf", {
							d: "vortexSettings.autoShelfDesc"
						})
					]
				]
			}
		]
	},
	{
		id: "dock",
		m: "helium-dock-enabled",
		icon: "panel-bottom",
		t: "settingsWindow.tabs.dock",
		g: [
			[
				"dock.behavior",
				T("dock.enableDock", "helium-dock-enabled"),
				C("dock.behavior", () => <Modes w="dock" />, {
					d: "dock.behaviorDesc",
					stack: true,
					when: dOn,
					ck: "helium-dock-mode"
				}),
				R("dock.peekDelay", "helium-dock-edge-delay", 0, 1000, 50, ms, {
					d: "dock.peekDelayMs",
					when: both(dOn, is("helium-dock-mode", "peek"))
				}),
				C("dock.position", () => <Sides w="dock" sides={["left", "bottom", "right"]} />, {
					d: "dock.positionDesc",
					when: dOn,
					ck: "helium-dock-position"
				}),
				O(
					"dock.display",
					"helium-dock-display",
					[
						["primary", "dock.primaryDisplay"],
						["all", "dock.allDisplays"]
					],
					{ d: "dock.displayMultiDesc", when: dOn }
				),
				T("dock.alwaysFullWidth", "helium-dock-full-width", {
					when: both(dOn, is("helium-dock-mode", "fixed"))
				}),
				T("dock.adaptiveMode", "helium-dock-adaptive", { when: dOn })
			],
			[
				"settingsWindow.tabs.appearance",
				R("dock.dockScale", "helium-dock-scale", 0.75, 1.5, 0.05, pct, {
					dv: (v) => Math.round(v * 100),
					when: dOn
				}),
				R("dock.dockIconSize", "helium-dock-icon-size", 24, 48, 2, px, { when: dOn }),
				O(
					{ en: "Background style", ar: "شكل الخلفية" },
					"helium-dock-style",
					[
						["glass", { en: "Glass", ar: "زجاجي" }],
						["simple", { en: "Simple", ar: "بسيط" }]
					],
					{
						d: {
							en: "Simple is one flat colour, with no blur, light edges or shine",
							ar: "البسيط لون واحد مسطّح، بدون تأثير زجاجي أو حواف بيضاء أو لمعة"
						},
						when: dOn
					}
				),
				T({ en: "Shadow", ar: "الظل" }, "helium-dock-shadow", {
					d: {
						en: "Makes the dock look raised above the screen",
						ar: "يجعل الشريط يبدو مرتفعًا عن الشاشة"
					},
					when: dOn
				}),
				T("dock.dockFloating", "helium-dock-floating", { when: dOn }),
				R("dock.dockBottomOffset", "helium-dock-bottom-offset", 0, 48, 2, px, {
					when: both(dOn, on("helium-dock-floating"))
				}),
				R(
					{ en: "Background transparency", ar: "شفافية الخلفية" },
					"helium-dock-transparency",
					0,
					1,
					0.05,
					pct,
					{
						d: {
							en: "At 100% the background disappears and only the app icons stay",
							ar: "عند 100% تختفي الخلفية تمامًا وتبقى أيقونات البرامج فقط"
						},
						dv: (v) => Math.round(v * 100),
						when: dOn
					}
				),
				T("dock.iconOnly", "helium-dock-icon-only", { when: dOn }),
				T("dock.appSeparator", "helium-dock-separator-enabled", { when: dOn }),
				T({ en: "Helium's Start menu", ar: "قائمة ابدأ من Helium" }, "helium-start-menu-enabled", {
					d: {
						en: "Opens with the Windows key and the Start button instead of Windows' own menu",
						ar: "تفتح بمفتاح ويندوز وبزر ابدأ بدلًا من قائمة ويندوز الأصلية"
					},
					when: dOn
				}),
				C("dock.startMenuIcon", () => <StartIcons />, {
					d: "dock.startMenuIconDesc",
					stack: true,
					ck: "helium-start-icon",
					when: dOn
				})
			],
			[
				{ en: "Apps", ar: "التطبيقات" },
				T("dock.showAppPreviews", "helium-dock-preview-enabled", { when: dOn }),
				T("dock.windowActions", "helium-dock-window-actions", { when: dOn }),
				T("dock.stacksEnabled", "helium-dock-stacks-enabled", { when: dOn }),
				T("dock.dragDropOpen", "helium-dock-drag-drop-open", { when: dOn }),
				T("dock.taskView", "helium-dock-task-view", { when: dOn }),
				T("dock.winNumberShortcuts", "helium-dock-win-number-enabled", { when: dOn })
			],
			[
				"dock.dockExtras",
				G(
					"dock.dockExtras",
					"helium-dock-extras-position",
					[
						["off", "dock.extrasOff"],
						["left", "dock.extrasLeft"],
						["right", "dock.extrasRight"]
					],
					{ when: dOn }
				),
				T("dock.drives", "helium-dock-extras-drives", {
					when: both(dOn, (e) => e.s["helium-dock-extras-position"] !== "off")
				}),
				T("dock.recycleBin", "helium-dock-extras-recycle-bin", {
					when: both(dOn, (e) => e.s["helium-dock-extras-position"] !== "off")
				}),
				C(
					"dock.specialFolders",
					() => (
						<Chips
							k="helium-dock-extras-folders"
							ids={["desktop", "downloads", "documents", "pictures", "music", "videos"]}
							prefix="dock.folders."
						/>
					),
					{
						d: "dock.specialFoldersDesc",
						stack: true,
						ck: "helium-dock-extras-folders",
						when: both(dOn, (e) => e.s["helium-dock-extras-position"] !== "off")
					}
				)
			],
			[
				{ en: "Status area", ar: "منطقة الحالة" },
				T({ en: "Clock", ar: "الساعة" }, "helium-dock-tray-clock", {
					d: {
						en: "After the icons. Click it to open the calendar in the notch",
						ar: "بعد الأيقونات. اضغط عليها لفتح التقويم في النوتش"
					},
					when: dOn
				}),
				T({ en: "Date under the clock", ar: "التاريخ تحت الساعة" }, "helium-dock-tray-date", {
					when: both(dOn, on("helium-dock-tray-clock"))
				}),
				T({ en: "Background apps", ar: "برامج الخلفية" }, "helium-dock-tray-apps", {
					d: {
						en: "An arrow that shows the apps running in the background",
						ar: "سهم يعرض البرامج التي تعمل في الخلفية"
					},
					when: dOn
				}),
				T({ en: "Volume", ar: "الصوت" }, "helium-dock-tray-sound", {
					d: {
						en: "Opens the slider, mute and output device. Scroll on the icon to change the volume",
						ar: "يفتح شريط الصوت والكتم وجهاز الإخراج. حرّك عجلة الماوس فوق الأيقونة لتغيير الصوت"
					},
					when: dOn
				}),
				T({ en: "Wi-Fi", ar: "واي فاي" }, "helium-dock-tray-net", {
					d: { en: "Opens the network list in the notch", ar: "يفتح قائمة الشبكات في النوتش" },
					when: both(dOn, on("helium-notch-enabled"))
				}),
				T({ en: "Battery", ar: "البطارية" }, "helium-dock-tray-battery", {
					d: {
						en: "Shown only on devices with a battery",
						ar: "تظهر فقط على الأجهزة التي بها بطارية"
					},
					when: dOn
				}),
				T({ en: "Keyboard language", ar: "لغة لوحة المفاتيح" }, "helium-dock-tray-lang", {
					d: { en: "Click it to switch the language", ar: "اضغط عليها لتبديل اللغة" },
					when: dOn
				})
			]
		]
	},
	{
		id: "overlays",
		icon: "panel-right",
		t: "settingsWindow.tabs.overlays",
		g: [
			[
				"overlays.group",
				T("overlays.workMode", "helium-overlays-work-mode"),
				O("overlays.cycleKey", "helium-overlays-cycle-key", [
					["alt", "Alt"],
					["tab", "Tab"],
					["shift", "Shift"],
					["space", "Space"],
					["off", "overlays.cycleKeyOff"]
				]),
				...["volume", "brightness", "mic", "warmth", "keyboard"].map((n) =>
					T(`overlays.${n}Hud`, `helium-${n}-overlay-enabled`, { side: `helium-${n}-overlay-side` })
				)
			]
		]
	},
	{
		id: "mouse",
		icon: "mouse-pointer",
		t: "settingsWindow.tabs.mouse",
		kids: [
			{
				id: "mouse-compass",
				m: "helium-mouse-radial-enabled",
				lead: "mouse.headerSub",
				icon: "aperture",
				t: "settingsWindow.tabs.mouseCompass",
				g: [
					[
						"mouse.subtabs.workspaces",
						C("mouse.subtabs.workspaces", () => <RadialShortcuts />, {
							raw: true,
							ck: "helium-mouse-workspaces",
							when: mOn
						})
					],
					[
						"mouse.subtabs.trigger",
						T("mouse.headerTitle", "helium-mouse-radial-enabled", {
							d: {
								en: "Open a wheel of apps and actions at the cursor",
								ar: "تفتح عجلة من التطبيقات والإجراءات عند المؤشر"
							}
						}),
						O(
							"mouse.triggerMouseButton",
							"helium-mouse-trigger-button",
							["middle", "x1", "x2", "Ctrl+middle", "Alt+middle"].map((x) => [
								x,
								"mouse.triggers." + x
							]),
							{ when: mOn }
						),
						G(
							"mouse.gestureMode",
							"helium-mouse-trigger-mode",
							[
								["hold", "mouse.holdFlickRelease"],
								["click", "mouse.clickToToggle"]
							],
							{
								stack: true,
								d: (e) =>
									e.s["helium-mouse-trigger-mode"] === "hold"
										? "mouse.holdFlickReleaseDesc"
										: "mouse.clickToToggleDesc",
								when: mOn
							}
						),
						G(
							"mouse.aimingMechanics",
							"helium-mouse-selection-mode",
							[
								["area", "mouse.directionalSector"],
								["cursor", "mouse.directTileHover"]
							],
							{
								stack: true,
								d: (e) =>
									e.s["helium-mouse-selection-mode"] === "area"
										? "mouse.directionalSectorDesc"
										: "mouse.directTileHoverDesc",
								when: mOn
							}
						),
						O(
							"mouse.spawnPosition",
							"helium-mouse-placement",
							[
								["cursor", "mouse.underMousePointer"],
								["center", "mouse.centerOfScreen"]
							],
							{ when: mOn }
						),
						T("mouse.quickLaunchKeys", "helium-mouse-number-launch", { when: mOn }),
						T("mouse.gameModeProtection", "helium-mouse-game-mode-enabled", { when: mOn })
					],
					[
						"mouse.subtabs.appearance",
						C("mouse.hoverHighlightColor", () => <HoverColors />, {
							when: mOn,
							ck: "helium-mouse-hover-color"
						}),
						R("mouse.wheelRadius", "helium-mouse-menu-radius", 90, 200, 5, px, { when: mOn }),
						T("mouse.radialSectorWedges", "helium-mouse-area-wedges", { when: mOn }),
						T("mouse.showShortcutLabels", "helium-mouse-show-labels", { when: mOn }),
						T("mouse.numberBadges", "helium-mouse-number-labels", { when: mOn })
					],
					[
						"mouse.subtabs.sound",
						T("mouse.hapticAudio", "helium-mouse-sound-enabled", { when: mOn }),
						R("mouse.masterVolume", "helium-mouse-sound-volume", 0, 100, 5, w, {
							when: both(mOn, on("helium-mouse-sound-enabled"))
						}),
						...[
							["mouse.wheelOpenVoice", "open"],
							["mouse.sliceHoverVoice", "hover"]
						].map(([l, k]) =>
							O(l, `helium-mouse-${k}-sound`, SOUNDS, {
								when: both(mOn, on("helium-mouse-sound-enabled"))
							})
						)
					]
				]
			},
			{
				id: "mouse-converter",
				m: "helium-converter-enabled",
				icon: "arrow-right-left",
				t: "settingsWindow.tabs.mouseConverter",
				g: [
					[
						"converter.subtabs.general",
						T("converter.enableConverter", "helium-converter-enabled"),
						O(
							"converter.triggerKey",
							"helium-converter-trigger-key",
							[
								["ctrl", "converter.triggerCtrl"],
								["alt", "converter.triggerAlt"],
								["shift", "converter.triggerShift"],
								["right-drag", "converter.triggerRightDrag"]
							],
							{ when: on("helium-converter-enabled") }
						),
						O(
							"converter.flipKey",
							"helium-converter-flip-key",
							[
								["trigger", "converter.flipTrigger"],
								["tab", "converter.flipTab"],
								["space", "converter.flipSpace"],
								["ctrl", "converter.flipCtrl"],
								["alt", "converter.flipAlt"],
								["shift", "converter.flipShift"],
								["right-click", "converter.flipRightClick"],
								["off", "converter.flipOff"]
							],
							{ when: on("helium-converter-enabled") }
						),
						T("converter.browserDrag", "helium-converter-browser-drag", {
							when: on("helium-converter-enabled")
						}),
						O("converter.outputMode", "helium-converter-output-mode", [
							["next-to-source", "converter.outputNextToSource"],
							["folder", "converter.outputFolder"]
						]),
						C("converter.outputFolderPath", () => <OutputFolder />, {
							k: "helium-converter-output-folder",
							when: is("helium-converter-output-mode", "folder")
						}),
						T("converter.explorerMenu", "helium-converter-explorer-menu")
					],
					[
						"converter.subtabs.donut",
						C({ en: "Donut slices", ar: "شرائح الدائرة" }, () => <Slices />, { raw: true }),
						C(
							{ en: "Presets and conversion options", ar: "الإعدادات المسبقة وخيارات التحويل" },
							() => <Presets />,
							{ raw: true }
						)
					],
					[
						"converter.subtabs.packs",
						C({ en: "Engine packs", ar: "حزم المحركات" }, () => <Packs />, { raw: true })
					],
					[
						"converter.subtabs.history",
						C({ en: "Quick convert", ar: "التحويل السريع" }, () => <QuickConvert />, { raw: true }),
						C({ en: "Watch folders", ar: "المجلدات المراقَبة" }, () => <WatchFolders />, {
							raw: true
						}),
						C({ en: "Recent conversions", ar: "أحدث التحويلات" }, () => <RecentConversions />, {
							raw: true
						})
					]
				]
			}
		]
	},
	{
		id: "tasks",
		m: "helium-tasks-enabled",
		icon: "square-check",
		t: "settingsWindow.tabs.tasks",
		g: [
			[
				"tasksSettings.notchGroup",
				T("tasksSettings.enableTasks", "helium-tasks-enabled"),
				O("tasksSettings.defaultSubTab", "helium-tasks-default-tab", [
					["tasks", "tasksSettings.subTabTasks"],
					["notes", "tasksSettings.subTabNotes"],
					["remember", "tasksSettings.subTabRemember"]
				]),
				T("tasksSettings.showQuickAdd", "helium-tasks-show-quick-add"),
				T("tasksSettings.showCompleted", "helium-tasks-show-completed"),
				T("tasksSettings.showSourceBadge", "helium-tasks-show-source-badge"),
				G("tasksSettings.density", "helium-tasks-density", [
					["comfortable", "tasksSettings.densityComfortable"],
					["compact", "tasksSettings.densityCompact"]
				]),
				O("tasksSettings.defaultTarget", "helium-tasks-default-source", [
					["auto", "tasksSettings.targetAuto"],
					["local", "tasksSettings.targetLocal"],
					["google", "tasksSettings.targetGoogle"],
					["notion", "tasksSettings.targetNotion"]
				])
			],
			[
				"tasksSettings.googleGroup",
				X(
					"tasksSettings.googleClientId",
					"helium-tasks-google-client-id",
					"….apps.googleusercontent.com"
				),
				X("tasksSettings.googleClientSecret", "helium-tasks-google-client-secret", "GOCSPX-…", {
					pw: true
				}),
				B("tasksSettings.googleTaskList", "tasksSettings.googleSignIn", "googleSignIn", {
					d: "tasksSettings.googleDisconnectedDesc",
					pri: true
				})
			],
			[
				"tasksSettings.notionGroup",
				X(
					"tasksSettings.notionToken",
					"helium-tasks-notion-token",
					"tasksSettings.notionTokenPlaceholder"
				),
				X(
					"tasksSettings.notionTasksDb",
					"helium-tasks-notion-tasks-db",
					"tasksSettings.notionTasksDbPlaceholder"
				)
			],
			[
				"tasksSettings.syncGroup",
				T("tasksSettings.autoSync", "helium-tasks-auto-sync"),
				O(
					"tasksSettings.syncInterval",
					"helium-tasks-sync-interval",
					[
						["60", "tasksSettings.interval60"],
						["120", "tasksSettings.interval120"],
						["300", "tasksSettings.interval300"]
					],
					{ when: on("helium-tasks-auto-sync") }
				)
			]
		]
	},
	{
		id: "ai",
		icon: "sparkles",
		t: "settingsWindow.tabs.ai",
		g: [
			[
				"aiSettings.engineGroup",
				G("translatorSettings.aiEngine", "helium-translator-engine", [
					["cloud", "translatorSettings.engineCloud"],
					["local", "translatorSettings.engineLocal"]
				]),
				O(
					"translatorSettings.cloudProvider",
					"helium-translator-provider",
					[
						["gemini", "aiSettings.providerGemini"],
						["groq", "aiSettings.providerGroq"],
						["openai", "aiSettings.providerOpenai"],
						["custom", "aiSettings.providerCustom"]
					],
					{ when: is("helium-translator-engine", "cloud") }
				),
				O(
					"translatorSettings.customFormatLabel",
					"helium-translator-custom-api-format",
					[
						["auto", { en: "Detect automatically", ar: "تحديد تلقائي" }],
						["openai", "OpenAI"],
						["anthropic", "Anthropic"],
						["gemini", "Gemini"]
					],
					{
						d: { en: "How the service expects requests", ar: "طريقة التخاطب التي تفهمها الخدمة" },
						when: customAi
					}
				),
				X(
					"translatorSettings.customUrlLabel",
					"helium-translator-custom-api-url",
					byFormat(
						"https://api.anthropic.com",
						"https://generativelanguage.googleapis.com",
						"https://openrouter.ai/api/v1"
					),
					{ d: "translatorTab.customEndpointDesc", when: customAi }
				),
				X(
					"translatorSettings.customModelLabel",
					"helium-translator-custom-model",
					byFormat("claude-3-5-haiku-latest", "gemini-2.5-flash-lite", "gpt-4o-mini"),
					{
						d: {
							en: "Exactly as the service writes it",
							ar: "كما تكتبه الخدمة بالضبط"
						},
						when: customAi
					}
				),
				X("translatorTab.apiKey", "helium-translator-api-key", "translatorTab.apiKeyPlaceholder", {
					pw: true,
					when: is("helium-translator-engine", "cloud")
				}),
				C("translatorTab.testConnection", () => <AiCheck />, { raw: true, when: cloudAi }),
				C({ en: "Local model", ar: "الموديل المحلي" }, () => <LocalModel />, {
					raw: true,
					when: is("helium-translator-engine", "local")
				}),
				O(
					"aiSettings.localIdleTimeout",
					"helium-local-ai-idle-timeout",
					[
						["0", "aiSettings.localIdleNever"],
						["60", "aiSettings.localIdle1m"],
						["300", "aiSettings.localIdle5m"],
						["600", "aiSettings.localIdle10m"],
						["900", "aiSettings.localIdle15m"]
					],
					{ when: is("helium-translator-engine", "local") }
				)
			],
			[
				"aiSettings.chatGroup",
				T("aiSettings.enableAiChat", "helium-ai-chat-enabled"),
				X(
					"aiSettings.chatSystemPrompt",
					"helium-ai-chat-system-prompt",
					"aiSettings.chatSystemPromptPlaceholder",
					{ stack: true }
				)
			],
			[
				"aiSettings.voiceGroup",
				T("aiSettings.voiceEnabled", "helium-voice-enabled", {
					d: (e) =>
						e.s["helium-voice-engine"] === "groq"
							? { en: "Speak, and your words are typed for you", ar: "تحدّث ويُكتب كلامك تلقائيًا" }
							: "aiSettings.voiceEnabledDesc"
				}),
				G(
					"aiSettings.voiceEngine",
					"helium-voice-engine",
					[
						["local", { en: "On this PC", ar: "على الجهاز" }],
						["groq", "Groq"]
					],
					{
						d: (e) =>
							e.s["helium-voice-engine"] === "groq"
								? {
										en: "Faster, but your voice is sent to Groq",
										ar: "أسرع، لكن صوتك يُرسل إلى Groq"
									}
								: {
										en: "Works offline, and your voice stays on this PC",
										ar: "يعمل بدون إنترنت، وصوتك يبقى على جهازك"
									},
						when: on("helium-voice-enabled")
					}
				),
				C("aiSettings.voiceModel", () => <VoiceModel />, {
					raw: true,
					when: both(on("helium-voice-enabled"), is("helium-voice-engine", "local"))
				}),
				X(
					{ en: "Groq API key", ar: "مفتاح Groq API" },
					"helium-translator-groq-api-key",
					"gsk_...",
					{
						d: "translatorTab.apiKeyDesc",
						pw: true,
						when: both(on("helium-voice-enabled"), is("helium-voice-engine", "groq"))
					}
				),
				C({ en: "Test the voice engine", ar: "تجربة محرك الصوت" }, () => <VoiceCheck />, {
					raw: true,
					when: both(on("helium-voice-enabled"), is("helium-voice-engine", "groq"))
				}),
				H("aiSettings.voiceHotkey", "helium-voice-hotkey", { when: on("helium-voice-enabled") }),
				G(
					"aiSettings.voiceTriggerMode",
					"helium-voice-trigger-mode",
					[
						["toggle", "aiSettings.voiceModeToggle"],
						["hold", "aiSettings.voiceModeHold"]
					],
					{ stack: true, when: on("helium-voice-enabled") }
				),
				O(
					"aiSettings.voiceLanguage",
					"helium-voice-language",
					[
						["auto", "aiSettings.voiceLangAuto"],
						["ar", "aiSettings.voiceLangAr"],
						["en", "aiSettings.voiceLangEn"],
						["ar-en", "aiSettings.voiceLangArEn"]
					],
					{ when: on("helium-voice-enabled") }
				),
				O(
					"aiSettings.voiceOutputMode",
					"helium-voice-output-mode",
					[
						["paste", "aiSettings.voiceOutputPaste"],
						["shelf", "aiSettings.voiceOutputShelf"],
						["note", "aiSettings.voiceOutputNote"],
						["task", "aiSettings.voiceOutputTask"]
					],
					{ when: on("helium-voice-enabled") }
				)
			]
		]
	},
	{
		id: "automations",
		m: "helium-automations-enabled",
		icon: "workflow",
		t: "settingsWindow.tabs.automations",
		lead: {
			en: "Rules run on this PC, with no external servers",
			ar: "تعمل القواعد على جهازك بدون خوادم خارجية"
		},
		g: [
			[
				{ en: "Local Automations", ar: "الأتمتة المحلية" },
				T(
					{ en: "Enable Local Automations", ar: "تفعيل الأتمتة المحلية" },
					"helium-automations-enabled"
				)
			],
			[
				{ en: "Rules", ar: "القواعد" },
				C({ en: "Automation rules", ar: "قواعد الأتمتة" }, () => <AutomationRules />, { raw: true })
			],
			[
				{ en: "Templates", ar: "قوالب جاهزة" },
				C({ en: "Rule templates", ar: "قوالب القواعد الجاهزة" }, () => <AutomationTemplates />, {
					raw: true
				})
			],
			[
				{ en: "Run log", ar: "سجل التنفيذ" },
				C({ en: "Run log", ar: "سجل التنفيذ" }, () => <AutomationLog />, { raw: true })
			]
		]
	},
	{
		id: "translator",
		m: "helium-translator-enabled",
		icon: "languages",
		t: "settingsWindow.tabs.translator",
		g: [
			[
				"translatorSettings.modesGroup",
				T("translatorSettings.enabled", "helium-translator-enabled"),
				O("translatorSettings.targetLanguage", "helium-translator-target-language", LANG, {
					when: tOn
				}),
				O(
					"translatorSettings.outputMode",
					"helium-translator-output-mode",
					["full", "explain", "summarize"].map((x) => [x, "translatorSettings.mode" + cap(x)]),
					{ when: tOn }
				),
				G(
					"translatorSettings.displayTarget",
					"helium-translator-display-target",
					[
						["floating", "translatorSettings.displayFloating"],
						["notch", "translatorSettings.displayNotch"]
					],
					{ when: tOn }
				),
				T("translatorSettings.autoPasteArToEn", "helium-translator-auto-paste-ar-to-en", {
					when: tOn
				}),
				T("translatorSettings.selectAllFallback", "helium-translator-select-all-fallback", {
					when: tOn
				})
			],
			[
				"translatorSettings.hotkeysGroup",
				H("translatorSettings.hkArToEn", "helium-translator-hotkey-ar-to-en", { when: tOn }),
				H("translatorSettings.hkAnyToAr", "helium-translator-hotkey-any-to-ar", { when: tOn }),
				H("translatorSettings.hkScreen", "helium-translator-hotkey-screen", { when: tOn }),
				H("translatorSettings.hkFullpage", "helium-translator-hotkey-fullpage", { when: tOn })
			],
			[
				"translatorSettings.appearanceGroup",
				R("translatorSettings.fontSize", "helium-translator-font-size", 11, 24, 1, px, {
					d: "translatorSettings.fontSizeDesc",
					lv: true,
					when: tOn
				}),
				R(
					"translatorSettings.cardTimeout",
					"helium-translator-card-timeout-sec",
					3,
					60,
					1,
					(v) => v + " s",
					{ d: "translatorSettings.cardTimeoutDesc", lv: true, when: tOn }
				)
			]
		]
	},
	{
		id: "shortcuts",
		icon: "keyboard",
		t: "settingsWindow.tabs.shortcuts",
		lead: "shortcutsTab.subtitle",
		g: [
			[
				"shortcutsTab.title",
				...[
					["shortcutsTab.lblTrToggle", "helium-translator-hotkey-toggle"],
					["shortcutsTab.lblTrArToEn", "helium-translator-hotkey-ar-to-en"],
					["shortcutsTab.lblTrAnyToAr", "helium-translator-hotkey-any-to-ar"],
					["shortcutsTab.lblTrScreen", "helium-translator-hotkey-screen"],
					["shortcutsTab.lblTrFullpage", "helium-translator-hotkey-fullpage"],
					["shortcutsTab.lblVoiceMain", "helium-voice-hotkey"]
				].map(([l, k]) => H(l, k, { conf: true }))
			]
		]
	},
	{
		id: "about",
		icon: "info",
		t: "settingsWindow.tabs.about",
		g: [
			[
				"about.updatesGroup",
				T("about.autoUpdate", "helium-auto-update"),
				C("about.checkForUpdates", () => <UpdateRow />, { raw: true })
			],
			[
				"about.dataGroup",
				B("about.exportSettings", "about.exportSettings", "export"),
				B("about.importSettings", "about.importSettings", "import")
			],
			["about.backupsGroup", C("about.backupsGroup", () => <Backups />, { raw: true })],
			[
				"about.diagnosticsGroup",
				B("about.resetHooks", "about.resetHooks", "resetHooks"),
				B("about.copyDiagReport", "about.copyDiagReport", "copyReport")
			]
		]
	}
];

export const BYID: Record<string, Page> = {};
for (const page of PAGES) {
	BYID[page.id] = page;
	for (const kid of page.kids ?? []) {
		kid.parent = page;
		BYID[kid.id] = kid;
	}
}
export const ALL = Object.values(BYID);
