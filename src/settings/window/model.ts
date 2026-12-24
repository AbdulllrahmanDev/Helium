import { useEffect, useMemo, useReducer, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { parseEnabledFolders } from "../../dockExtras";
import { DEFAULT_WORKSPACES } from "../../radial/types";
import { isRadialSoundId, playRadialSound, setRadialSoundVolume } from "../../radial/radialSound";
import { settingsStore } from "../settingsStore";
import type { useSettings } from "../useSettings";

export type Settings = ReturnType<typeof useSettings>;
export type Value = string | number | boolean | string[];
export type Values = Record<string, Value>;

interface Binding {
	get: (s: Settings) => Value;
	set: (s: Settings, value: Value) => void;
	/** The value the reset button goes back to. */
	def?: Value;
}

const toggle = (
	get: (s: Settings) => boolean,
	flip: (s: Settings) => () => unknown,
	def: boolean
): Binding => ({
	get,
	set: (s, v) => {
		if (get(s) !== v) flip(s)();
	},
	def
});

const pick = <T extends Value>(
	get: (s: Settings) => Value,
	set: (s: Settings) => (v: T) => unknown,
	def?: Value
): Binding => ({
	get,
	set: (s, v) => void set(s)(v as T),
	def
});

function saveRaw(key: string, value: string) {
	const before = settingsStore.get(key);
	settingsStore.setLocal(key, value);
	invoke("save_setting", { key, value }).catch((error) => {
		console.error(`Failed to save ${key}:`, error);
		settingsStore.setLocal(key, before);
	});
}

/** Settings that `useSettings` does not hold, kept in the shared settings store. */
const raw = <T extends string | number | boolean>(key: string, def: T): Binding => ({
	get: () => {
		const stored = settingsStore.get(key);
		if (stored === null || stored === "") return def;
		if (typeof def === "boolean") return stored === "true";
		if (typeof def === "number") return Number.isFinite(Number(stored)) ? Number(stored) : def;
		return stored;
	},
	set: (_, v) => saveRaw(key, String(v)),
	def
});

const API_KEYS = {
	gemini: ["translatorApiKey", "handleTranslatorApiKeyChange"],
	groq: ["translatorGroqApiKey", "handleTranslatorGroqApiKeyChange"],
	openai: ["translatorOpenaiApiKey", "handleTranslatorOpenaiApiKeyChange"],
	custom: ["translatorCustomApiKey", "handleTranslatorCustomApiKeyChange"]
} as const;

const hudSide = (
	get: (s: Settings) => Value,
	set: (s: Settings) => (v: "left" | "right") => unknown,
	def: string
) => pick(get, set, def);

const RAW: Record<string, string | number | boolean> = {
	"helium-dock-style": "glass",
	"helium-dock-shadow": true,
	"helium-dock-transparency": 0.5,
	"helium-dock-tray-clock": true,
	"helium-dock-tray-date": true,
	"helium-dock-tray-apps": true,
	"helium-dock-tray-sound": true,
	"helium-dock-tray-net": true,
	"helium-dock-tray-battery": true,
	"helium-dock-tray-lang": true,
	"helium-notch-color-mode": "theme",
	"helium-notch-color": "#1E4F8F",
	"helium-notch-transparency": 0.2,
	"helium-mouse-workspaces": JSON.stringify(DEFAULT_WORKSPACES),
	"helium-vortex-enabled": true,
	"helium-vortex-auto-detect": true,
	"helium-vortex-download-dir": "",
	"helium-vortex-default-type": "video",
	"helium-vortex-default-video-quality": "high",
	"helium-vortex-default-audio-quality": "high",
	"helium-vortex-auto-shelf": false,
	"helium-translator-local-model-id": "qwen2.5-1.5b-instruct-q4_k_m"
};

const BINDINGS: Record<string, Binding> = {
	"helium-autostart": toggle(
		(s) => s.autostart,
		(s) => s.toggleAutostart,
		false
	),
	"helium-show-update-indicator": toggle(
		(s) => s.showUpdateIndicator,
		(s) => s.toggleUpdateIndicator,
		true
	),
	"helium-time-format-24h": toggle(
		(s) => s.timeFormat24h,
		(s) => s.toggleTimeFormat24h,
		false
	),
	"helium-low-battery-threshold": pick(
		(s) => s.lowBatteryThreshold,
		(s) => s.handleThresholdChange,
		20
	),
	"helium-auto-update": toggle(
		(s) => s.autoUpdate,
		(s) => s.toggleAutoUpdate,
		false
	),

	"helium-theme-mode": pick(
		(s) => s.themeMode,
		(s) => s.handleThemeModeChange,
		"dark"
	),
	"helium-theme-color": pick(
		(s) => s.themeColor,
		(s) => s.handleThemeColorChange,
		"#007aff"
	),
	"helium-theme-opacity": pick(
		(s) => s.themeOpacity,
		(s) => s.handleOpacityChange,
		0.8
	),
	"helium-theme-saturation": pick(
		(s) => s.themeSaturation,
		(s) => s.handleSaturationChange,
		0.5
	),
	"helium-theme-brightness": pick(
		(s) => s.themeBrightness,
		(s) => s.handleBrightnessChange,
		0.15
	),
	"helium-corners-enabled": toggle(
		(s) => s.cornersEnabled,
		(s) => s.toggleCorners,
		false
	),
	"helium-notch-floating": toggle(
		(s) => s.notchFloating,
		(s) => s.toggleNotchFloating,
		true
	),
	"helium-scale": pick(
		(s) => s.scale,
		(s) => s.handleScaleChange,
		1
	),

	"helium-notch-enabled": toggle(
		(s) => s.notchEnabled,
		(s) => s.toggleNotch,
		true
	),
	"helium-notch-mode": pick(
		(s) => s.notchMode,
		(s) => s.setNotchModeValue,
		"fixed"
	),
	"helium-notch-edge-delay": pick(
		(s) => s.notchEdgeDelay,
		(s) => s.handleNotchEdgeDelayChange,
		200
	),
	"helium-notch-position": pick(
		(s) => s.notchPosition,
		(s) => s.setNotchPositionValue,
		"center"
	),
	"helium-notch-display": pick(
		(s) => s.notchDisplay,
		(s) => s.setNotchDisplayValue,
		"primary"
	),
	"helium-notch-fixed-wings": toggle(
		(s) => s.notchFixedWings,
		(s) => s.toggleNotchFixedWings,
		false
	),
	"helium-notch-wing-active-app": toggle(
		(s) => s.notchWingActiveApp,
		(s) => s.toggleNotchWingActiveApp,
		true
	),
	"helium-notch-wing-status": toggle(
		(s) => s.notchWingStatus,
		(s) => s.toggleNotchWingStatus,
		true
	),
	"helium-notch-nav-position": pick(
		(s) => s.notchNavPosition,
		(s) => s.handleNotchNavPositionChange,
		"integrated"
	),
	"helium-notch-remember-panel": toggle(
		(s) => s.notchRememberPanel,
		(s) => s.toggleNotchRememberPanel,
		true
	),
	"helium-notch-default-panel": pick(
		(s) => s.notchDefaultPanel,
		(s) => s.changeNotchDefaultPanel,
		"calendar"
	),
	"helium-notch-palette-enabled": toggle(
		(s) => s.notchPaletteEnabled,
		(s) => s.toggleNotchPaletteEnabled,
		true
	),
	"helium-status-widgets": {
		get: (s) => [...s.statusWidgets.left, ...s.statusWidgets.right],
		set: (s, v) => {
			const next = v as string[];
			const left = s.statusWidgets.left.filter((id) => next.includes(id));
			const right = s.statusWidgets.right.filter((id) => next.includes(id));
			for (const id of next) {
				if (left.includes(id) || right.includes(id)) continue;
				(left.length <= right.length ? left : right).push(id);
			}
			s.handleWidgetsChange({ left, right });
		},
		def: ["weather", "battery"]
	},

	"helium-calendar-enabled": toggle(
		(s) => s.calendarEnabled,
		(s) => s.toggleCalendar,
		true
	),
	"helium-timer-sound-enabled": toggle(
		(s) => s.timerSoundEnabled,
		(s) => s.toggleTimerSound,
		true
	),
	"helium-timer-auto-dnd": toggle(
		(s) => s.timerAutoDnd,
		(s) => s.toggleTimerAutoDnd,
		false
	),

	"helium-screen-rec-mode": pick(
		(s) => s.screenRecMode,
		(s) => s.handleScreenRecModeChange,
		"monitor"
	),
	"helium-screen-rec-fps": pick(
		(s) => s.screenRecFps,
		(s) => s.handleScreenRecFpsChange,
		"60"
	),
	"helium-screen-rec-system-audio": toggle(
		(s) => s.screenRecSystemAudio,
		(s) => s.toggleScreenRecSystemAudio,
		true
	),
	"helium-screen-rec-mic": toggle(
		(s) => s.screenRecMic,
		(s) => s.toggleScreenRecMic,
		false
	),
	"helium-meeting-ai-default-mode": pick(
		(s) => s.meetingAiDefaultMode,
		(s) => s.handleMeetingAiDefaultModeChange,
		"audio_vision"
	),
	"helium-meeting-ai-vision-interval": pick(
		(s) => s.meetingAiVisionInterval,
		(s) => s.handleMeetingAiVisionIntervalChange,
		"12"
	),

	"helium-prayer-enabled": toggle(
		(s) => s.prayerEnabled,
		(s) => s.togglePrayer,
		true
	),
	"helium-prayer-location-mode": pick(
		(s) => s.prayerLocationMode,
		(s) => s.setPrayerLocationModeValue,
		"auto"
	),
	"helium-prayer-city": pick(
		(s) => s.prayerCity,
		(s) => s.setPrayerCityValue,
		""
	),
	"helium-prayer-method": pick(
		(s) => s.prayerMethod,
		(s) => s.setPrayerMethodValue,
		"5"
	),
	"helium-prayer-time-offset": pick(
		(s) => s.prayerTimeOffset,
		(s) => s.setPrayerTimeOffsetValue,
		"0"
	),
	"helium-prayer-alert-type": pick(
		(s) => s.prayerAlertType,
		(s) => s.setPrayerAlertTypeValue,
		"sound_notification"
	),
	"helium-prayer-pre-alert": toggle(
		(s) => s.prayerPreAlert,
		(s) => s.togglePrayerPreAlert,
		true
	),

	"helium-music-mode-enabled": toggle(
		(s) => s.musicModeEnabled,
		(s) => s.toggleMusicMode,
		true
	),
	"helium-music-compact-notch": toggle(
		(s) => s.musicCompactNotch,
		(s) => s.toggleMusicCompactNotch,
		true
	),
	"helium-media-layout": pick(
		(s) => s.mediaLayout,
		(s) => s.toggleMediaLayout,
		"classic"
	),
	"helium-media-ambience-enabled": toggle(
		(s) => s.mediaAmbienceEnabled,
		(s) => s.toggleAmbience,
		true
	),
	"helium-media-compact-glow-enabled": toggle(
		(s) => s.mediaCompactGlowEnabled,
		(s) => s.toggleCompactGlow,
		true
	),

	"helium-notifications-enabled": toggle(
		(s) => s.notificationsEnabled,
		(s) => s.toggleNotifications,
		true
	),
	"helium-notifications-silent": toggle(
		(s) => s.notificationsSilent,
		(s) => s.toggleNotificationsSilent,
		false
	),
	"helium-notifications-notch-enabled": toggle(
		(s) => s.notificationsNotchEnabled,
		(s) => s.toggleNotificationsNotch,
		true
	),

	"helium-clipboard-enabled": toggle(
		(s) => s.clipboardEnabled,
		(s) => s.toggleClipboardEnabled,
		true
	),
	"helium-clipboard-max-items": pick(
		(s) => s.clipboardMaxItems,
		(s) => s.handleClipboardMaxItemsChange,
		"40"
	),
	"helium-clipboard-save-images": toggle(
		(s) => s.clipboardSaveImages,
		(s) => s.toggleClipboardSaveImages,
		true
	),
	"helium-clipboard-ignore-passwords": toggle(
		(s) => s.clipboardIgnorePasswords,
		(s) => s.toggleClipboardIgnorePasswords,
		true
	),
	"helium-clipboard-clear-on-exit": toggle(
		(s) => s.clipboardClearOnExit,
		(s) => s.toggleClipboardClearOnExit,
		false
	),

	"helium-shelf-persist": toggle(
		(s) => s.shelfPersist,
		(s) => s.toggleShelfPersist,
		false
	),
	"helium-share-provider": pick(
		(s) => s.shareProvider,
		(s) => s.handleShareProviderChange,
		"tunnel"
	),
	"helium-share-temp-expiry": pick(
		(s) => s.shareTempExpiry,
		(s) => s.handleShareTempExpiryChange,
		"24h"
	),
	"helium-share-auto-copy": toggle(
		(s) => s.shareAutoCopy,
		(s) => s.toggleShareAutoCopy,
		true
	),

	"helium-dock-enabled": toggle(
		(s) => s.dockEnabled,
		(s) => s.toggleDock,
		false
	),
	"helium-dock-mode": pick(
		(s) => s.dockMode,
		(s) => s.setDockModeValue,
		"smart"
	),
	"helium-dock-edge-delay": pick(
		(s) => s.dockEdgeDelay,
		(s) => s.handleDockEdgeDelayChange,
		200
	),
	"helium-dock-position": pick(
		(s) => s.dockPosition,
		(s) => s.setDockPositionValue,
		"bottom"
	),
	"helium-dock-display": pick(
		(s) => s.dockDisplay,
		(s) => s.setDockDisplayValue,
		"primary"
	),
	"helium-dock-full-width": toggle(
		(s) => s.dockFullWidth,
		(s) => s.toggleDockFullWidth,
		false
	),
	"helium-dock-adaptive": toggle(
		(s) => s.dockAdaptive,
		(s) => s.toggleDockAdaptive,
		false
	),
	"helium-dock-scale": pick(
		(s) => s.dockScale,
		(s) => s.handleDockScaleChange,
		1
	),
	"helium-dock-icon-size": pick(
		(s) => s.dockIconSize,
		(s) => s.handleDockIconSizeChange,
		36
	),
	"helium-dock-floating": toggle(
		(s) => s.dockFloating,
		(s) => s.toggleDockFloating,
		false
	),
	"helium-dock-bottom-offset": pick(
		(s) => s.dockBottomOffset,
		(s) => s.handleDockBottomOffsetChange,
		12
	),
	"helium-dock-icon-only": toggle(
		(s) => s.dockIconOnly,
		(s) => s.toggleDockIconOnly,
		false
	),
	"helium-dock-separator-enabled": toggle(
		(s) => s.dockSeparatorEnabled,
		(s) => s.toggleDockSeparator,
		true
	),
	"helium-start-icon": pick(
		(s) => s.startIcon,
		(s) => s.handleStartIconChange,
		"default"
	),
	"helium-dock-preview-enabled": toggle(
		(s) => s.dockPreviewEnabled,
		(s) => s.toggleDockPreview,
		true
	),
	"helium-dock-window-actions": toggle(
		(s) => s.dockWindowActions,
		(s) => s.toggleDockWindowActions,
		true
	),
	"helium-dock-stacks-enabled": toggle(
		(s) => s.dockStacksEnabled,
		(s) => s.toggleDockStacksEnabled,
		true
	),
	"helium-dock-drag-drop-open": toggle(
		(s) => s.dockDragDropOpen,
		(s) => s.toggleDockDragDropOpen,
		true
	),
	"helium-dock-task-view": toggle(
		(s) => s.dockTaskView,
		(s) => s.toggleDockTaskView,
		false
	),
	"helium-dock-win-number-enabled": toggle(
		(s) => s.dockWinNumberEnabled,
		(s) => s.toggleDockWinNumber,
		true
	),
	"helium-dock-extras-position": pick(
		(s) => s.dockExtrasPosition,
		(s) => s.handleDockExtrasPositionChange,
		"off"
	),
	"helium-dock-extras-drives": toggle(
		(s) => s.dockExtrasDrives,
		(s) => s.toggleDockExtrasDrives,
		true
	),
	"helium-dock-extras-recycle-bin": toggle(
		(s) => s.dockExtrasRecycleBin,
		(s) => s.toggleDockExtrasRecycleBin,
		true
	),
	"helium-dock-extras-folders": {
		get: (s) => parseEnabledFolders(s.dockExtrasFolders),
		set: (s, v) => s.setDockExtraFolders(v as string[]),
		def: ["downloads"]
	},

	"helium-overlays-work-mode": toggle(
		(s) => s.overlaysWorkMode,
		(s) => s.toggleOverlaysWorkMode,
		false
	),
	"helium-overlays-cycle-key": pick(
		(s) => s.overlaysCycleKey,
		(s) => s.setOverlaysCycleKey,
		"alt"
	),
	"helium-volume-overlay-enabled": toggle(
		(s) => s.volumeOverlayEnabled,
		(s) => s.toggleVolumeOverlay,
		true
	),
	"helium-brightness-overlay-enabled": toggle(
		(s) => s.brightnessOverlayEnabled,
		(s) => s.toggleBrightnessOverlay,
		true
	),
	"helium-mic-overlay-enabled": toggle(
		(s) => s.micOverlayEnabled,
		(s) => s.toggleMicOverlay,
		true
	),
	"helium-warmth-overlay-enabled": toggle(
		(s) => s.warmthOverlayEnabled,
		(s) => s.toggleWarmthOverlay,
		true
	),
	"helium-keyboard-overlay-enabled": toggle(
		(s) => s.keyboardOverlayEnabled,
		(s) => s.toggleKeyboardOverlay,
		true
	),
	"helium-volume-overlay-side": hudSide(
		(s) => s.volumeOverlaySide,
		(s) => s.setVolumeOverlaySide,
		"left"
	),
	"helium-brightness-overlay-side": hudSide(
		(s) => s.brightnessOverlaySide,
		(s) => s.setBrightnessOverlaySide,
		"right"
	),
	"helium-mic-overlay-side": hudSide(
		(s) => s.micOverlaySide,
		(s) => s.setMicOverlaySide,
		"left"
	),
	"helium-warmth-overlay-side": hudSide(
		(s) => s.warmthOverlaySide,
		(s) => s.setWarmthOverlaySide,
		"right"
	),
	"helium-keyboard-overlay-side": hudSide(
		(s) => s.keyboardOverlaySide,
		(s) => s.setKeyboardOverlaySide,
		"right"
	),

	"helium-mouse-radial-enabled": toggle(
		(s) => s.mouseRadialEnabled,
		(s) => s.toggleMouseRadial,
		true
	),
	"helium-mouse-trigger-button": pick(
		(s) => s.mouseTriggerButton,
		(s) => s.handleMouseTriggerButtonChange,
		"middle"
	),
	"helium-mouse-trigger-mode": pick(
		(s) => s.mouseTriggerMode,
		(s) => s.handleMouseTriggerModeChange,
		"hold"
	),
	"helium-mouse-selection-mode": pick(
		(s) => s.mouseSelectionMode,
		(s) => s.handleMouseSelectionModeChange,
		"area"
	),
	"helium-mouse-placement": pick(
		(s) => s.mousePlacement,
		(s) => s.handleMousePlacementChange,
		"cursor"
	),
	"helium-mouse-number-launch": toggle(
		(s) => s.mouseNumberLaunch,
		(s) => s.toggleMouseNumberLaunch,
		true
	),
	"helium-mouse-game-mode-enabled": toggle(
		(s) => s.mouseGameModeEnabled,
		(s) => s.toggleMouseGameMode,
		true
	),
	"helium-mouse-hover-color": pick(
		(s) => s.mouseHoverColor,
		(s) => s.handleMouseHoverColorChange,
		"#FFFFFF"
	),
	"helium-mouse-menu-radius": pick(
		(s) => s.mouseMenuRadius,
		(s) => s.handleMouseMenuRadiusChange,
		126
	),
	"helium-mouse-area-wedges": toggle(
		(s) => s.mouseAreaWedges,
		(s) => s.toggleMouseAreaWedges,
		true
	),
	"helium-mouse-show-labels": toggle(
		(s) => s.mouseShowLabels,
		(s) => s.toggleMouseShowLabels,
		true
	),
	"helium-mouse-number-labels": toggle(
		(s) => s.mouseNumberLabels,
		(s) => s.toggleMouseNumberLabels,
		true
	),
	"helium-mouse-sound-enabled": toggle(
		(s) => s.mouseSoundEnabled,
		(s) => s.toggleMouseSound,
		true
	),
	"helium-mouse-sound-volume": {
		get: (s) => s.mouseSoundVolume,
		set: (s, v) => {
			s.handleMouseSoundVolumeChange(v as number);
			setRadialSoundVolume(v as number);
		},
		def: 70
	},
	"helium-mouse-open-sound": sound(
		(s) => s.mouseOpenSound,
		(s) => s.handleMouseOpenSoundChange
	),
	"helium-mouse-hover-sound": sound(
		(s) => s.mouseHoverSound,
		(s) => s.handleMouseHoverSoundChange
	),

	"helium-converter-enabled": toggle(
		(s) => s.converterEnabled,
		(s) => s.toggleConverterEnabled,
		true
	),
	"helium-converter-trigger-key": pick(
		(s) => s.converterTriggerKey,
		(s) => s.handleConverterTriggerKeyChange,
		"ctrl"
	),
	"helium-converter-flip-key": pick(
		(s) => s.converterFlipKey,
		(s) => s.handleConverterFlipKeyChange,
		"trigger"
	),
	"helium-converter-browser-drag": toggle(
		(s) => s.converterBrowserDrag,
		(s) => s.toggleConverterBrowserDrag,
		true
	),
	"helium-converter-output-mode": pick(
		(s) => s.converterOutputMode,
		(s) => s.handleConverterOutputModeChange,
		"next-to-source"
	),
	"helium-converter-output-folder": pick(
		(s) => s.converterOutputFolder,
		(s) => s.handleConverterOutputFolderChange,
		""
	),
	"helium-converter-explorer-menu": {
		get: (s) => s.converterExplorerMenu,
		set: (_, v) => {
			invoke<boolean>("converter_toggle_explorer_menu", { enabled: v })
				.then((applied) => localStorage.setItem("helium-converter-explorer-menu", String(applied)))
				.catch(console.error);
		},
		def: false
	},

	"helium-tasks-enabled": toggle(
		(s) => s.tasksEnabled,
		(s) => s.toggleTasksEnabled,
		true
	),
	"helium-tasks-default-tab": pick(
		(s) => s.tasksDefaultTab,
		(s) => s.handleTasksDefaultTabChange,
		"tasks"
	),
	"helium-tasks-show-quick-add": toggle(
		(s) => s.tasksShowQuickAdd,
		(s) => s.toggleTasksShowQuickAdd,
		true
	),
	"helium-tasks-show-completed": toggle(
		(s) => s.tasksShowCompleted,
		(s) => s.toggleTasksShowCompleted,
		true
	),
	"helium-tasks-show-source-badge": toggle(
		(s) => s.tasksShowSourceBadge,
		(s) => s.toggleTasksShowSourceBadge,
		true
	),
	"helium-tasks-density": pick(
		(s) => s.tasksDensity,
		(s) => s.handleTasksDensityChange,
		"comfortable"
	),
	"helium-tasks-default-source": pick(
		(s) => s.tasksDefaultSource,
		(s) => s.handleTasksDefaultSourceChange,
		"auto"
	),
	"helium-tasks-notion-token": pick(
		(s) => s.tasksNotionToken,
		(s) => s.handleTasksNotionTokenChange
	),
	"helium-tasks-notion-tasks-db": pick(
		(s) => s.tasksNotionTasksDb,
		(s) => s.handleTasksNotionTasksDbChange
	),
	"helium-tasks-auto-sync": toggle(
		(s) => s.tasksAutoSync,
		(s) => s.toggleTasksAutoSync,
		true
	),
	"helium-tasks-sync-interval": {
		get: (s) => String(s.tasksSyncIntervalSec),
		set: (s, v) => s.handleTasksSyncIntervalSecChange(Number(v)),
		def: "120"
	},

	"helium-translator-engine": pick(
		(s) => s.translatorEngine,
		(s) => s.handleTranslatorEngineChange,
		"cloud"
	),
	"helium-translator-provider": pick(
		(s) => s.translatorProvider,
		(s) => s.handleTranslatorProviderChange,
		"gemini"
	),
	"helium-translator-api-key": {
		get: (s) => s[API_KEYS[s.translatorProvider][0]],
		set: (s, v) => s[API_KEYS[s.translatorProvider][1]](v as string)
	},
	"helium-translator-custom-api-format": pick(
		(s) => s.translatorCustomApiFormat,
		(s) => s.handleTranslatorCustomApiFormatChange,
		"auto"
	),
	"helium-translator-custom-api-url": pick(
		(s) => s.translatorCustomApiUrl,
		(s) => s.handleTranslatorCustomApiUrlChange
	),
	"helium-translator-custom-model": pick(
		(s) => s.translatorCustomModel,
		(s) => s.handleTranslatorCustomModelChange
	),
	"helium-translator-groq-api-key": pick(
		(s) => s.translatorGroqApiKey,
		(s) => s.handleTranslatorGroqApiKeyChange
	),
	"helium-voice-engine": pick(
		(s) => s.voiceEngine,
		(s) => s.handleVoiceEngineChange,
		"local"
	),
	"helium-voice-model": pick(
		(s) => s.voiceModel,
		(s) => s.handleVoiceModelChange
	),
	"helium-tasks-google-client-id": pick(
		(s) => s.tasksGoogleClientId,
		(s) => s.handleTasksGoogleClientIdChange
	),
	"helium-tasks-google-client-secret": pick(
		(s) => s.tasksGoogleClientSecret,
		(s) => s.handleTasksGoogleClientSecretChange
	),
	"helium-tasks-google-list-id": pick(
		(s) => s.tasksGoogleListId,
		(s) => s.handleTasksGoogleListIdChange,
		"@default"
	),
	"helium-share-custom-url": pick(
		(s) => s.shareCustomUrl,
		(s) => s.handleShareCustomUrlChange
	),
	"helium-share-custom-field": pick(
		(s) => s.shareCustomField,
		(s) => s.handleShareCustomFieldChange
	),
	"helium-share-custom-json-path": pick(
		(s) => s.shareCustomJsonPath,
		(s) => s.handleShareCustomJsonPathChange
	),
	"helium-share-custom-headers": pick(
		(s) => s.shareCustomHeaders,
		(s) => s.handleShareCustomHeadersChange
	),
	"helium-local-ai-idle-timeout": pick(
		(s) => s.localAiIdleTimeout,
		(s) => s.handleLocalAiIdleTimeoutChange,
		"0"
	),
	"helium-ai-chat-enabled": toggle(
		(s) => s.aiChatEnabled,
		(s) => s.toggleAiChatEnabled,
		true
	),
	"helium-ai-chat-system-prompt": pick(
		(s) => s.aiChatSystemPrompt,
		(s) => s.handleAiChatSystemPromptChange
	),
	"helium-voice-enabled": toggle(
		(s) => s.voiceEnabled,
		(s) => s.toggleVoiceEnabled,
		true
	),
	"helium-voice-hotkey": pick(
		(s) => s.voiceHotkey,
		(s) => s.handleVoiceHotkeyChange,
		"Win+Alt"
	),
	"helium-voice-trigger-mode": pick(
		(s) => s.voiceTriggerMode,
		(s) => s.handleVoiceTriggerModeChange,
		"toggle"
	),
	"helium-voice-language": pick(
		(s) => s.voiceLanguage,
		(s) => s.handleVoiceLanguageChange,
		"auto"
	),
	"helium-voice-output-mode": pick(
		(s) => s.voiceOutputMode,
		(s) => s.handleVoiceOutputModeChange,
		"paste"
	),

	"helium-automations-enabled": toggle(
		(s) => s.automationsEnabled,
		(s) => s.toggleAutomationsEnabled,
		true
	),

	"helium-translator-enabled": toggle(
		(s) => s.translatorEnabled,
		(s) => s.toggleTranslatorEnabled,
		true
	),
	"helium-translator-target-language": pick(
		(s) => s.translatorTargetLanguage,
		(s) => s.handleTranslatorTargetLanguageChange,
		"Arabic"
	),
	"helium-translator-output-mode": pick(
		(s) => s.translatorOutputMode,
		(s) => s.handleTranslatorOutputModeChange,
		"full"
	),
	"helium-translator-display-target": pick(
		(s) => s.translatorDisplayTarget,
		(s) => s.handleTranslatorDisplayTargetChange,
		"floating"
	),
	"helium-translator-auto-paste-ar-to-en": toggle(
		(s) => s.translatorAutoPasteArToEn,
		(s) => s.toggleTranslatorAutoPasteArToEn,
		true
	),
	"helium-translator-select-all-fallback": toggle(
		(s) => s.translatorSelectAllFallback,
		(s) => s.toggleTranslatorSelectAllFallback,
		true
	),
	"helium-translator-hotkey-toggle": trHotkey(
		(s) => s.translatorHotkeyToggle,
		"helium-translator-hotkey-toggle",
		"Ctrl+Alt+Space"
	),
	"helium-translator-hotkey-ar-to-en": trHotkey(
		(s) => s.translatorHotkeyArToEn,
		"helium-translator-hotkey-ar-to-en",
		"Ctrl+Alt+A"
	),
	"helium-translator-hotkey-any-to-ar": trHotkey(
		(s) => s.translatorHotkeyAnyToAr,
		"helium-translator-hotkey-any-to-ar",
		"Ctrl+Alt+X"
	),
	"helium-translator-hotkey-screen": trHotkey(
		(s) => s.translatorHotkeyScreen,
		"helium-translator-hotkey-screen",
		"Ctrl+Alt+S"
	),
	"helium-translator-hotkey-fullpage": trHotkey(
		(s) => s.translatorHotkeyFullpage,
		"helium-translator-hotkey-fullpage",
		"Ctrl+Alt+W"
	),
	"helium-translator-font-size": pick(
		(s) => s.translatorFontSize,
		(s) => s.handleTranslatorFontSizeChange,
		15
	),
	"helium-translator-card-timeout-sec": pick(
		(s) => s.translatorCardTimeoutSec,
		(s) => s.handleTranslatorCardTimeoutSecChange,
		12
	),

	"helium-app-rules": pick(
		(s) => s.appRulesJson,
		(s) => s.handleAppRulesChange,
		"[]"
	),
	...Object.fromEntries(Object.entries(RAW).map(([key, def]) => [key, raw(key, def)]))
};

function sound(
	get: (s: Settings) => string,
	set: (s: Settings) => (v: string) => unknown
): Binding {
	return {
		get,
		set: (s, v) => {
			set(s)(v as string);
			if (isRadialSoundId(v)) playRadialSound(v);
		},
		def: "sub-tick"
	};
}

function trHotkey(get: (s: Settings) => string, key: string, def: string): Binding {
	return { get, set: (s, v) => s.handleTranslatorHotkeyChange(key as never, v as string), def };
}

export const defaultOf = (key: string): Value | undefined => BINDINGS[key]?.def;

export interface Model {
	/** Every setting the window shows, by its settings.json key. */
	values: Values;
	/** `live` marks a value that keeps changing while it is dragged or typed. */
	set: (key: string, value: Value, live?: boolean) => void;
}

/** One flat view over all settings, so pages can be described as data. */
export function useModel(
	settings: Settings,
	language: string,
	setLanguage: (l: "en" | "ar") => void
): Model {
	const [version, bump] = useReducer((n: number) => n + 1, 0);
	useEffect(() => {
		const stops = Object.keys(RAW).map((key) => settingsStore.subscribe(key, bump));
		return () => stops.forEach((stop) => stop());
	}, []);

	const latest = useRef({ settings, setLanguage });
	latest.current = { settings, setLanguage };

	const values = useMemo(() => {
		const out: Values = { "helium-language": language };
		for (const key in BINDINGS) out[key] = BINDINGS[key].get(settings);
		return out;
		// `version` stands for changes in the shared settings store.
	}, [settings, language, version]);

	const set = useRef((key: string, value: Value) => {
		if (key === "helium-language") latest.current.setLanguage(value === "ar" ? "ar" : "en");
		else BINDINGS[key]?.set(latest.current.settings, value);
	});
	return { values, set: set.current };
}
