import { StrictMode, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { X, Minus, Maximize2, Minimize2, Settings, Palette, PanelTop, PanelBottom, PanelRight, MousePointer, Languages, Info, CheckSquare, Aperture, ArrowRightLeft, ChevronDown, Workflow, Search, Keyboard, SlidersHorizontal, Video, Moon, Music, Bell, Clipboard, Download } from "lucide-react";
import { HeliumAiIcon } from "./icons/HeliumAiIcon";
import { useSettings, GeneralTab } from "./settings/index";
import type { SettingsTab } from "./settings/index";
import { searchSettingsIndex } from "./settings/settingsSearchIndex";
import { detectShortcutConflicts, type ShortcutEntry } from "./settings/shortcutsUtils";

const AppearanceTab = lazy(() => import("./settings/AppearanceTab").then((m) => ({ default: m.AppearanceTab })));
const NotchTab = lazy(() => import("./settings/NotchTab").then((m) => ({ default: m.NotchTab })));
const NotchRecordingTab = lazy(() => import("./settings/NotchRecordingTab").then((m) => ({ default: m.NotchRecordingTab })));
const NotchVortexTab = lazy(() => import("./settings/NotchVortexTab").then((m) => ({ default: m.NotchVortexTab })));
const TasksTab = lazy(() => import("./settings/TasksTab").then((m) => ({ default: m.TasksTab })));
const AiTab = lazy(() => import("./settings/AiTab").then((m) => ({ default: m.AiTab })));
const AutomationsTab = lazy(() => import("./settings/AutomationsTab").then((m) => ({ default: m.AutomationsTab })));
const DockTab = lazy(() => import("./settings/DockTab").then((m) => ({ default: m.DockTab })));
const OverlaysTab = lazy(() => import("./settings/OverlaysTab").then((m) => ({ default: m.OverlaysTab })));
const MouseTab = lazy(() => import("./settings/MouseTab").then((m) => ({ default: m.MouseTab })));
const ConverterTab = lazy(() => import("./settings/ConverterTab").then((m) => ({ default: m.ConverterTab })));
const TranslatorTab = lazy(() => import("./settings/TranslatorTab").then((m) => ({ default: m.TranslatorTab })));
const ShortcutsTab = lazy(() => import("./settings/ShortcutsTab").then((m) => ({ default: m.ShortcutsTab })));
const AboutTab = lazy(() => import("./settings/AboutTab").then((m) => ({ default: m.AboutTab })));
import { LanguageProvider, useI18n } from "./i18n";
import { initTheme } from "./theme";
import "./Settings.css";

const appWindow = getCurrentWebviewWindow();

type SidebarEntry =
	| {
			kind: "tab";
			id: Exclude<SettingsTab, "mouse-compass" | "mouse-converter" | `notch-${string}`>;
			labelKey: "general" | "appearance" | "tasks" | "ai" | "automations" | "dock" | "overlays" | "translator" | "shortcuts" | "about";
			icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
	  }
	| {
			kind: "notch-group";
			icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
	  }
	| {
			kind: "mouse-group";
			icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
	  };

const SIDEBAR_ENTRIES: SidebarEntry[] = [
	{ kind: "tab", id: "general", labelKey: "general", icon: Settings },
	{ kind: "tab", id: "appearance", labelKey: "appearance", icon: Palette },
	{ kind: "notch-group", icon: PanelTop },
	{ kind: "tab", id: "dock", labelKey: "dock", icon: PanelBottom },
	{ kind: "tab", id: "tasks", labelKey: "tasks", icon: CheckSquare },
	{ kind: "tab", id: "ai", labelKey: "ai", icon: HeliumAiIcon },
	{ kind: "tab", id: "automations", labelKey: "automations", icon: Workflow },
	{ kind: "tab", id: "overlays", labelKey: "overlays", icon: PanelRight },
	{ kind: "mouse-group", icon: MousePointer },
	{ kind: "tab", id: "translator", labelKey: "translator", icon: Languages },
	{ kind: "tab", id: "shortcuts", labelKey: "shortcuts", icon: Keyboard },
	{ kind: "tab", id: "about", labelKey: "about", icon: Info }
];

function SettingsApp() {
	const [activeTab, setActiveTab] = useState<SettingsTab>("general");
	const [notchGroupOpen, setNotchGroupOpen] = useState(false);
	const [mouseGroupOpen, setMouseGroupOpen] = useState(false);
	const [isMaximized, setIsMaximized] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const searchInputRef = useRef<HTMLInputElement>(null);
	const settings = useSettings();
	const { dir, t } = useI18n();
	const isNotchTabActive = activeTab.startsWith("notch-");
	const isMouseTabActive = activeTab === "mouse-compass" || activeTab === "mouse-converter";
	const searchResults = useMemo(() => searchSettingsIndex(searchQuery), [searchQuery]);

	const shortcutEntries = useMemo<ShortcutEntry[]>(() => {
		const st = t.shortcutsTab;
		return [
			{
				id: "notch-palette",
				label: st.lblPalette,
				combo: "Alt+Space",
				enabled: settings.notchPaletteEnabled,
				tab: "notch-general",
				category: st.catNotch
			},
			{
				id: "tr-ar-en",
				label: st.lblTrArToEn,
				combo: settings.translatorHotkeyArToEn,
				enabled: settings.translatorEnabled,
				tab: "translator",
				category: st.catTranslator
			},
			{
				id: "tr-any-ar",
				label: st.lblTrAnyToAr,
				combo: settings.translatorHotkeyAnyToAr,
				enabled: settings.translatorEnabled,
				tab: "translator",
				category: st.catTranslator
			},
			{
				id: "tr-screen",
				label: st.lblTrScreen,
				combo: settings.translatorHotkeyScreen,
				enabled: settings.translatorEnabled,
				tab: "translator",
				category: st.catTranslator
			},
			{
				id: "tr-fullpage",
				label: st.lblTrFullpage,
				combo: settings.translatorHotkeyFullpage,
				enabled: settings.translatorEnabled,
				tab: "translator",
				category: st.catTranslator
			},
			{
				id: "tr-toggle",
				label: st.lblTrToggle,
				combo: settings.translatorHotkeyToggle,
				enabled: settings.translatorEnabled,
				tab: "general",
				category: st.catTranslator
			},
			{
				id: "voice-main",
				label: st.lblVoiceMain,
				combo: settings.voiceHotkey,
				enabled: settings.voiceEnabled,
				tab: "ai",
				category: st.catVoice
			},
			...(settings.voiceMultiHotkeys
				? [
						{
							id: "voice-paste",
							label: st.lblVoicePaste,
							combo: settings.voiceHotkeyPaste,
							enabled: settings.voiceEnabled && Boolean(settings.voiceHotkeyPaste.trim()),
							tab: "ai" as const,
							category: st.catVoice
						},
						{
							id: "voice-shelf",
							label: st.lblVoiceShelf,
							combo: settings.voiceHotkeyShelf,
							enabled: settings.voiceEnabled && Boolean(settings.voiceHotkeyShelf.trim()),
							tab: "ai" as const,
							category: st.catVoice
						},
						{
							id: "voice-note",
							label: st.lblVoiceNote,
							combo: settings.voiceHotkeyNote,
							enabled: settings.voiceEnabled && Boolean(settings.voiceHotkeyNote.trim()),
							tab: "ai" as const,
							category: st.catVoice
						},
						{
							id: "voice-task",
							label: st.lblVoiceTask,
							combo: settings.voiceHotkeyTask,
							enabled: settings.voiceEnabled && Boolean(settings.voiceHotkeyTask.trim()),
							tab: "ai" as const,
							category: st.catVoice
						}
					]
				: []),
			{
				id: "overlay-cycle",
				label: st.lblOverlayCycle,
				combo: settings.overlaysCycleKey,
				enabled: settings.overlaysCycleKey !== "off",
				tab: "overlays",
				category: st.catOverlays
			},
			{
				id: "converter-trigger",
				label: st.lblConverterTrigger,
				combo: settings.converterTriggerKey,
				enabled: settings.converterEnabled,
				tab: "mouse-converter",
				category: st.catConverter
			}
		];
	}, [
		t.shortcutsTab,
		settings.notchPaletteEnabled,
		settings.translatorEnabled,
		settings.translatorHotkeyArToEn,
		settings.translatorHotkeyAnyToAr,
		settings.translatorHotkeyScreen,
		settings.translatorHotkeyFullpage,
		settings.translatorHotkeyToggle,
		settings.voiceEnabled,
		settings.voiceHotkey,
		settings.voiceMultiHotkeys,
		settings.voiceHotkeyPaste,
		settings.voiceHotkeyShelf,
		settings.voiceHotkeyNote,
		settings.voiceHotkeyTask,
		settings.overlaysCycleKey,
		settings.converterEnabled,
		settings.converterTriggerKey
	]);

	const shortcutConflictCount = useMemo(
		() => detectShortcutConflicts(shortcutEntries).size,
		[shortcutEntries]
	);

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "k" || e.key.toLowerCase() === "f")) {
				e.preventDefault();
				searchInputRef.current?.focus();
				searchInputRef.current?.select();
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	useEffect(() => {
		if (isNotchTabActive) {
			setNotchGroupOpen(true);
		}
	}, [isNotchTabActive]);

	useEffect(() => {
		if (isMouseTabActive) {
			setMouseGroupOpen(true);
		}
	}, [isMouseTabActive]);

	useEffect(() => {
		document.documentElement.dir = dir;
		document.title = t.settingsWindow.title;
	}, [dir, t.settingsWindow.title]);

	useEffect(() => {
		return initTheme();
	}, []);

	useEffect(() => {
		let unlisten: (() => void) | undefined;
		listen<string>("open-settings-tab", (ev) => {
			if (
				ev.payload === "translator" ||
				ev.payload === "tasks" ||
				ev.payload === "ai" ||
				ev.payload === "automations" ||
				ev.payload === "mouse-compass" ||
				ev.payload === "mouse-converter" ||
				ev.payload === "notch-general" ||
				ev.payload === "notch-recording" ||
				ev.payload === "notch-prayer" ||
				ev.payload === "notch-media" ||
				ev.payload === "notch-notifications" ||
				ev.payload === "notch-clipboard" ||
				ev.payload === "notch-vortex"
			) {
				setActiveTab(ev.payload);
			} else if (
				ev.payload === "notch" ||
				ev.payload === "notch-calendar" ||
				ev.payload === "notch-weather" ||
				ev.payload === "notch-shelf"
			) {
				setActiveTab("notch-general");
			} else if (ev.payload === "mouse") {
				setActiveTab("mouse-compass");
			}
		})
			.then((fn) => {
				unlisten = fn;
			})
			.catch(() => {});
		return () => {
			unlisten?.();
		};
	}, []);

	useEffect(() => {
		const preventContext = (e: MouseEvent) => e.preventDefault();
		document.addEventListener("contextmenu", preventContext as any);

		return () => {
			document.removeEventListener("contextmenu", preventContext as any);
		};
	}, []);

	useEffect(() => {
		let unlisten: (() => void) | undefined;
		appWindow.isMaximized().then(setIsMaximized).catch(() => {});
		appWindow
			.onResized(() => {
				appWindow.isMaximized().then(setIsMaximized).catch(() => {});
			})
			.then((fn) => {
				unlisten = fn;
			})
			.catch(() => {});

		return () => {
			unlisten?.();
		};
	}, []);

	useEffect(() => {
		if (!isMaximized) {
			invoke("resize_settings_window", {
				width: 740 * settings.scale,
				height: 620 * settings.scale
			}).catch(console.error);
		}
	}, [settings.scale, isMaximized]);

	const handleMinimize = async (e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		try {
			await appWindow.minimize();
		} catch {
			invoke("minimize_settings_window").catch(() => {});
		}
	};

	const handleToggleMaximize = async (e?: React.MouseEvent) => {
		e?.preventDefault();
		e?.stopPropagation();
		try {
			const next = await invoke<boolean>("toggle_maximize_settings_window");
			setIsMaximized(next);
		} catch {
			try {
				await appWindow.toggleMaximize();
				const max = await appWindow.isMaximized();
				setIsMaximized(max);
			} catch {}
		}
	};

	const handleClose = async (e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		try {
			await appWindow.hide();
		} catch {}
	};

	return (
		<div
			className={`settings-container ${isMaximized ? "maximized" : ""}`}
			dir={dir}
			style={{ zoom: settings.scale }}
		>
			<div className="title-bar" data-tauri-drag-region onDoubleClick={handleToggleMaximize}>
				<span className="title-text" data-tauri-drag-region>
					{t.settingsWindow.title}
				</span>
				<div className="window-controls">
					<button
						type="button"
						className="win-control-btn"
						onClick={handleMinimize}
						title={t.settingsWindow.minimize}
						aria-label={t.settingsWindow.minimize}
					>
						<Minus size={11} strokeWidth={2} />
					</button>
					<button
						type="button"
						className="win-control-btn"
						onClick={handleToggleMaximize}
						title={isMaximized ? t.settingsWindow.restore : t.settingsWindow.maximize}
						aria-label={isMaximized ? t.settingsWindow.restore : t.settingsWindow.maximize}
					>
						{isMaximized ? (
							<Minimize2 size={11} strokeWidth={2} />
						) : (
							<Maximize2 size={11} strokeWidth={2} />
						)}
					</button>
					<button
						type="button"
						className="win-control-btn close-btn"
						onClick={handleClose}
						title={t.settingsWindow.close}
						aria-label={t.settingsWindow.close}
					>
						<X size={12} strokeWidth={2} className="close-btn-icon" />
					</button>
				</div>
			</div>

			<div className="settings-body">
				<div className="settings-sidebar">
					<div className="sidebar-search">
						<Search size={13} strokeWidth={1.75} className="sidebar-search-icon" />
						<input
							ref={searchInputRef}
							type="text"
							className="sidebar-search-input"
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
							placeholder={t.settingsWindow.searchPlaceholder}
							aria-label={t.settingsWindow.searchPlaceholder}
						/>
						{searchQuery && (
							<button
								type="button"
								className="sidebar-search-clear"
								onClick={() => setSearchQuery("")}
								aria-label={t.settingsWindow.close}
							>
								<X size={11} strokeWidth={2} />
							</button>
						)}
					</div>
					{searchQuery.trim() ? (
						<div className="sidebar-search-results">
							{searchResults.length === 0 ? (
								<div className="sidebar-search-empty">{t.settingsWindow.searchNoResults}</div>
							) : (
								searchResults.map((item) => (
									<button
										key={item.id}
										type="button"
										className="sidebar-search-item"
										onClick={() => {
											setActiveTab(item.tab);
											if (item.tab.startsWith("notch-")) setNotchGroupOpen(true);
											if (item.tab.startsWith("mouse-")) setMouseGroupOpen(true);
											setSearchQuery("");
										}}
									>
										<span>{dir === "rtl" ? item.titleAr : item.titleEn}</span>
									</button>
								))
							)}
						</div>
					) : (
						SIDEBAR_ENTRIES.map((entry) => {
						if (entry.kind === "notch-group") {
							const GroupIcon = entry.icon;
							const notchItems: Array<{
								id: Exclude<SettingsTab, "general" | "appearance" | "tasks" | "ai" | "automations" | "dock" | "overlays" | "mouse-compass" | "mouse-converter" | "translator" | "shortcuts" | "about">;
								label: string;
								icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
							}> = [
								{ id: "notch-general", label: t.settingsWindow.tabs.notchGeneral, icon: SlidersHorizontal },
								{ id: "notch-recording", label: t.settingsWindow.tabs.notchRecording, icon: Video },
								{ id: "notch-prayer", label: t.settingsWindow.tabs.notchPrayer, icon: Moon },
								{ id: "notch-media", label: t.settingsWindow.tabs.notchMedia, icon: Music },
								{ id: "notch-notifications", label: t.settingsWindow.tabs.notchNotifications, icon: Bell },
								{ id: "notch-clipboard", label: t.settingsWindow.tabs.notchClipboard, icon: Clipboard },
								{ id: "notch-vortex", label: t.settingsWindow.tabs.notchVortex, icon: Download }
							];
							return (
								<div key="notch-group" className="sidebar-group">
									<button
										type="button"
										className={`sidebar-tab sidebar-group-trigger ${isNotchTabActive ? "has-active" : ""} ${notchGroupOpen ? "open" : ""}`}
										aria-expanded={notchGroupOpen}
										onClick={() => {
											if (!isNotchTabActive) {
												setNotchGroupOpen(true);
												setActiveTab("notch-general");
											} else {
												setNotchGroupOpen((prev) => !prev);
											}
										}}
									>
										<div className="sidebar-tab-icon">
											<GroupIcon size={14} strokeWidth={1.5} />
										</div>
										<span className="sidebar-group-label">{t.settingsWindow.tabs.notch}</span>
										<ChevronDown size={13} strokeWidth={1.75} className="sidebar-group-chevron" />
									</button>
									<div
										className={`sidebar-subgroup ${notchGroupOpen ? "open" : ""}`}
										aria-hidden={!notchGroupOpen}
									>
										<div className="sidebar-subgroup-inner">
											{notchItems.map((sub) => {
												const SubIcon = sub.icon;
												return (
													<button
														key={sub.id}
														type="button"
														tabIndex={notchGroupOpen ? 0 : -1}
														className={`sidebar-tab sidebar-subtab ${activeTab === sub.id ? "active" : ""}`}
														onClick={() => setActiveTab(sub.id)}
													>
														<div className="sidebar-tab-icon">
															<SubIcon size={13} strokeWidth={1.6} />
														</div>
														<span>{sub.label}</span>
													</button>
												);
											})}
										</div>
									</div>
								</div>
							);
						}

						if (entry.kind === "mouse-group") {
							const GroupIcon = entry.icon;
							return (
								<div key="mouse-group" className="sidebar-group">
									<button
										type="button"
										className={`sidebar-tab sidebar-group-trigger ${isMouseTabActive ? "has-active" : ""} ${mouseGroupOpen ? "open" : ""}`}
										aria-expanded={mouseGroupOpen}
										onClick={() => setMouseGroupOpen((prev) => !prev)}
									>
										<div className="sidebar-tab-icon">
											<GroupIcon size={14} strokeWidth={1.5} />
										</div>
										<span className="sidebar-group-label">{t.settingsWindow.tabs.mouse}</span>
										<ChevronDown size={13} strokeWidth={1.75} className="sidebar-group-chevron" />
									</button>
									<div
										className={`sidebar-subgroup ${mouseGroupOpen ? "open" : ""}`}
										aria-hidden={!mouseGroupOpen}
									>
										<div className="sidebar-subgroup-inner">
											<button
												type="button"
												tabIndex={mouseGroupOpen ? 0 : -1}
												className={`sidebar-tab sidebar-subtab ${activeTab === "mouse-compass" ? "active" : ""}`}
												onClick={() => setActiveTab("mouse-compass")}
											>
												<div className="sidebar-tab-icon">
													<Aperture size={13} strokeWidth={1.6} />
												</div>
												<span>{t.settingsWindow.tabs.mouseCompass}</span>
											</button>
											<button
												type="button"
												tabIndex={mouseGroupOpen ? 0 : -1}
												className={`sidebar-tab sidebar-subtab ${activeTab === "mouse-converter" ? "active" : ""}`}
												onClick={() => setActiveTab("mouse-converter")}
											>
												<div className="sidebar-tab-icon">
													<ArrowRightLeft size={13} strokeWidth={1.6} />
												</div>
												<span>{t.settingsWindow.tabs.mouseConverter}</span>
											</button>
										</div>
									</div>
								</div>
							);
						}

						const { id, labelKey, icon: Icon } = entry;
						return (
							<button
								key={id}
								type="button"
								className={`sidebar-tab ${activeTab === id ? "active" : ""}`}
								onClick={() => setActiveTab(id)}
							>
								<div className="sidebar-tab-icon">
									<Icon size={14} strokeWidth={1.5} />
								</div>
								<span>{t.settingsWindow.tabs[labelKey]}</span>
								{id === "shortcuts" && shortcutConflictCount > 0 && (
									<span className="sidebar-conflict-badge">{shortcutConflictCount}</span>
								)}
							</button>
						);
					})
					)}
				</div>

				<div className="settings-content">
					{settings.saveError && (
						<div className="settings-save-error" role="alert">
							<span>{t.settingsWindow.saveError}</span>
							<button onClick={settings.dismissSaveError} aria-label={t.settingsWindow.dismissSaveError}>
								<X size={14} strokeWidth={2} />
							</button>
						</div>
					)}
					<Suspense fallback={null}>
					{activeTab === "general" && (
						<GeneralTab
							autostart={settings.autostart}
							toggleAutostart={settings.toggleAutostart}
							timeFormat24h={settings.timeFormat24h}
							toggleTimeFormat24h={settings.toggleTimeFormat24h}
							showUpdateIndicator={settings.showUpdateIndicator}
							toggleUpdateIndicator={settings.toggleUpdateIndicator}
							lowBatteryThreshold={settings.lowBatteryThreshold}
							handleThresholdChange={settings.handleThresholdChange}
							openSettingsHotkey={settings.translatorHotkeyToggle}
							onOpenSettingsHotkeyChange={(combo) =>
								settings.handleTranslatorHotkeyChange("helium-translator-hotkey-toggle", combo)
							}
							appRulesJson={settings.appRulesJson}
							onAppRulesChange={settings.handleAppRulesChange}
							restartHelium={settings.restartHelium}
							resetToDefaults={settings.resetToDefaults}
							quitHelium={settings.quitHelium}
						/>
					)}
					{activeTab === "appearance" && (
						<AppearanceTab
							themeMode={settings.themeMode}
							handleThemeModeChange={settings.handleThemeModeChange}
							themeColor={settings.themeColor}
							handleThemeColorChange={settings.handleThemeColorChange}
							themeOpacity={settings.themeOpacity}
							handleOpacityChange={settings.handleOpacityChange}
							themeSaturation={settings.themeSaturation}
							handleSaturationChange={settings.handleSaturationChange}
							themeBrightness={settings.themeBrightness}
							handleBrightnessChange={settings.handleBrightnessChange}
							cornersEnabled={settings.cornersEnabled}
							toggleCorners={settings.toggleCorners}
							notchFloating={settings.notchFloating}
							toggleNotchFloating={settings.toggleNotchFloating}
							scale={settings.scale}
							handleScaleChange={settings.handleScaleChange}
						/>
					)}
					{activeTab === "notch-recording" && (
						<NotchRecordingTab
							screenRecMode={settings.screenRecMode}
							handleScreenRecModeChange={settings.handleScreenRecModeChange}
							screenRecFps={settings.screenRecFps}
							handleScreenRecFpsChange={settings.handleScreenRecFpsChange}
							screenRecSystemAudio={settings.screenRecSystemAudio}
							toggleScreenRecSystemAudio={settings.toggleScreenRecSystemAudio}
							screenRecMic={settings.screenRecMic}
							toggleScreenRecMic={settings.toggleScreenRecMic}
							meetingAiDefaultMode={settings.meetingAiDefaultMode}
							handleMeetingAiDefaultModeChange={settings.handleMeetingAiDefaultModeChange}
							meetingAiVisionInterval={settings.meetingAiVisionInterval}
							handleMeetingAiVisionIntervalChange={settings.handleMeetingAiVisionIntervalChange}
						/>
					)}
					{activeTab === "notch-vortex" && <NotchVortexTab />}
					{isNotchTabActive && activeTab !== "notch-recording" && activeTab !== "notch-vortex" && (
						<NotchTab
							section={activeTab as Exclude<import("./settings/types").NotchSettingsTab, "notch-recording" | "notch-vortex">}
							onOpenGeneral={() => setActiveTab("notch-general")}
							notchEnabled={settings.notchEnabled}
							toggleNotch={settings.toggleNotch}
							notchFixedWings={settings.notchFixedWings}
							toggleNotchFixedWings={settings.toggleNotchFixedWings}
							notchWingActiveApp={settings.notchWingActiveApp}
							toggleNotchWingActiveApp={settings.toggleNotchWingActiveApp}
							notchWingWindowControls={settings.notchWingWindowControls}
							toggleNotchWingWindowControls={settings.toggleNotchWingWindowControls}
							notchWingStatus={settings.notchWingStatus}
							toggleNotchWingStatus={settings.toggleNotchWingStatus}
							notchMode={settings.notchMode}
							setNotchModeValue={settings.setNotchModeValue}
							notchEdgeDelay={settings.notchEdgeDelay}
							handleNotchEdgeDelayChange={settings.handleNotchEdgeDelayChange}
							notchWorkDelay={settings.notchWorkDelay}
							toggleNotchWorkNever={settings.toggleNotchWorkNever}
							handleNotchWorkDelayChange={settings.handleNotchWorkDelayChange}
							notchPosition={settings.notchPosition}
							setNotchPositionValue={settings.setNotchPositionValue}
							notchNavPosition={settings.notchNavPosition}
							handleNotchNavPositionChange={settings.handleNotchNavPositionChange}
							notchDisplay={settings.notchDisplay}
							setNotchDisplayValue={settings.setNotchDisplayValue}
							displays={settings.displays}
							calendarEnabled={settings.calendarEnabled}
							toggleCalendar={settings.toggleCalendar}
							clipboardEnabled={settings.clipboardEnabled}
							toggleClipboardEnabled={settings.toggleClipboardEnabled}
							notchPaletteEnabled={settings.notchPaletteEnabled}
							toggleNotchPaletteEnabled={settings.toggleNotchPaletteEnabled}
							clipboardMaxItems={settings.clipboardMaxItems}
							handleClipboardMaxItemsChange={settings.handleClipboardMaxItemsChange}
							clipboardSaveImages={settings.clipboardSaveImages}
							toggleClipboardSaveImages={settings.toggleClipboardSaveImages}
							clipboardIgnorePasswords={settings.clipboardIgnorePasswords}
							toggleClipboardIgnorePasswords={settings.toggleClipboardIgnorePasswords}
							clipboardClearOnExit={settings.clipboardClearOnExit}
							toggleClipboardClearOnExit={settings.toggleClipboardClearOnExit}
							prayerEnabled={settings.prayerEnabled}
							togglePrayer={settings.togglePrayer}
							prayerLocationMode={settings.prayerLocationMode}
							setPrayerLocationModeValue={settings.setPrayerLocationModeValue}
							prayerCity={settings.prayerCity}
							setPrayerCityValue={settings.setPrayerCityValue}
							prayerCountry={settings.prayerCountry}
							setPrayerCountryValue={settings.setPrayerCountryValue}
							prayerMethod={settings.prayerMethod}
							setPrayerMethodValue={settings.setPrayerMethodValue}
							prayerTimeOffset={settings.prayerTimeOffset}
							setPrayerTimeOffsetValue={settings.setPrayerTimeOffsetValue}
							prayerAlertType={settings.prayerAlertType}
							setPrayerAlertTypeValue={settings.setPrayerAlertTypeValue}
							prayerPreAlert={settings.prayerPreAlert}
							togglePrayerPreAlert={settings.togglePrayerPreAlert}
							prayerLat={settings.prayerLat}
							prayerLon={settings.prayerLon}
							setPrayerCoordsValue={settings.setPrayerCoordsValue}
							notchRememberPanel={settings.notchRememberPanel}
							toggleNotchRememberPanel={settings.toggleNotchRememberPanel}
							notchDefaultPanel={settings.notchDefaultPanel}
							changeNotchDefaultPanel={settings.changeNotchDefaultPanel}
							tasksEnabled={settings.tasksEnabled}
							aiChatEnabled={settings.aiChatEnabled}
							timerSoundEnabled={settings.timerSoundEnabled}
							toggleTimerSound={settings.toggleTimerSound}
							timerAutoDnd={settings.timerAutoDnd}
							toggleTimerAutoDnd={settings.toggleTimerAutoDnd}
							musicModeEnabled={settings.musicModeEnabled}
							toggleMusicMode={settings.toggleMusicMode}
							musicCompactNotch={settings.musicCompactNotch}
							toggleMusicCompactNotch={settings.toggleMusicCompactNotch}
							shelfPersist={settings.shelfPersist}
							toggleShelfPersist={settings.toggleShelfPersist}
							mediaLayout={settings.mediaLayout}
							toggleMediaLayout={settings.toggleMediaLayout}
							mediaAmbienceEnabled={settings.mediaAmbienceEnabled}
							toggleAmbience={settings.toggleAmbience}
							mediaCompactGlowEnabled={settings.mediaCompactGlowEnabled}
							toggleCompactGlow={settings.toggleCompactGlow}
							weatherEnabled={settings.weatherEnabled}
							toggleWeather={settings.toggleWeather}
							tempUnitFahrenheit={settings.tempUnitFahrenheit}
							toggleTempUnit={settings.toggleTempUnit}
							cityName={settings.cityName}
							setCityName={settings.setCityName}
							citySearchResults={settings.citySearchResults}
							showCityDropdown={settings.showCityDropdown}
							setShowCityDropdown={settings.setShowCityDropdown}
							selectCity={settings.selectCity}
							handleCityClear={settings.handleCityClear}
							statusWidgets={settings.statusWidgets}
							handleWidgetsChange={settings.handleWidgetsChange}
							notificationsEnabled={settings.notificationsEnabled}
							toggleNotifications={settings.toggleNotifications}
							notificationsSilent={settings.notificationsSilent}
							toggleNotificationsSilent={settings.toggleNotificationsSilent}
							notificationsNotchEnabled={settings.notificationsNotchEnabled}
							toggleNotificationsNotch={settings.toggleNotificationsNotch}
							shareProvider={settings.shareProvider}
							handleShareProviderChange={settings.handleShareProviderChange}
							shareTempExpiry={settings.shareTempExpiry}
							handleShareTempExpiryChange={settings.handleShareTempExpiryChange}
							shareCustomUrl={settings.shareCustomUrl}
							handleShareCustomUrlChange={settings.handleShareCustomUrlChange}
							shareCustomField={settings.shareCustomField}
							handleShareCustomFieldChange={settings.handleShareCustomFieldChange}
							shareCustomHeaders={settings.shareCustomHeaders}
							handleShareCustomHeadersChange={settings.handleShareCustomHeadersChange}
							shareCustomJsonPath={settings.shareCustomJsonPath}
							handleShareCustomJsonPathChange={settings.handleShareCustomJsonPathChange}
							shareAutoCopy={settings.shareAutoCopy}
							toggleShareAutoCopy={settings.toggleShareAutoCopy}
						/>
					)}
					{activeTab === "tasks" && (
						<TasksTab
							tasksEnabled={settings.tasksEnabled}
							toggleTasksEnabled={settings.toggleTasksEnabled}
							tasksDefaultTab={settings.tasksDefaultTab}
							handleTasksDefaultTabChange={settings.handleTasksDefaultTabChange}
							tasksShowTasksTab={settings.tasksShowTasksTab}
							toggleTasksShowTasksTab={settings.toggleTasksShowTasksTab}
							tasksShowNotesTab={settings.tasksShowNotesTab}
							toggleTasksShowNotesTab={settings.toggleTasksShowNotesTab}
							tasksShowQuickAdd={settings.tasksShowQuickAdd}
							toggleTasksShowQuickAdd={settings.toggleTasksShowQuickAdd}
							tasksShowCompleted={settings.tasksShowCompleted}
							toggleTasksShowCompleted={settings.toggleTasksShowCompleted}
							tasksShowTaskNotes={settings.tasksShowTaskNotes}
							toggleTasksShowTaskNotes={settings.toggleTasksShowTaskNotes}
							tasksShowSourceBadge={settings.tasksShowSourceBadge}
							toggleTasksShowSourceBadge={settings.toggleTasksShowSourceBadge}
							tasksDensity={settings.tasksDensity}
							handleTasksDensityChange={settings.handleTasksDensityChange}
							tasksDefaultSource={settings.tasksDefaultSource}
							handleTasksDefaultSourceChange={settings.handleTasksDefaultSourceChange}
							tasksAutoSync={settings.tasksAutoSync}
							toggleTasksAutoSync={settings.toggleTasksAutoSync}
							tasksSyncIntervalSec={settings.tasksSyncIntervalSec}
							handleTasksSyncIntervalSecChange={settings.handleTasksSyncIntervalSecChange}
							tasksNotionToken={settings.tasksNotionToken}
							handleTasksNotionTokenChange={settings.handleTasksNotionTokenChange}
							tasksNotionTasksDb={settings.tasksNotionTasksDb}
							handleTasksNotionTasksDbChange={settings.handleTasksNotionTasksDbChange}
							tasksNotionNotesDb={settings.tasksNotionNotesDb}
							handleTasksNotionNotesDbChange={settings.handleTasksNotionNotesDbChange}
							tasksGoogleClientId={settings.tasksGoogleClientId}
							handleTasksGoogleClientIdChange={settings.handleTasksGoogleClientIdChange}
							tasksGoogleClientSecret={settings.tasksGoogleClientSecret}
							handleTasksGoogleClientSecretChange={settings.handleTasksGoogleClientSecretChange}
							tasksGoogleListId={settings.tasksGoogleListId}
							handleTasksGoogleListIdChange={settings.handleTasksGoogleListIdChange}
						/>
					)}
					{activeTab === "automations" && (
						<AutomationsTab
							automationsEnabled={settings.automationsEnabled}
							toggleAutomationsEnabled={settings.toggleAutomationsEnabled}
						/>
					)}
					{activeTab === "dock" && (
						<DockTab
							dockEnabled={settings.dockEnabled}
							toggleDock={settings.toggleDock}
							dockMode={settings.dockMode}
							setDockModeValue={settings.setDockModeValue}
							dockPosition={settings.dockPosition}
							setDockPositionValue={settings.setDockPositionValue}
							dockEdgeDelay={settings.dockEdgeDelay}
							handleDockEdgeDelayChange={settings.handleDockEdgeDelayChange}
							dockDisplay={settings.dockDisplay}
							setDockDisplayValue={settings.setDockDisplayValue}
							dockIsolation={settings.dockIsolation}
							toggleDockIsolation={settings.toggleDockIsolation}
							displays={settings.displays}
							dockPreviewEnabled={settings.dockPreviewEnabled}
							toggleDockPreview={settings.toggleDockPreview}
							dockIconOnly={settings.dockIconOnly}
							toggleDockIconOnly={settings.toggleDockIconOnly}
							dockSeparatorEnabled={settings.dockSeparatorEnabled}
							toggleDockSeparator={settings.toggleDockSeparator}
							dockAdaptive={settings.dockAdaptive}
							toggleDockAdaptive={settings.toggleDockAdaptive}
							dockFixedWings={settings.dockFixedWings}
							toggleDockFixedWings={settings.toggleDockFixedWings}
							dockWingTray={settings.dockWingTray}
							toggleDockWingTray={settings.toggleDockWingTray}
							dockWingMedia={settings.dockWingMedia}
							toggleDockWingMedia={settings.toggleDockWingMedia}
							dockFullWidth={settings.dockFullWidth}
							toggleDockFullWidth={settings.toggleDockFullWidth}
							dockScale={settings.dockScale}
							handleDockScaleChange={settings.handleDockScaleChange}
							dockIconSize={settings.dockIconSize}
							handleDockIconSizeChange={settings.handleDockIconSizeChange}
							dockFloating={settings.dockFloating}
							toggleDockFloating={settings.toggleDockFloating}
							dockBottomOffset={settings.dockBottomOffset}
							handleDockBottomOffsetChange={settings.handleDockBottomOffsetChange}
							dockStacksEnabled={settings.dockStacksEnabled}
							toggleDockStacksEnabled={settings.toggleDockStacksEnabled}
							dockDragDropOpen={settings.dockDragDropOpen}
							toggleDockDragDropOpen={settings.toggleDockDragDropOpen}
							dockWindowActions={settings.dockWindowActions}
							toggleDockWindowActions={settings.toggleDockWindowActions}
							dockWinNumberEnabled={settings.dockWinNumberEnabled}
							toggleDockWinNumber={settings.toggleDockWinNumber}
							dockExtrasPosition={settings.dockExtrasPosition}
							handleDockExtrasPositionChange={settings.handleDockExtrasPositionChange}
							dockExtrasDrives={settings.dockExtrasDrives}
							toggleDockExtrasDrives={settings.toggleDockExtrasDrives}
							dockExtrasHiddenDrives={settings.dockExtrasHiddenDrives}
							toggleDockExtrasDrive={settings.toggleDockExtrasDrive}
							dockExtrasRecycleBin={settings.dockExtrasRecycleBin}
							toggleDockExtrasRecycleBin={settings.toggleDockExtrasRecycleBin}
							dockTaskView={settings.dockTaskView}
							toggleDockTaskView={settings.toggleDockTaskView}
							dockExtrasFolders={settings.dockExtrasFolders}
							toggleDockExtraFolder={settings.toggleDockExtraFolder}
							dockExtrasCustomFolders={settings.dockExtrasCustomFolders}
							handleAddDockExtraFolder={settings.handleAddDockExtraFolder}
							handleRemoveDockExtraFolder={settings.handleRemoveDockExtraFolder}
							startIcon={settings.startIcon}
							handleStartIconChange={settings.handleStartIconChange}
						/>
					)}
					{activeTab === "overlays" && (
						<OverlaysTab
							dockEnabled={settings.dockEnabled}
							dockPosition={settings.dockPosition}
							overlaysWorkMode={settings.overlaysWorkMode}
							toggleOverlaysWorkMode={settings.toggleOverlaysWorkMode}
							overlaysCycleKey={settings.overlaysCycleKey}
							setOverlaysCycleKey={settings.setOverlaysCycleKey}
							volumeOverlaySide={settings.volumeOverlaySide}
							setVolumeOverlaySide={settings.setVolumeOverlaySide}
							brightnessOverlaySide={settings.brightnessOverlaySide}
							setBrightnessOverlaySide={settings.setBrightnessOverlaySide}
							micOverlaySide={settings.micOverlaySide}
							setMicOverlaySide={settings.setMicOverlaySide}
							warmthOverlaySide={settings.warmthOverlaySide}
							setWarmthOverlaySide={settings.setWarmthOverlaySide}
							keyboardOverlaySide={settings.keyboardOverlaySide}
							setKeyboardOverlaySide={settings.setKeyboardOverlaySide}
							volumeOverlayEnabled={settings.volumeOverlayEnabled}
							toggleVolumeOverlay={settings.toggleVolumeOverlay}
							volumeEdgeEnabled={settings.volumeEdgeEnabled}
							toggleVolumeEdge={settings.toggleVolumeEdge}
							brightnessOverlayEnabled={settings.brightnessOverlayEnabled}
							toggleBrightnessOverlay={settings.toggleBrightnessOverlay}
							brightnessEdgeEnabled={settings.brightnessEdgeEnabled}
							toggleBrightnessEdge={settings.toggleBrightnessEdge}
							keyboardOverlayEnabled={settings.keyboardOverlayEnabled}
							toggleKeyboardOverlay={settings.toggleKeyboardOverlay}
							micOverlayEnabled={settings.micOverlayEnabled}
							toggleMicOverlay={settings.toggleMicOverlay}
							warmthOverlayEnabled={settings.warmthOverlayEnabled}
							toggleWarmthOverlay={settings.toggleWarmthOverlay}
							excludedApps={settings.excludedApps}
							setExcludedApps={settings.setExcludedApps}
						/>
					)}
					{activeTab === "mouse-compass" && (
						<MouseTab
							mouseRadialEnabled={settings.mouseRadialEnabled}
							toggleMouseRadial={settings.toggleMouseRadial}
							mouseTriggerButton={settings.mouseTriggerButton}
							handleMouseTriggerButtonChange={settings.handleMouseTriggerButtonChange}
							mouseTriggerMode={settings.mouseTriggerMode}
							handleMouseTriggerModeChange={settings.handleMouseTriggerModeChange}
							mousePlacement={settings.mousePlacement}
							handleMousePlacementChange={settings.handleMousePlacementChange}
							mouseMonitor={settings.mouseMonitor}
							handleMouseMonitorChange={settings.handleMouseMonitorChange}
							mouseSelectionMode={settings.mouseSelectionMode}
							handleMouseSelectionModeChange={settings.handleMouseSelectionModeChange}
							mouseAreaWedges={settings.mouseAreaWedges}
							toggleMouseAreaWedges={settings.toggleMouseAreaWedges}
							mouseInstantActivate={settings.mouseInstantActivate}
							handleMouseInstantActivateChange={settings.handleMouseInstantActivateChange}
							mouseInstantDwellMs={settings.mouseInstantDwellMs}
							handleMouseInstantDwellMsChange={settings.handleMouseInstantDwellMsChange}
							mouseInstantSensitivity={settings.mouseInstantSensitivity}
							handleMouseInstantSensitivityChange={settings.handleMouseInstantSensitivityChange}
							mouseNumberLaunch={settings.mouseNumberLaunch}
							toggleMouseNumberLaunch={settings.toggleMouseNumberLaunch}
							mouseNumberLabels={settings.mouseNumberLabels}
							toggleMouseNumberLabels={settings.toggleMouseNumberLabels}
							mouseWorkspacePeek={settings.mouseWorkspacePeek}
							toggleMouseWorkspacePeek={settings.toggleMouseWorkspacePeek}
							mouseWorkspacePeekStyle={settings.mouseWorkspacePeekStyle}
							handleMouseWorkspacePeekStyleChange={settings.handleMouseWorkspacePeekStyleChange}
							mouseWorkspacePeekDelayMs={settings.mouseWorkspacePeekDelayMs}
							handleMouseWorkspacePeekDelayMsChange={settings.handleMouseWorkspacePeekDelayMsChange}
							mouseGameModeEnabled={settings.mouseGameModeEnabled}
							toggleMouseGameMode={settings.toggleMouseGameMode}
							mouseGameModeScope={settings.mouseGameModeScope}
							handleMouseGameModeScopeChange={settings.handleMouseGameModeScopeChange}
							mouseGameModeBlockedApps={settings.mouseGameModeBlockedApps}
							handleMouseGameModeBlockedAppsChange={settings.handleMouseGameModeBlockedAppsChange}
							mouseGameModeAutoDetect={settings.mouseGameModeAutoDetect}
							toggleMouseGameModeAutoDetect={settings.toggleMouseGameModeAutoDetect}
							mouseSoundEnabled={settings.mouseSoundEnabled}
							toggleMouseSound={settings.toggleMouseSound}
							mouseSoundVolume={settings.mouseSoundVolume}
							handleMouseSoundVolumeChange={settings.handleMouseSoundVolumeChange}
							mouseMenuRadius={settings.mouseMenuRadius}
							handleMouseMenuRadiusChange={settings.handleMouseMenuRadiusChange}
							mouseIconSize={settings.mouseIconSize}
							handleMouseIconSizeChange={settings.handleMouseIconSizeChange}
							mouseAppSpacing={settings.mouseAppSpacing}
							handleMouseAppSpacingChange={settings.handleMouseAppSpacingChange}
							mouseBackdropOpacity={settings.mouseBackdropOpacity}
							handleMouseBackdropOpacityChange={settings.handleMouseBackdropOpacityChange}
							mouseHoverColor={settings.mouseHoverColor}
							handleMouseHoverColorChange={settings.handleMouseHoverColorChange}
							mouseActivationThreshold={settings.mouseActivationThreshold}
							handleMouseActivationThresholdChange={settings.handleMouseActivationThresholdChange}
							mouseShowLabels={settings.mouseShowLabels}
							toggleMouseShowLabels={settings.toggleMouseShowLabels}
							mouseAlwaysShowLabels={settings.mouseAlwaysShowLabels}
							toggleMouseAlwaysShowLabels={settings.toggleMouseAlwaysShowLabels}
							mouseShowWorkspacePill={settings.mouseShowWorkspacePill}
							toggleMouseShowWorkspacePill={settings.toggleMouseShowWorkspacePill}
							mouseOpenSound={settings.mouseOpenSound}
							handleMouseOpenSoundChange={settings.handleMouseOpenSoundChange}
							mouseHoverSound={settings.mouseHoverSound}
							handleMouseHoverSoundChange={settings.handleMouseHoverSoundChange}
						/>
					)}
					{activeTab === "mouse-converter" && (
						<ConverterTab
							converterEnabled={settings.converterEnabled}
							toggleConverterEnabled={settings.toggleConverterEnabled}
							converterTriggerKey={settings.converterTriggerKey}
							handleConverterTriggerKeyChange={settings.handleConverterTriggerKeyChange}
							converterFlipKey={settings.converterFlipKey}
							handleConverterFlipKeyChange={settings.handleConverterFlipKeyChange}
							converterBrowserDrag={settings.converterBrowserDrag}
							toggleConverterBrowserDrag={settings.toggleConverterBrowserDrag}
							converterOutputMode={settings.converterOutputMode}
							handleConverterOutputModeChange={settings.handleConverterOutputModeChange}
							converterOutputFolder={settings.converterOutputFolder}
							handleConverterOutputFolderChange={settings.handleConverterOutputFolderChange}
							converterExplorerMenu={settings.converterExplorerMenu}
						/>
					)}
					{activeTab === "ai" && (
						<AiTab
							translatorEngine={settings.translatorEngine}
							handleTranslatorEngineChange={settings.handleTranslatorEngineChange}
							translatorProvider={settings.translatorProvider}
							handleTranslatorProviderChange={settings.handleTranslatorProviderChange}
							translatorApiKey={settings.translatorApiKey}
							handleTranslatorApiKeyChange={settings.handleTranslatorApiKeyChange}
							translatorGroqApiKey={settings.translatorGroqApiKey}
							handleTranslatorGroqApiKeyChange={settings.handleTranslatorGroqApiKeyChange}
							translatorOpenaiApiKey={settings.translatorOpenaiApiKey}
							handleTranslatorOpenaiApiKeyChange={settings.handleTranslatorOpenaiApiKeyChange}
							translatorCustomApiUrl={settings.translatorCustomApiUrl}
							handleTranslatorCustomApiUrlChange={settings.handleTranslatorCustomApiUrlChange}
							translatorCustomApiKey={settings.translatorCustomApiKey}
							handleTranslatorCustomApiKeyChange={settings.handleTranslatorCustomApiKeyChange}
							translatorCustomModel={settings.translatorCustomModel}
							handleTranslatorCustomModelChange={settings.handleTranslatorCustomModelChange}
							translatorCustomApiFormat={settings.translatorCustomApiFormat}
							handleTranslatorCustomApiFormatChange={settings.handleTranslatorCustomApiFormatChange}
							aiChatEnabled={settings.aiChatEnabled}
							toggleAiChatEnabled={settings.toggleAiChatEnabled}
							aiChatProvider={settings.aiChatProvider}
							handleAiChatProviderChange={settings.handleAiChatProviderChange}
							aiChatSystemPrompt={settings.aiChatSystemPrompt}
							handleAiChatSystemPromptChange={settings.handleAiChatSystemPromptChange}
							localAiIdleTimeout={settings.localAiIdleTimeout}
							handleLocalAiIdleTimeoutChange={settings.handleLocalAiIdleTimeoutChange}
							voiceEnabled={settings.voiceEnabled}
							toggleVoiceEnabled={settings.toggleVoiceEnabled}
							voiceEngine={settings.voiceEngine}
							handleVoiceEngineChange={settings.handleVoiceEngineChange}
							voiceModel={settings.voiceModel}
							handleVoiceModelChange={settings.handleVoiceModelChange}
							voiceLanguage={settings.voiceLanguage}
							handleVoiceLanguageChange={settings.handleVoiceLanguageChange}
							voiceHotkey={settings.voiceHotkey}
							handleVoiceHotkeyChange={settings.handleVoiceHotkeyChange}
							voiceAutoPaste={settings.voiceAutoPaste}
							toggleVoiceAutoPaste={settings.toggleVoiceAutoPaste}
							voiceOutputMode={settings.voiceOutputMode}
							handleVoiceOutputModeChange={settings.handleVoiceOutputModeChange}
							voiceMultiHotkeys={settings.voiceMultiHotkeys}
							toggleVoiceMultiHotkeys={settings.toggleVoiceMultiHotkeys}
							voiceHotkeyPaste={settings.voiceHotkeyPaste}
							handleVoiceHotkeyPasteChange={settings.handleVoiceHotkeyPasteChange}
							voiceHotkeyShelf={settings.voiceHotkeyShelf}
							handleVoiceHotkeyShelfChange={settings.handleVoiceHotkeyShelfChange}
							voiceHotkeyNote={settings.voiceHotkeyNote}
							handleVoiceHotkeyNoteChange={settings.handleVoiceHotkeyNoteChange}
							voiceHotkeyTask={settings.voiceHotkeyTask}
							handleVoiceHotkeyTaskChange={settings.handleVoiceHotkeyTaskChange}
							voiceTriggerMode={settings.voiceTriggerMode}
							handleVoiceTriggerModeChange={settings.handleVoiceTriggerModeChange}
						/>
					)}
					{activeTab === "translator" && (
						<TranslatorTab
							translatorEnabled={settings.translatorEnabled}
							toggleTranslatorEnabled={settings.toggleTranslatorEnabled}
							translatorEngine={settings.translatorEngine}
							translatorProvider={settings.translatorProvider}
							onOpenAiTab={() => setActiveTab("ai")}
							translatorTargetLanguage={settings.translatorTargetLanguage}
							handleTranslatorTargetLanguageChange={settings.handleTranslatorTargetLanguageChange}
							translatorOutputMode={settings.translatorOutputMode}
							handleTranslatorOutputModeChange={settings.handleTranslatorOutputModeChange}
							translatorDisplayTarget={settings.translatorDisplayTarget}
							handleTranslatorDisplayTargetChange={settings.handleTranslatorDisplayTargetChange}
							translatorSelectAllFallback={settings.translatorSelectAllFallback}
							toggleTranslatorSelectAllFallback={settings.toggleTranslatorSelectAllFallback}
							translatorAutoPasteArToEn={settings.translatorAutoPasteArToEn}
							toggleTranslatorAutoPasteArToEn={settings.toggleTranslatorAutoPasteArToEn}
							translatorHotkeyArToEn={settings.translatorHotkeyArToEn}
							translatorHotkeyAnyToAr={settings.translatorHotkeyAnyToAr}
							translatorHotkeyScreen={settings.translatorHotkeyScreen}
							translatorHotkeyFullpage={settings.translatorHotkeyFullpage}
							handleTranslatorHotkeyChange={settings.handleTranslatorHotkeyChange}
							translatorFontSize={settings.translatorFontSize}
							handleTranslatorFontSizeChange={settings.handleTranslatorFontSizeChange}
							translatorCardTimeoutSec={settings.translatorCardTimeoutSec}
							handleTranslatorCardTimeoutSecChange={settings.handleTranslatorCardTimeoutSecChange}
							translatorOverlayOpacity={settings.translatorOverlayOpacity}
							handleTranslatorOverlayOpacityChange={settings.handleTranslatorOverlayOpacityChange}
							translatorCustomPromptInplace={settings.translatorCustomPromptInplace}
							handleTranslatorCustomPromptInplaceChange={settings.handleTranslatorCustomPromptInplaceChange}
							translatorCustomPromptQuick={settings.translatorCustomPromptQuick}
							handleTranslatorCustomPromptQuickChange={settings.handleTranslatorCustomPromptQuickChange}
						/>
					)}
					{activeTab === "shortcuts" && (
						<ShortcutsTab
							entries={shortcutEntries}
							onNavigateTab={(tab) => {
								setActiveTab(tab);
								if (tab.startsWith("notch-")) setNotchGroupOpen(true);
								if (tab.startsWith("mouse-")) setMouseGroupOpen(true);
							}}
						/>
					)}
					{activeTab === "about" && (
						<AboutTab
							appVersion={settings.appVersion}
							autoUpdate={settings.autoUpdate}
							toggleAutoUpdate={settings.toggleAutoUpdate}
							updateStatus={settings.updateStatus}
							updateProgress={settings.updateProgress}
							updateVersion={settings.updateVersion}
							checkForUpdates={settings.checkForUpdates}
							installUpdate={settings.installUpdate}
							exportStatus={settings.exportStatus}
							importStatus={settings.importStatus}
							handleExportSettings={settings.handleExportSettings}
							handleImportSettings={settings.handleImportSettings}
						/>
					)}
					</Suspense>
				</div>
			</div>
		</div>
	);
}

createRoot(document.getElementById("root") as HTMLElement).render(
	<StrictMode>
		<LanguageProvider>
			<SettingsApp />
		</LanguageProvider>
	</StrictMode>
);
