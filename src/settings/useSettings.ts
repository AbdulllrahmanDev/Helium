import { useState, useEffect, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, emit } from "@tauri-apps/api/event";
import { getVersion } from "@tauri-apps/api/app";
import type { UpdateCheckResult } from "../updater";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { reloadIfMirrorWasStale, isSensitiveSettingKey } from "../hooks/settingsMirror";
import {
	settingsStore,
	subscribeTauriSettingsSync,
	useSetting
} from "./settingsStore";
import { getStoredLanguage, getTranslations } from "../i18n";
import { applyTheme, hexToHsl } from "../theme";
import {
	addCustomFolder,
	removeCustomFolder,
	serializeEnabledFolders,
	toggleEnabledFolder,
	toggleHiddenDrive,
	DEFAULT_ENABLED_FOLDERS
} from "../dockExtras";
import type { WidgetConfig } from "./types";
import type { DisplayInfo } from "../dockApps";

function readBool(val: string | null): boolean {
	return val === "true";
}

type CustomApiFormat = "auto" | "openai" | "anthropic" | "gemini";

function parseCustomApiFormat(v: unknown): CustomApiFormat {
	return v === "openai" || v === "anthropic" || v === "gemini" ? v : "auto";
}

export function useSettings() {
	const [saveError, setSaveError] = useState(
		() => sessionStorage.getItem("helium-settings-save-error") !== null
	);
	const saveQueue = useRef<Promise<void>>(Promise.resolve());
	const saveFailed = useRef(false);
	const debouncedSaveTimers = useRef<Record<string, number>>({});
	const pendingLocalWrites = useRef<Record<string, { value: string | null; until: number }>>({});
	const [autostart, setAutostart] = useState(false);
	const [weatherEnabled, setWeatherEnabled] = useState(true);
	const [calendarEnabled, setCalendarEnabled] = useState(true);
	const clipboardEnabled = useSetting("helium-clipboard-enabled");
	const clipboardMaxItems = useSetting("helium-clipboard-max-items");
	const clipboardSaveImages = useSetting("helium-clipboard-save-images");
	const clipboardIgnorePasswords = useSetting("helium-clipboard-ignore-passwords");
	const clipboardClearOnExit = useSetting("helium-clipboard-clear-on-exit");
	const shareProvider = useSetting("helium-share-provider");
	const shareTempExpiry = useSetting("helium-share-temp-expiry");
	const shareCustomUrl = useSetting("helium-share-custom-url");
	const shareCustomField = useSetting("helium-share-custom-field");
	const shareCustomHeaders = useSetting("helium-share-custom-headers");
	const shareCustomJsonPath = useSetting("helium-share-custom-json-path");
	const shareAutoCopy = useSetting("helium-share-auto-copy");
	const screenRecMode = useSetting("helium-screen-rec-mode");
	const screenRecFps = useSetting("helium-screen-rec-fps");
	const screenRecSystemAudio = useSetting("helium-screen-rec-system-audio");
	const screenRecMic = useSetting("helium-screen-rec-mic");
	const meetingAiDefaultMode = useSetting("helium-meeting-ai-default-mode");
	const meetingAiVisionInterval = useSetting("helium-meeting-ai-vision-interval");
	const appRulesJson = useSetting("helium-app-rules");
	const [prayerEnabled, setPrayerEnabled] = useState(
		() => localStorage.getItem("helium-prayer-enabled") !== "false"
	);
	const [prayerCity, setPrayerCity] = useState(
		() => localStorage.getItem("helium-prayer-city") || ""
	);
	const [prayerCountry, setPrayerCountry] = useState(
		() => localStorage.getItem("helium-prayer-country") || ""
	);
	const [prayerLocationMode, setPrayerLocationMode] = useState<"auto" | "manual">(
		() => (localStorage.getItem("helium-prayer-location-mode") === "manual" ? "manual" : "auto")
	);
	const [prayerMethod, setPrayerMethod] = useState(
		() => localStorage.getItem("helium-prayer-method") || "5"
	);
	const [prayerTimeOffset, setPrayerTimeOffset] = useState(
		() => localStorage.getItem("helium-prayer-time-offset") || "0"
	);
	const [prayerAlertType, setPrayerAlertType] = useState(
		() => localStorage.getItem("helium-prayer-alert-type") || "sound_notification"
	);
	const [prayerPreAlert, setPrayerPreAlert] = useState(
		() => localStorage.getItem("helium-prayer-pre-alert") !== "false"
	);
	const [prayerNotchPopup, setPrayerNotchPopup] = useState(
		() => localStorage.getItem("helium-prayer-notch-popup") !== "false"
	);
	const [prayerLat, setPrayerLat] = useState<string>(
		() => localStorage.getItem("helium-prayer-lat") || localStorage.getItem("bloom-prayer-lat") || ""
	);
	const [prayerLon, setPrayerLon] = useState<string>(
		() => localStorage.getItem("helium-prayer-lon") || localStorage.getItem("bloom-prayer-lon") || ""
	);
	const [notificationsEnabled, setNotificationsEnabled] = useState(
		() => localStorage.getItem("helium-notifications-enabled") !== "false"
	);
	const [notificationsSilent, setNotificationsSilent] = useState(
		() => localStorage.getItem("helium-notifications-silent") === "true"
	);
	const [notificationsNotchEnabled, setNotificationsNotchEnabled] = useState(
		() => localStorage.getItem("helium-notifications-notch-enabled") !== "false"
	);
	const [timerSoundEnabled, setTimerSoundEnabled] = useState(
		() => localStorage.getItem("helium-timer-sound-enabled") !== "false"
	);
	const [musicModeEnabled, setMusicModeEnabled] = useState(true);
	const [notchRememberPanel, setNotchRememberPanel] = useState(
		() => (localStorage.getItem("helium-notch-remember-panel") ??
			localStorage.getItem("helium-notch-click-to-open")) !== "false"
	);
	const [notchDefaultPanel, setNotchDefaultPanel] = useState<
		"calendar" | "command-center" | "prayer" | "tasks" | "ai-chat"
	>(() => {
		const s = localStorage.getItem("helium-notch-default-panel");
		if (s === "command-center" || s === "prayer" || s === "tasks" || s === "ai-chat") return s;
			return "calendar";
		}
	);
	const [musicCompactNotch, setMusicCompactNotch] = useState(true);
	const [shelfPersist, setShelfPersist] = useState(
		() => localStorage.getItem("helium-shelf-persist") === "true"
	);
	const overlaysWorkMode = useSetting("helium-overlays-work-mode");
	const overlaysCycleKey = useSetting("helium-overlays-cycle-key");
	const volumeOverlayEnabled = useSetting("helium-volume-overlay-enabled");
	const volumeOverlaySide = useSetting("helium-volume-overlay-side");
	const brightnessOverlaySide = useSetting("helium-brightness-overlay-side");
	const micOverlaySide = useSetting("helium-mic-overlay-side");
	const warmthOverlaySide = useSetting("helium-warmth-overlay-side");
	const keyboardOverlaySide = useSetting("helium-keyboard-overlay-side");
	const volumeEdgeEnabled = useSetting("helium-volume-edge-enabled");
	const brightnessOverlayEnabled = useSetting("helium-brightness-overlay-enabled");
	const brightnessEdgeEnabled = useSetting("helium-brightness-edge-enabled");
	const keyboardOverlayEnabled = useSetting("helium-keyboard-overlay-enabled");
	const micOverlayEnabled = useSetting("helium-mic-overlay-enabled");
	const warmthOverlayEnabled = useSetting("helium-warmth-overlay-enabled");
	const excludedApps = useSetting("helium-excluded-apps");
	const [mediaAmbienceEnabled, setMediaAmbienceEnabled] = useState(true);
	const [mediaCompactGlowEnabled, setMediaCompactGlowEnabled] = useState(true);
	const [mediaLayout, setMediaLayout] = useState<"classic" | "compact">(
		() => (localStorage.getItem("helium-media-layout") as "classic" | "compact") || "classic"
	);
	const cornersEnabled = useSetting("helium-corners-enabled");
	const notchFloating = useSetting("helium-notch-floating");
	const dockFixedWings = useSetting("helium-dock-fixed-wings");
	const dockWingTray = useSetting("helium-dock-wing-tray");
	const dockWingMedia = useSetting("helium-dock-wing-media");
	const dockFullWidth = useSetting("helium-dock-full-width");
	const dockScale = useSetting("helium-dock-scale");
	const dockPosition = useSetting("helium-dock-position");
	const dockIconSize = useSetting("helium-dock-icon-size");
	const dockFloating = useSetting("helium-dock-floating");
	const dockBottomOffset = useSetting("helium-dock-bottom-offset");
	const dockStacksEnabled = useSetting("helium-dock-stacks-enabled");
	const dockDragDropOpen = useSetting("helium-dock-drag-drop-open");
	const dockWindowActions = useSetting("helium-dock-window-actions");
	const notchEnabled = useSetting("helium-notch-enabled");
	const automationsEnabled = useSetting("helium-automations-enabled");
	const notchFixedWings = useSetting("helium-notch-fixed-wings");
	const notchWingActiveApp = useSetting("helium-notch-wing-active-app");
	const notchWingWindowControls = useSetting("helium-notch-wing-window-controls");
	const notchWingStatus = useSetting("helium-notch-wing-status");
	const notchNavPosition = useSetting("helium-notch-nav-position");
	const notchPaletteEnabled = useSetting("helium-notch-palette-enabled");
	const timerAutoDnd = useSetting("helium-timer-auto-dnd");
	const showUpdateIndicator = useSetting("helium-show-update-indicator");
	const timeFormat24h = useSetting("helium-time-format-24h");
	const [tempUnitFahrenheit, setTempUnitFahrenheit] = useState(false);
	const [cityName, setCityName] = useState("");
	const [citySearchResults, setCitySearchResults] = useState<
		Array<{ name: string; country: string; latitude: number; longitude: number }>
	>([]);
	const [showCityDropdown, setShowCityDropdown] = useState(false);
	const [statusWidgets, setStatusWidgets] = useState<WidgetConfig>({
		left: ["weather"],
		right: ["battery"]
	});
	const [dockEnabled, setDockEnabled] = useState(
		() => localStorage.getItem("helium-dock-enabled") === "true"
	);
	const [dockPreviewEnabled, setDockPreviewEnabled] = useState(true);
	const [dockIconOnly, setDockIconOnly] = useState(
		() => localStorage.getItem("helium-dock-icon-only") === "true"
	);
	const [dockSeparatorEnabled, setDockSeparatorEnabled] = useState(
		() => localStorage.getItem("helium-dock-separator-enabled") !== "false"
	);
	const [startIcon, setStartIcon] = useState(
		() => localStorage.getItem("helium-start-icon") || "default"
	);
	const [dockAdaptive, setDockAdaptive] = useState(
		() => localStorage.getItem("helium-dock-adaptive") === "true"
	);
	const [dockWinNumberEnabled, setDockWinNumberEnabled] = useState(
		() => localStorage.getItem("helium-dock-win-number-enabled") !== "false"
	);
	const [dockExtrasPosition, setDockExtrasPosition] = useState(
		() => localStorage.getItem("helium-dock-extras-position") || "off"
	);
	const [dockExtrasDrives, setDockExtrasDrives] = useState(
		() => localStorage.getItem("helium-dock-extras-drives") !== "false"
	);
	const [dockExtrasHiddenDrives, setDockExtrasHiddenDrives] = useState(
		() => localStorage.getItem("helium-dock-extras-hidden-drives") || ""
	);
	const [dockExtrasRecycleBin, setDockExtrasRecycleBin] = useState(
		() => localStorage.getItem("helium-dock-extras-recycle-bin") !== "false"
	);
	const [dockTaskView, setDockTaskView] = useState(
		() => localStorage.getItem("helium-dock-task-view") === "true"
	);
	const [dockExtrasFolders, setDockExtrasFolders] = useState(
		() => localStorage.getItem("helium-dock-extras-folders") ?? DEFAULT_ENABLED_FOLDERS
	);
	const [dockExtrasCustomFolders, setDockExtrasCustomFolders] = useState(
		() => localStorage.getItem("helium-dock-extras-custom-folders") || "[]"
	);
	const [dockMode, setDockMode] = useState(() => {
		const raw = localStorage.getItem("helium-dock-mode") || "smart";
		return raw === "auto-hide" ? "smart" : raw;
	});
	const [dockEdgeDelay, setDockEdgeDelay] = useState(() => {
		const val = localStorage.getItem("helium-dock-edge-delay");
		return val !== null ? parseInt(val) : 200;
	});
	const [notchMode, setNotchMode] = useState("fixed");
	const [notchEdgeDelay, setNotchEdgeDelay] = useState(() => {
		const val = localStorage.getItem("helium-notch-edge-delay");
		return val !== null ? parseInt(val) : 200;
	});
	const [notchWorkDelay, setNotchWorkDelay] = useState(() => {
		const val = localStorage.getItem("helium-notch-work-delay");
		if (val && val.trim().toLowerCase() === "never") return "never";
		const parsed = val !== null ? parseInt(val, 10) : 0;
		return Number.isFinite(parsed) ? String(Math.min(5000, Math.max(0, parsed))) : "0";
	});
	const [notchWorkLastDelayMs, setNotchWorkLastDelayMs] = useState(() => {
		const val = localStorage.getItem("helium-notch-work-delay");
		const parsed = val !== null ? parseInt(val, 10) : 0;
		return Number.isFinite(parsed) ? Math.min(5000, Math.max(0, parsed)) : 0;
	});
	const [notchPosition, setNotchPosition] = useState<"left" | "center" | "right">(() => {
		const val = localStorage.getItem("helium-notch-position");
		return val === "left" || val === "right" ? val : "center";
	});
	const [displays, setDisplays] = useState<DisplayInfo[]>([]);
	const [notchDisplay, setNotchDisplay] = useState(
		() => localStorage.getItem("helium-notch-display") || "primary"
	);
	const [dockDisplay, setDockDisplay] = useState(
		() => localStorage.getItem("helium-dock-display") || "primary"
	);
	const [dockIsolation, setDockIsolation] = useState(
		() => localStorage.getItem("helium-dock-isolation") === "true"
	);

	// Mouse & Radial Menu State
	const [mouseRadialEnabled, setMouseRadialEnabled] = useState(
		() => localStorage.getItem("helium-mouse-radial-enabled") !== "false"
	);
	const [mouseTriggerButton, setMouseTriggerButton] = useState(
		() => localStorage.getItem("helium-mouse-trigger-button") || "middle"
	);
	const [mouseTriggerMode, setMouseTriggerMode] = useState<"hold" | "click">(
		() => (localStorage.getItem("helium-mouse-trigger-mode") === "click" ? "click" : "hold")
	);
	const [mousePlacement, setMousePlacement] = useState<"cursor" | "center">(
		() => (localStorage.getItem("helium-mouse-placement") === "center" ? "center" : "cursor")
	);
	const [mouseMonitor, setMouseMonitor] = useState<"cursor" | "primary">(
		() => (localStorage.getItem("helium-mouse-monitor") === "primary" ? "primary" : "cursor")
	);
	const [mouseSelectionMode, setMouseSelectionMode] = useState<"area" | "cursor">(
		() => (localStorage.getItem("helium-mouse-selection-mode") === "cursor" ? "cursor" : "area")
	);
	const [mouseAreaWedges, setMouseAreaWedges] = useState(
		() => localStorage.getItem("helium-mouse-area-wedges") !== "false"
	);
	const [mouseInstantActivate, setMouseInstantActivate] = useState<"off" | "dwell">(
		() => (localStorage.getItem("helium-mouse-instant-activate") === "dwell" ? "dwell" : "off")
	);
	const [mouseInstantDwellMs, setMouseInstantDwellMs] = useState<number>(
		() => parseInt(localStorage.getItem("helium-mouse-instant-dwell-ms") || "220", 10)
	);
	const [mouseInstantSensitivity, setMouseInstantSensitivity] = useState<"low" | "medium" | "high">(
		() => {
			const s = localStorage.getItem("helium-mouse-instant-sensitivity");
			return s === "low" || s === "high" ? s : "medium";
		}
	);
	const [mouseNumberLaunch, setMouseNumberLaunch] = useState(
		() => localStorage.getItem("helium-mouse-number-launch") !== "false"
	);
	const [mouseNumberLabels, setMouseNumberLabels] = useState(
		() => localStorage.getItem("helium-mouse-number-labels") !== "false"
	);
	const [mouseWorkspacePeek, setMouseWorkspacePeek] = useState(
		() => localStorage.getItem("helium-mouse-workspace-peek") !== "false"
	);
	const [mouseWorkspacePeekStyle, setMouseWorkspacePeekStyle] = useState<"fan" | "ring">(
		() => (localStorage.getItem("helium-mouse-workspace-peek-style") === "ring" ? "ring" : "fan")
	);
	const [mouseWorkspacePeekDelayMs, setMouseWorkspacePeekDelayMs] = useState<number>(
		() => parseInt(localStorage.getItem("helium-mouse-workspace-peek-delay-ms") || "220", 10)
	);
	const [mouseGameModeEnabled, setMouseGameModeEnabled] = useState(
		() => localStorage.getItem("helium-mouse-game-mode-enabled") !== "false"
	);
	const [mouseGameModeScope, setMouseGameModeScope] = useState<"all" | "list">(
		() => (localStorage.getItem("helium-mouse-game-mode-scope") === "list" ? "list" : "all")
	);
	const [mouseGameModeBlockedApps, setMouseGameModeBlockedApps] = useState(
		() => localStorage.getItem("helium-mouse-game-mode-blocked-apps") || "csgo.exe, valorant.exe, league of legends.exe, dota2.exe"
	);
	const [mouseGameModeAutoDetect, setMouseGameModeAutoDetect] = useState(
		() => localStorage.getItem("helium-mouse-game-mode-auto-detect") !== "false"
	);
	const [mouseSoundEnabled, setMouseSoundEnabled] = useState(
		() => localStorage.getItem("helium-mouse-sound-enabled") !== "false"
	);
	const [mouseSoundVolume, setMouseSoundVolume] = useState<number>(
		() => parseInt(localStorage.getItem("helium-mouse-sound-volume") || "70", 10)
	);
	const [mouseMenuRadius, setMouseMenuRadius] = useState<number>(
		() => parseInt(localStorage.getItem("helium-mouse-menu-radius") || "126", 10)
	);
	const [mouseIconSize, setMouseIconSize] = useState<number>(
		() => parseInt(localStorage.getItem("helium-mouse-icon-size") || "56", 10)
	);
	const [mouseAppSpacing, setMouseAppSpacing] = useState<number>(
		() => parseInt(localStorage.getItem("helium-mouse-app-spacing") || "12", 10)
	);
	const [mouseBackdropOpacity, setMouseBackdropOpacity] = useState<number>(
		() => parseFloat(localStorage.getItem("helium-mouse-backdrop-opacity") || "0.75")
	);
	const [mouseHoverColor, setMouseHoverColor] = useState<string>(
		() => localStorage.getItem("helium-mouse-hover-color") || "#FFFFFF"
	);
	const [mouseActivationThreshold, setMouseActivationThreshold] = useState<number>(
		() => parseInt(localStorage.getItem("helium-mouse-activation-threshold") || "60", 10)
	);
	const [mouseShowLabels, setMouseShowLabels] = useState<boolean>(
		() => localStorage.getItem("helium-mouse-show-labels") !== "false"
	);
	const [mouseAlwaysShowLabels, setMouseAlwaysShowLabels] = useState<boolean>(
		() => localStorage.getItem("helium-mouse-always-show-labels") === "true"
	);
	const [mouseShowWorkspacePill, setMouseShowWorkspacePill] = useState<boolean>(
		() => localStorage.getItem("helium-mouse-show-workspace-pill") !== "false"
	);
	const [mouseOpenSound, setMouseOpenSound] = useState<string>(
		() => localStorage.getItem("helium-mouse-open-sound") || "sub-tick"
	);
	const [mouseHoverSound, setMouseHoverSound] = useState<string>(
		() => localStorage.getItem("helium-mouse-hover-sound") || "sub-tick"
	);

	// Converter State
	const [converterEnabled, setConverterEnabled] = useState(
		() => localStorage.getItem("helium-converter-enabled") !== "false"
	);
	const [converterTriggerKey, setConverterTriggerKey] = useState<
		"ctrl" | "alt" | "shift" | "right-drag"
	>(() => {
		const k = localStorage.getItem("helium-converter-trigger-key");
		return k === "alt" || k === "shift" || k === "right-drag" ? k : "ctrl";
	});
	const converterFlipKey = useSetting("helium-converter-flip-key");
	const [converterBrowserDrag, setConverterBrowserDrag] = useState(
		() => localStorage.getItem("helium-converter-browser-drag") !== "false"
	);
	const [converterOutputMode, setConverterOutputMode] = useState<"next-to-source" | "folder">(
		() => (localStorage.getItem("helium-converter-output-mode") === "folder" ? "folder" : "next-to-source")
	);
	const [converterOutputFolder, setConverterOutputFolder] = useState(
		() => localStorage.getItem("helium-converter-output-folder") || ""
	);
	const [converterExplorerMenu, setConverterExplorerMenu] = useState(
		() => localStorage.getItem("helium-converter-explorer-menu") === "true"
	);

	const lowBatteryThreshold = useSetting("helium-low-battery-threshold");

	// ── Translator state ──
	const [translatorEnabled, setTranslatorEnabled] = useState(
		() => localStorage.getItem("helium-translator-enabled") !== "false"
	);
	const [translatorEngine, setTranslatorEngine] = useState<"cloud" | "local">(() =>
		localStorage.getItem("helium-translator-engine") === "local" ? "local" : "cloud"
	);
	const [translatorProvider, setTranslatorProvider] = useState<"gemini" | "groq" | "openai" | "custom">(() => {
		const p = localStorage.getItem("helium-translator-provider");
		return p === "groq" || p === "openai" || p === "custom" ? p : "gemini";
	});
	const [translatorApiKey, setTranslatorApiKey] = useState("");
	const [translatorGroqApiKey, setTranslatorGroqApiKey] = useState("");
	const [translatorOpenaiApiKey, setTranslatorOpenaiApiKey] = useState("");
	const [translatorCustomApiUrl, setTranslatorCustomApiUrl] = useState(
		() => localStorage.getItem("helium-translator-custom-api-url") || ""
	);
	const [translatorCustomApiKey, setTranslatorCustomApiKey] = useState("");
	const [translatorCustomModel, setTranslatorCustomModel] = useState(
		() => localStorage.getItem("helium-translator-custom-model") || ""
	);
	const [translatorCustomApiFormat, setTranslatorCustomApiFormat] = useState<CustomApiFormat>(() =>
		parseCustomApiFormat(localStorage.getItem("helium-translator-custom-api-format"))
	);
	const [translatorTargetLanguage, setTranslatorTargetLanguage] = useState(
		() => localStorage.getItem("helium-translator-target-language") || "Arabic"
	);
	const [translatorOutputMode, setTranslatorOutputMode] = useState<"full" | "explain" | "summarize">(() => {
		const m = localStorage.getItem("helium-translator-output-mode");
		return m === "explain" || m === "summarize" ? m : "full";
	});
	const [translatorDisplayTarget, setTranslatorDisplayTarget] = useState<"floating" | "notch">(() =>
		localStorage.getItem("helium-translator-display-target") === "notch" ? "notch" : "floating"
	);
	const [translatorSelectAllFallback, setTranslatorSelectAllFallback] = useState(
		() => localStorage.getItem("helium-translator-select-all-fallback") !== "false"
	);
	const [translatorAutoPasteArToEn, setTranslatorAutoPasteArToEn] = useState(
		() => localStorage.getItem("helium-translator-auto-paste-ar-to-en") !== "false"
	);
	const [translatorHotkeyArToEn, setTranslatorHotkeyArToEn] = useState(
		() => localStorage.getItem("helium-translator-hotkey-ar-to-en") || "Ctrl+Alt+A"
	);
	const [translatorHotkeyAnyToAr, setTranslatorHotkeyAnyToAr] = useState(
		() => localStorage.getItem("helium-translator-hotkey-any-to-ar") || "Ctrl+Alt+X"
	);
	const [translatorHotkeyScreen, setTranslatorHotkeyScreen] = useState(
		() => localStorage.getItem("helium-translator-hotkey-screen") || "Ctrl+Alt+S"
	);
	const [translatorHotkeyFullpage, setTranslatorHotkeyFullpage] = useState(
		() => localStorage.getItem("helium-translator-hotkey-fullpage") || "Ctrl+Alt+W"
	);
	const [translatorHotkeyToggle, setTranslatorHotkeyToggle] = useState(
		() => localStorage.getItem("helium-translator-hotkey-toggle") || "Ctrl+Alt+Space"
	);
	const [translatorFontSize, setTranslatorFontSize] = useState(
		() => parseInt(localStorage.getItem("helium-translator-font-size") || "15", 10)
	);
	const [translatorCardTimeoutSec, setTranslatorCardTimeoutSec] = useState(
		() => parseInt(localStorage.getItem("helium-translator-card-timeout-sec") || "12", 10)
	);
	const [translatorOverlayOpacity, setTranslatorOverlayOpacity] = useState(
		() => parseInt(localStorage.getItem("helium-translator-overlay-opacity") || "88", 10)
	);
	const [translatorCustomPromptInplace, setTranslatorCustomPromptInplace] = useState(
		() => localStorage.getItem("helium-translator-custom-prompt-inplace") || ""
	);
	const [translatorCustomPromptQuick, setTranslatorCustomPromptQuick] = useState(
		() => localStorage.getItem("helium-translator-custom-prompt-quick") || ""
	);

	// ── AI Chat state ──
	const [aiChatEnabled, setAiChatEnabled] = useState(
		() => localStorage.getItem("helium-ai-chat-enabled") !== "false"
	);
	const [aiChatProvider, setAiChatProvider] = useState<
		"inherit" | "gemini" | "groq" | "openai" | "custom" | "local"
	>(() => {
		const s = localStorage.getItem("helium-ai-chat-provider");
		return s === "gemini" || s === "groq" || s === "openai" || s === "custom" || s === "local"
			? s
			: "inherit";
	});
	const [aiChatSystemPrompt, setAiChatSystemPrompt] = useState(
		() => localStorage.getItem("helium-ai-chat-system-prompt") || ""
	);
	const [localAiIdleTimeout, setLocalAiIdleTimeout] = useState<
		"0" | "60" | "300" | "600" | "900"
	>(() => {
		const s = localStorage.getItem("helium-local-ai-idle-timeout");
		return s === "60" || s === "300" || s === "600" || s === "900" ? s : "0";
	});
	const [voiceEnabled, setVoiceEnabled] = useState(
		() => localStorage.getItem("helium-voice-enabled") !== "false"
	);
	const [voiceEngine, setVoiceEngine] = useState<"local" | "groq">(() =>
		localStorage.getItem("helium-voice-engine") === "groq" ? "groq" : "local"
	);
	const [voiceModel, setVoiceModel] = useState<"base" | "small" | "turbo">(() => {
		const s = localStorage.getItem("helium-voice-model");
		return s === "small" || s === "turbo" ? s : "base";
	});
	const [voiceLanguage, setVoiceLanguage] = useState<"auto" | "ar" | "en" | "ar-en">(() => {
		const s = localStorage.getItem("helium-voice-language");
		return s === "ar" || s === "en" || s === "ar-en" ? s : "auto";
	});
	const [voiceHotkey, setVoiceHotkey] = useState(
		() => localStorage.getItem("helium-voice-hotkey") || "Win+Alt"
	);
	const [voiceAutoPaste, setVoiceAutoPaste] = useState(
		() => localStorage.getItem("helium-voice-auto-paste") !== "false"
	);
	const [voiceOutputMode, setVoiceOutputMode] = useState<"paste" | "shelf" | "note" | "task">(
		() => {
			const s = localStorage.getItem("helium-voice-output-mode");
			if (s === "paste" || s === "shelf" || s === "note" || s === "task") return s;
			return localStorage.getItem("helium-voice-auto-paste") === "false" ? "shelf" : "paste";
		}
	);
	const [voiceMultiHotkeys, setVoiceMultiHotkeys] = useState(
		() => localStorage.getItem("helium-voice-multi-hotkeys") === "true"
	);
	const [voiceHotkeyPaste, setVoiceHotkeyPaste] = useState(
		() => localStorage.getItem("helium-voice-hotkey-paste") || ""
	);
	const [voiceHotkeyShelf, setVoiceHotkeyShelf] = useState(
		() => localStorage.getItem("helium-voice-hotkey-shelf") || ""
	);
	const [voiceHotkeyNote, setVoiceHotkeyNote] = useState(
		() => localStorage.getItem("helium-voice-hotkey-note") || ""
	);
	const [voiceHotkeyTask, setVoiceHotkeyTask] = useState(
		() => localStorage.getItem("helium-voice-hotkey-task") || ""
	);
	const [voiceTriggerMode, setVoiceTriggerMode] = useState<"toggle" | "hold">(() =>
		localStorage.getItem("helium-voice-trigger-mode") === "hold" ? "hold" : "toggle"
	);

	// ── Tasks & Notes state ──
	const [tasksEnabled, setTasksEnabled] = useState(
		() => localStorage.getItem("helium-tasks-enabled") !== "false"
	);
	const [tasksDefaultTab, setTasksDefaultTab] = useState<"tasks" | "notes" | "remember">(() => {
		const v = localStorage.getItem("helium-tasks-default-tab");
		return v === "notes" || v === "remember" ? v : "tasks";
	});
	const [tasksShowTasksTab, setTasksShowTasksTab] = useState(
		() => localStorage.getItem("helium-tasks-show-tasks") !== "false"
	);
	const [tasksShowNotesTab, setTasksShowNotesTab] = useState(
		() => localStorage.getItem("helium-tasks-show-notes") !== "false"
	);
	const [tasksShowQuickAdd, setTasksShowQuickAdd] = useState(
		() => localStorage.getItem("helium-tasks-show-quick-add") !== "false"
	);
	const [tasksShowCompleted, setTasksShowCompleted] = useState(
		() => localStorage.getItem("helium-tasks-show-completed") !== "false"
	);
	const [tasksShowTaskNotes, setTasksShowTaskNotes] = useState(
		() => localStorage.getItem("helium-tasks-show-task-notes") !== "false"
	);
	const [tasksShowSourceBadge, setTasksShowSourceBadge] = useState(
		() => localStorage.getItem("helium-tasks-show-source-badge") !== "false"
	);
	const [tasksDensity, setTasksDensity] = useState<"comfortable" | "compact">(() =>
		localStorage.getItem("helium-tasks-density") === "compact" ? "compact" : "comfortable"
	);
	const [tasksDefaultSource, setTasksDefaultSource] = useState<"auto" | "local" | "google" | "notion">(() => {
		const v = localStorage.getItem("helium-tasks-default-source");
		return v === "local" || v === "google" || v === "notion" ? v : "auto";
	});
	const [tasksAutoSync, setTasksAutoSync] = useState(
		() => localStorage.getItem("helium-tasks-auto-sync") !== "false"
	);
	const [tasksSyncIntervalSec, setTasksSyncIntervalSec] = useState(
		() => parseInt(localStorage.getItem("helium-tasks-sync-interval") || "120", 10) || 120
	);
	const [tasksNotionToken, setTasksNotionToken] = useState("");
	const [tasksNotionTasksDb, setTasksNotionTasksDb] = useState(
		() => localStorage.getItem("helium-tasks-notion-tasks-db") || ""
	);
	const [tasksNotionNotesDb, setTasksNotionNotesDb] = useState(
		() => localStorage.getItem("helium-tasks-notion-notes-db") || ""
	);
	const [tasksGoogleClientId, setTasksGoogleClientId] = useState(
		() => localStorage.getItem("helium-tasks-google-client-id") || ""
	);
	const [tasksGoogleClientSecret, setTasksGoogleClientSecret] = useState("");
	const [tasksGoogleListId, setTasksGoogleListId] = useState(
		() => localStorage.getItem("helium-tasks-google-list-id") || "@default"
	);
	const [updateStatus, setUpdateStatus] = useState<
		"idle" | "checking" | "available" | "uptodate" | "error" | "downloading" | "installing"
	>("idle");
	const [updateVersion, setUpdateVersion] = useState("");
	const [appVersion, setAppVersion] = useState("");
	const [autoUpdate, setAutoUpdate] = useState(
		() => localStorage.getItem("helium-auto-update") === "true"
	);
	const [scale, setScale] = useState(() =>
		parseFloat(localStorage.getItem("helium-scale") || "1.0")
	);
	const [themeMode, setThemeMode] = useState(
		() => localStorage.getItem("helium-theme-mode") || "dark"
	);
	const [themeColor, setThemeColor] = useState(
		() => localStorage.getItem("helium-theme-color") || "#007aff"
	);
	const [themeOpacity, setThemeOpacity] = useState(() => {
		const val = localStorage.getItem("helium-theme-opacity");
		return val !== null ? parseFloat(val) : 0.8;
	});
	const [themeSaturation, setThemeSaturation] = useState(() => {
		const val = localStorage.getItem("helium-theme-saturation");
		return val !== null ? parseFloat(val) : 0.5;
	});
	const [themeBrightness, setThemeBrightness] = useState(() => {
		const val = localStorage.getItem("helium-theme-brightness");
		return val !== null ? parseFloat(val) : 0.15;
	});
	const [exportStatus, setExportStatus] = useState<"idle" | "exporting" | "success" | "error">(
		"idle"
	);
	const [importStatus, setImportStatus] = useState<"idle" | "importing" | "success" | "error">(
		"idle"
	);

	// ── Load all settings from backend + localStorage ──
	const loadAllSettings = useCallback(async () => {
		try {
			const settings: Record<string, string> = await invoke("load_settings");
			if (await reloadIfMirrorWasStale(settings)) return;
			settingsStore.hydrate(settings);
			const getVal = (key: string) => {
				const val = settings[key];
				if (val !== undefined && val !== null) return String(val);
				return localStorage.getItem(key);
			};

			const apply = <T>(
				val: string | null,
				setter: (v: T) => void,
				transform: (v: string) => T
			) => {
				if (val !== null) setter(transform(val));
			};

			apply(getVal("helium-weather-enabled"), setWeatherEnabled, readBool);
			apply(getVal("helium-calendar-enabled"), setCalendarEnabled, readBool);
			apply(getVal("helium-timer-sound-enabled"), setTimerSoundEnabled, readBool);
			apply(getVal("helium-music-mode-enabled"), setMusicModeEnabled, readBool);
			apply(getVal("helium-notch-remember-panel") ?? getVal("helium-notch-click-to-open"),
				setNotchRememberPanel, readBool);
			apply(getVal("helium-notch-default-panel"), setNotchDefaultPanel, (v) =>
				v === "command-center" || v === "prayer" || v === "tasks" || v === "ai-chat"
					? v
					: "calendar"
			);
			apply(getVal("helium-music-compact-notch"), setMusicCompactNotch, readBool);
			apply(getVal("helium-shelf-persist"), setShelfPersist, readBool);
			apply(getVal("helium-media-ambience-enabled"), setMediaAmbienceEnabled, readBool);
			apply(getVal("helium-media-compact-glow-enabled"), setMediaCompactGlowEnabled, readBool);
			apply(getVal("helium-auto-update"), setAutoUpdate, readBool);
			apply(getVal("helium-dock-enabled"), setDockEnabled, readBool);
			apply(getVal("helium-dock-preview-enabled"), setDockPreviewEnabled, readBool);
			apply(getVal("helium-dock-icon-only"), setDockIconOnly, readBool);
			apply(getVal("helium-dock-separator-enabled"), setDockSeparatorEnabled, readBool);
			apply(getVal("helium-start-icon"), setStartIcon, (v) => v);
			apply(getVal("helium-dock-adaptive"), setDockAdaptive, readBool);
			apply(getVal("helium-dock-win-number-enabled"), setDockWinNumberEnabled, readBool);
			apply(getVal("helium-dock-extras-position"), setDockExtrasPosition, (v) => v);
			apply(getVal("helium-dock-extras-drives"), setDockExtrasDrives, readBool);
			apply(getVal("helium-dock-extras-recycle-bin"), setDockExtrasRecycleBin, readBool);
			apply(getVal("helium-dock-task-view"), setDockTaskView, readBool);
			apply(getVal("helium-dock-extras-hidden-drives"), setDockExtrasHiddenDrives, (v) => v);
			apply(getVal("helium-dock-extras-folders"), setDockExtrasFolders, (v) => v);
			apply(getVal("helium-dock-extras-custom-folders"), setDockExtrasCustomFolders, (v) => v);

			apply(getVal("helium-temp-unit"), setTempUnitFahrenheit, (v) => v === "fahrenheit");
			apply(getVal("helium-scale"), setScale, parseFloat);

			apply(getVal("helium-notch-mode"), setNotchMode, (v) => (v === "auto-hide" ? "smart" : v));
			apply(getVal("helium-notch-edge-delay"), setNotchEdgeDelay, parseInt);
			const rawWorkDelay = getVal("helium-notch-work-delay");
			if (typeof rawWorkDelay === "string") {
				if (rawWorkDelay.trim().toLowerCase() === "never") {
					setNotchWorkDelay("never");
				} else {
					const parsed = parseInt(rawWorkDelay, 10);
					const clamped = Number.isFinite(parsed) ? Math.min(5000, Math.max(0, parsed)) : 0;
					setNotchWorkLastDelayMs(clamped);
					setNotchWorkDelay(String(clamped));
				}
			}
			apply(getVal("helium-notch-position"), setNotchPosition, (v) =>
				v === "left" || v === "right" ? v : "center"
			);
			apply(getVal("helium-dock-mode"), setDockMode, (v) => (v === "auto-hide" ? "smart" : v));
			apply(getVal("helium-dock-edge-delay"), setDockEdgeDelay, parseInt);
			apply(getVal("helium-notch-display"), setNotchDisplay, (v) => v);
			apply(getVal("helium-dock-display"), setDockDisplay, (v) => v);
			apply(getVal("helium-dock-isolation"), setDockIsolation, readBool);

			// Mouse & Radial Menu Settings
			apply(getVal("helium-mouse-radial-enabled"), setMouseRadialEnabled, readBool);
			apply(getVal("helium-mouse-trigger-button"), setMouseTriggerButton, (v) => v);
			apply(getVal("helium-mouse-trigger-mode"), setMouseTriggerMode, (v) => v === "click" ? "click" : "hold");
			apply(getVal("helium-mouse-placement"), setMousePlacement, (v) => v === "center" ? "center" : "cursor");
			apply(getVal("helium-mouse-monitor"), setMouseMonitor, (v) => v === "primary" ? "primary" : "cursor");
			apply(getVal("helium-mouse-selection-mode"), setMouseSelectionMode, (v) => v === "cursor" ? "cursor" : "area");
			apply(getVal("helium-mouse-area-wedges"), setMouseAreaWedges, (v) => v !== "false");
			apply(getVal("helium-mouse-instant-activate"), setMouseInstantActivate, (v) => v === "dwell" ? "dwell" : "off");
			apply(getVal("helium-mouse-instant-dwell-ms"), setMouseInstantDwellMs, parseInt);
			apply(getVal("helium-mouse-instant-sensitivity"), setMouseInstantSensitivity, (v) => v === "low" || v === "high" ? v : "medium");
			apply(getVal("helium-mouse-number-launch"), setMouseNumberLaunch, (v) => v !== "false");
			apply(getVal("helium-mouse-number-labels"), setMouseNumberLabels, (v) => v !== "false");
			apply(getVal("helium-mouse-workspace-peek"), setMouseWorkspacePeek, (v) => v !== "false");
			apply(getVal("helium-mouse-workspace-peek-style"), setMouseWorkspacePeekStyle, (v) => v === "ring" ? "ring" : "fan");
			apply(getVal("helium-mouse-workspace-peek-delay-ms"), setMouseWorkspacePeekDelayMs, parseInt);
			apply(getVal("helium-mouse-game-mode-enabled"), setMouseGameModeEnabled, (v) => v !== "false");
			apply(getVal("helium-mouse-game-mode-scope"), setMouseGameModeScope, (v) => v === "list" ? "list" : "all");
			apply(getVal("helium-mouse-game-mode-blocked-apps"), setMouseGameModeBlockedApps, (v) => v);
			apply(getVal("helium-mouse-game-mode-auto-detect"), setMouseGameModeAutoDetect, (v) => v !== "false");
			apply(getVal("helium-mouse-sound-enabled"), setMouseSoundEnabled, (v) => v !== "false");
			apply(getVal("helium-mouse-sound-volume"), setMouseSoundVolume, parseInt);
			apply(getVal("helium-mouse-menu-radius"), setMouseMenuRadius, parseInt);
			apply(getVal("helium-mouse-icon-size"), setMouseIconSize, parseInt);
			apply(getVal("helium-mouse-app-spacing"), setMouseAppSpacing, parseInt);
			apply(getVal("helium-mouse-backdrop-opacity"), setMouseBackdropOpacity, parseFloat);
			apply(getVal("helium-mouse-hover-color"), setMouseHoverColor, (v) => v);
			apply(getVal("helium-mouse-activation-threshold"), setMouseActivationThreshold, parseInt);
			apply(getVal("helium-mouse-show-labels"), setMouseShowLabels, (v) => v !== "false");
			apply(getVal("helium-mouse-always-show-labels"), setMouseAlwaysShowLabels, readBool);
			apply(getVal("helium-mouse-show-workspace-pill"), setMouseShowWorkspacePill, (v) => v !== "false");
			apply(getVal("helium-mouse-open-sound"), setMouseOpenSound, (v) => v);
			apply(getVal("helium-mouse-hover-sound"), setMouseHoverSound, (v) => v);

			// Converter Settings
			apply(getVal("helium-converter-enabled"), setConverterEnabled, (v) => v !== "false");
			apply(getVal("helium-converter-trigger-key"), setConverterTriggerKey, (v) =>
				v === "alt" || v === "shift" || v === "right-drag" ? v : "ctrl"
			);
			apply(getVal("helium-converter-browser-drag"), setConverterBrowserDrag, (v) => v !== "false");
			apply(getVal("helium-converter-output-mode"), setConverterOutputMode, (v) =>
				v === "folder" ? "folder" : "next-to-source"
			);
			apply(getVal("helium-converter-output-folder"), setConverterOutputFolder, (v) => v);
			apply(getVal("helium-converter-explorer-menu"), setConverterExplorerMenu, readBool);

			const savedCity = getVal("helium-weather-city");
			if (savedCity) setCityName(savedCity);

			apply(getVal("helium-prayer-enabled"), setPrayerEnabled, readBool);
			apply(getVal("helium-prayer-city"), setPrayerCity, (v) => v);
			apply(getVal("helium-prayer-country"), setPrayerCountry, (v) => v);
			apply(getVal("helium-prayer-location-mode"), setPrayerLocationMode, (v) => (v === "manual" ? "manual" : "auto"));
			apply(getVal("helium-prayer-method"), setPrayerMethod, (v) => v);
			apply(getVal("helium-prayer-time-offset"), setPrayerTimeOffset, (v) => v);
			apply(getVal("helium-prayer-alert-type"), setPrayerAlertType, (v) => v);
			apply(getVal("helium-prayer-pre-alert"), setPrayerPreAlert, readBool);
			apply(getVal("helium-prayer-notch-popup"), setPrayerNotchPopup, readBool);
			apply(getVal("helium-prayer-lat"), setPrayerLat, (v) => v);
			apply(getVal("helium-prayer-lon"), setPrayerLon, (v) => v);
			apply(getVal("helium-notifications-enabled"), setNotificationsEnabled, readBool);
			apply(getVal("helium-notifications-silent"), setNotificationsSilent, readBool);
			apply(getVal("helium-notifications-notch-enabled"), setNotificationsNotchEnabled, readBool);

			apply(getVal("helium-theme-mode"), setThemeMode, (v) => v);
			apply(getVal("helium-theme-color"), setThemeColor, (v) => v);
			apply(getVal("helium-theme-opacity"), setThemeOpacity, parseFloat);
			apply(getVal("helium-theme-saturation"), setThemeSaturation, parseFloat);
			apply(getVal("helium-theme-brightness"), setThemeBrightness, parseFloat);

			apply(getVal("helium-translator-enabled"), setTranslatorEnabled, (v) => v !== "false");
			apply(getVal("helium-translator-engine"), setTranslatorEngine, (v) => (v === "local" ? "local" : "cloud"));
			apply(getVal("helium-translator-provider"), setTranslatorProvider, (v) =>
				v === "groq" || v === "openai" || v === "custom" ? v : "gemini"
			);
			apply(getVal("helium-translator-api-key"), setTranslatorApiKey, (v) => v);
			apply(getVal("helium-translator-groq-api-key"), setTranslatorGroqApiKey, (v) => v);
			apply(getVal("helium-translator-openai-api-key"), setTranslatorOpenaiApiKey, (v) => v);
			apply(getVal("helium-translator-custom-api-url"), setTranslatorCustomApiUrl, (v) => v);
			apply(getVal("helium-translator-custom-api-key"), setTranslatorCustomApiKey, (v) => v);
			apply(getVal("helium-translator-custom-model"), setTranslatorCustomModel, (v) => v);
			apply(getVal("helium-translator-custom-api-format"), setTranslatorCustomApiFormat, parseCustomApiFormat);
			apply(getVal("helium-translator-target-language"), setTranslatorTargetLanguage, (v) => v);
			apply(getVal("helium-translator-output-mode"), setTranslatorOutputMode, (v) =>
				v === "explain" || v === "summarize" ? v : "full"
			);
			apply(getVal("helium-translator-display-target"), setTranslatorDisplayTarget, (v) =>
				v === "notch" ? "notch" : "floating"
			);
			apply(getVal("helium-translator-select-all-fallback"), setTranslatorSelectAllFallback, (v) => v !== "false");
			apply(getVal("helium-translator-auto-paste-ar-to-en"), setTranslatorAutoPasteArToEn, (v) => v !== "false");
			apply(getVal("helium-translator-hotkey-ar-to-en"), setTranslatorHotkeyArToEn, (v) => v);
			apply(getVal("helium-translator-hotkey-any-to-ar"), setTranslatorHotkeyAnyToAr, (v) => v);
			apply(getVal("helium-translator-hotkey-screen"), setTranslatorHotkeyScreen, (v) => v);
			apply(getVal("helium-translator-hotkey-fullpage"), setTranslatorHotkeyFullpage, (v) => v);
			apply(getVal("helium-translator-hotkey-toggle"), setTranslatorHotkeyToggle, (v) => v);
			apply(getVal("helium-translator-font-size"), setTranslatorFontSize, (v) => parseInt(v, 10) || 15);
			apply(getVal("helium-translator-card-timeout-sec"), setTranslatorCardTimeoutSec, (v) => parseInt(v, 10) || 12);
			apply(getVal("helium-translator-overlay-opacity"), setTranslatorOverlayOpacity, (v) => parseInt(v, 10) || 88);
			apply(getVal("helium-translator-custom-prompt-inplace"), setTranslatorCustomPromptInplace, (v) => v);
			apply(getVal("helium-translator-custom-prompt-quick"), setTranslatorCustomPromptQuick, (v) => v);

			apply(getVal("helium-ai-chat-enabled"), setAiChatEnabled, (v) => v !== "false");
			apply(getVal("helium-ai-chat-provider"), setAiChatProvider, (v) =>
				v === "gemini" || v === "groq" || v === "openai" || v === "custom" || v === "local"
					? v
					: "inherit"
			);
			apply(getVal("helium-ai-chat-system-prompt"), setAiChatSystemPrompt, (v) => v);
			apply(getVal("helium-local-ai-idle-timeout"), setLocalAiIdleTimeout, (v) =>
				v === "60" || v === "300" || v === "600" || v === "900" ? v : "0"
			);
			apply(getVal("helium-voice-enabled"), setVoiceEnabled, (v) => v !== "false");
			apply(getVal("helium-voice-engine"), setVoiceEngine, (v) => (v === "groq" ? "groq" : "local"));
			apply(getVal("helium-voice-model"), setVoiceModel, (v) =>
				v === "small" || v === "turbo" ? v : "base"
			);
			apply(getVal("helium-voice-language"), setVoiceLanguage, (v) =>
				v === "ar" || v === "en" || v === "ar-en" ? v : "auto"
			);
			apply(getVal("helium-voice-hotkey"), setVoiceHotkey, (v) => v || "Win+Alt");
			apply(getVal("helium-voice-auto-paste"), setVoiceAutoPaste, (v) => v !== "false");
			apply(getVal("helium-voice-output-mode"), setVoiceOutputMode, (v) =>
				v === "shelf" || v === "note" || v === "task" ? v : "paste"
			);
			apply(getVal("helium-voice-multi-hotkeys"), setVoiceMultiHotkeys, (v) => v === "true");
			apply(getVal("helium-voice-hotkey-paste"), setVoiceHotkeyPaste, (v) => v || "");
			apply(getVal("helium-voice-hotkey-shelf"), setVoiceHotkeyShelf, (v) => v || "");
			apply(getVal("helium-voice-hotkey-note"), setVoiceHotkeyNote, (v) => v || "");
			apply(getVal("helium-voice-hotkey-task"), setVoiceHotkeyTask, (v) => v || "");
			apply(getVal("helium-voice-trigger-mode"), setVoiceTriggerMode, (v) =>
				v === "hold" ? "hold" : "toggle"
			);

			apply(getVal("helium-tasks-enabled"), setTasksEnabled, (v) => v !== "false");
			apply(getVal("helium-tasks-default-tab"), setTasksDefaultTab, (v) =>
				v === "notes" || v === "remember" ? v : "tasks"
			);
			apply(getVal("helium-tasks-show-tasks"), setTasksShowTasksTab, (v) => v !== "false");
			apply(getVal("helium-tasks-show-notes"), setTasksShowNotesTab, (v) => v !== "false");
			apply(getVal("helium-tasks-show-quick-add"), setTasksShowQuickAdd, (v) => v !== "false");
			apply(getVal("helium-tasks-show-completed"), setTasksShowCompleted, (v) => v !== "false");
			apply(getVal("helium-tasks-show-task-notes"), setTasksShowTaskNotes, (v) => v !== "false");
			apply(getVal("helium-tasks-show-source-badge"), setTasksShowSourceBadge, (v) => v !== "false");
			apply(getVal("helium-tasks-density"), setTasksDensity, (v) =>
				v === "compact" ? "compact" : "comfortable"
			);
			apply(getVal("helium-tasks-default-source"), setTasksDefaultSource, (v) =>
				v === "local" || v === "google" || v === "notion" ? v : "auto"
			);
			apply(getVal("helium-tasks-auto-sync"), setTasksAutoSync, (v) => v !== "false");
			apply(getVal("helium-tasks-sync-interval"), setTasksSyncIntervalSec, (v) => parseInt(v, 10) || 120);
			apply(getVal("helium-tasks-notion-token"), setTasksNotionToken, (v) => v);
			apply(getVal("helium-tasks-notion-tasks-db"), setTasksNotionTasksDb, (v) => v);
			apply(getVal("helium-tasks-notion-notes-db"), setTasksNotionNotesDb, (v) => v);
			apply(getVal("helium-tasks-google-client-id"), setTasksGoogleClientId, (v) => v);
			apply(getVal("helium-tasks-google-client-secret"), setTasksGoogleClientSecret, (v) => v);
			apply(getVal("helium-tasks-google-list-id"), setTasksGoogleListId, (v) => v || "@default");

			const widgetsVal = getVal("helium-status-widgets");
			if (widgetsVal) {
				try {
					const parsed = JSON.parse(widgetsVal);
					if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
						setStatusWidgets(parsed);
					}
				} catch {}
			}
		} catch (e) {
			console.error("Failed to load settings:", e);
		}
	}, []);

	const saveSetting = (key: string, value: string | null): Promise<boolean> => {
		pendingLocalWrites.current[key] = { value, until: Date.now() + 900 };
		settingsStore.setLocal(key, value, { persist: false });
		const operation = saveQueue.current.then(async () => {
			if (saveFailed.current) return false;
			try {
				await invoke<void>("save_setting", { key, value });
			} catch (error) {
				console.error(`Failed to save ${key}:`, error);
				saveFailed.current = true;
				sessionStorage.setItem("helium-settings-save-error", "true");
				setSaveError(true);
				window.setTimeout(() => window.location.reload(), 0);
				return false;
			}
			try {
				if (value === null || isSensitiveSettingKey(key)) localStorage.removeItem(key);
				else localStorage.setItem(key, value);
				sessionStorage.removeItem("helium-settings-save-error");
			} catch (error) {
				console.warn("Settings mirror update failed:", error);
			}
			setSaveError(false);
			return true;
		});
		saveQueue.current = operation.then(() => {});
		return operation;
	};

	const saveSettingDebounced = (key: string, value: string | null, delayMs = 90) => {
		pendingLocalWrites.current[key] = { value, until: Date.now() + Math.max(1200, delayMs + 900) };
		settingsStore.setLocal(key, value, { persist: false });
		try {
			if (value === null || isSensitiveSettingKey(key)) localStorage.removeItem(key);
			else localStorage.setItem(key, value);
		} catch {}
		const existing = debouncedSaveTimers.current[key];
		if (existing !== undefined) {
			window.clearTimeout(existing);
		}
		debouncedSaveTimers.current[key] = window.setTimeout(() => {
			delete debouncedSaveTimers.current[key];
			void saveSetting(key, value);
		}, delayMs);
	};

	useEffect(() => {
		return () => {
			for (const timerId of Object.values(debouncedSaveTimers.current)) {
				window.clearTimeout(timerId);
			}
		};
	}, []);

	const saveLocation = (key: "helium-weather-lat" | "helium-weather-lon", value: string | null): Promise<boolean> => {
		const operation = saveQueue.current.then(async () => {
			if (saveFailed.current) return false;
			try {
				await invoke<void>("save_setting", { key, value });
			} catch (error) {
				console.error(`Failed to save ${key}:`, error);
				saveFailed.current = true;
				sessionStorage.setItem("helium-settings-save-error", "true");
				setSaveError(true);
				window.setTimeout(() => window.location.reload(), 0);
				return false;
			}
			try {
				localStorage.removeItem(key);
				sessionStorage.removeItem("helium-settings-save-error");
			} catch (error) {
				console.warn("Settings mirror cleanup failed:", error);
			}
			setSaveError(false);
			return true;
		});
		saveQueue.current = operation.then(() => {});
		return operation;
	};

	const dismissSaveError = () => {
		sessionStorage.removeItem("helium-settings-save-error");
		setSaveError(false);
	};

	// ── Initialize on mount ──
	useEffect(() => {
		const unsubStoreSync = subscribeTauriSettingsSync(settingsStore);
		loadAllSettings();

		invoke<DisplayInfo[]>("get_available_displays")
			.then((disps) => {
				setDisplays(disps);
				if (disps.length === 1) {
					if (localStorage.getItem("helium-notch-display") !== "primary") {
						setNotchDisplay("primary");
						try {
							localStorage.setItem("helium-notch-display", "primary");
						} catch {}
						invoke<void>("save_setting", {
							key: "helium-notch-display",
							value: "primary"
						}).catch(() => {});
					}
					if (localStorage.getItem("helium-dock-display") !== "primary") {
						setDockDisplay("primary");
						try {
							localStorage.setItem("helium-dock-display", "primary");
						} catch {}
						invoke<void>("save_setting", {
							key: "helium-dock-display",
							value: "primary"
						}).catch(() => {});
					}
				}
			})
			.catch(() => {});

		invoke<boolean>("get_autostart_enabled")
			.then(setAutostart)
			.catch(() => {});

		getVersion()
			.then((ver) => setAppVersion(ver || "3.1.2"))
			.catch(() => setAppVersion("3.1.2"));

		checkForUpdates(false);
		return unsubStoreSync;
	}, []);

	// ── Sync settings from other windows ──
	useSettingsSync({
		"helium-dock-display": setDockDisplay,
		"helium-notch-display": setNotchDisplay,
		"helium-dock-mode": setDockMode,
		"helium-dock-edge-delay": setDockEdgeDelay,
		"helium-notch-mode": setNotchMode,
		"helium-notch-edge-delay": setNotchEdgeDelay,
		"helium-notch-work-delay": (v: unknown) => {
			if (typeof v === "string" && v.trim().toLowerCase() === "never") {
				setNotchWorkDelay("never");
				return;
			}
			const parsed = typeof v === "number" ? v : parseInt(String(v), 10);
			const clamped = Number.isFinite(parsed) ? Math.min(5000, Math.max(0, Math.round(parsed))) : 2000;
			setNotchWorkLastDelayMs(clamped);
			setNotchWorkDelay(String(clamped));
		},
		"helium-notch-position": (v: unknown) =>
			setNotchPosition(v === "left" || v === "right" ? v : "center"),
		"helium-dock-enabled": setDockEnabled,
		"helium-dock-icon-only": setDockIconOnly,
		"helium-dock-separator-enabled": setDockSeparatorEnabled,
		"helium-start-icon": setStartIcon,
		"helium-dock-preview-enabled": setDockPreviewEnabled,
		"helium-dock-adaptive": setDockAdaptive,
		"helium-dock-win-number-enabled": setDockWinNumberEnabled,
		"helium-dock-extras-position": setDockExtrasPosition,
		"helium-dock-extras-drives": setDockExtrasDrives,
		"helium-dock-extras-recycle-bin": setDockExtrasRecycleBin,
		"helium-dock-task-view": setDockTaskView,
		"helium-dock-extras-hidden-drives": setDockExtrasHiddenDrives,
		"helium-dock-extras-folders": setDockExtrasFolders,
		"helium-dock-extras-custom-folders": setDockExtrasCustomFolders,
		"helium-weather-enabled": setWeatherEnabled,
		"helium-calendar-enabled": setCalendarEnabled,
		"helium-prayer-enabled": setPrayerEnabled,
		"helium-prayer-city": (v: unknown) => setPrayerCity(String(v ?? "")),
		"helium-prayer-country": (v: unknown) => setPrayerCountry(String(v ?? "")),
		"helium-prayer-location-mode": (v: unknown) => setPrayerLocationMode(v === "manual" ? "manual" : "auto"),
		"helium-prayer-method": (v: unknown) => setPrayerMethod(String(v ?? "5")),
		"helium-prayer-time-offset": (v: unknown) => setPrayerTimeOffset(String(v ?? "0")),
		"helium-prayer-alert-type": (v: unknown) =>
			setPrayerAlertType(String(v ?? "sound_notification")),
		"helium-prayer-pre-alert": setPrayerPreAlert,
		"helium-prayer-notch-popup": setPrayerNotchPopup,
		"helium-prayer-lat": (v: unknown) => setPrayerLat(String(v ?? "")),
		"helium-prayer-lon": (v: unknown) => setPrayerLon(String(v ?? "")),
		"helium-notifications-enabled": (v: unknown) => setNotificationsEnabled(v !== false && v !== "false"),
		"helium-notifications-silent": (v: unknown) => setNotificationsSilent(v === true || v === "true"),
		"helium-notifications-notch-enabled": (v: unknown) => setNotificationsNotchEnabled(v !== false && v !== "false"),
		"helium-timer-sound-enabled": setTimerSoundEnabled,
		"helium-music-mode-enabled": setMusicModeEnabled,
		"helium-notch-remember-panel": setNotchRememberPanel,
		"helium-notch-default-panel": (v: unknown) =>
			setNotchDefaultPanel(
				v === "command-center" || v === "prayer" || v === "tasks" || v === "ai-chat"
					? (v as "command-center" | "prayer" | "tasks" | "ai-chat")
					: "calendar"
			),
		"helium-music-compact-notch": setMusicCompactNotch,
		"helium-media-ambience-enabled": setMediaAmbienceEnabled,
		"helium-media-compact-glow-enabled": setMediaCompactGlowEnabled,
		"helium-media-layout": setMediaLayout,
		"helium-scale": setScale,
		"helium-autostart": (v: unknown) => setAutostart(Boolean(v)),
		"helium-temp-unit": (v) => setTempUnitFahrenheit(v === "fahrenheit"),
		"helium-auto-update": setAutoUpdate,
		"helium-theme-mode": setThemeMode,
		"helium-theme-color": setThemeColor,
		"helium-theme-opacity": setThemeOpacity,
		"helium-theme-saturation": setThemeSaturation,
		"helium-theme-brightness": setThemeBrightness,
		"helium-weather-city": (v) => setCityName(v || ""),

		// Mouse & Radial Settings Sync
		"helium-mouse-radial-enabled": setMouseRadialEnabled,
		"helium-mouse-trigger-button": setMouseTriggerButton,
		"helium-mouse-trigger-mode": (v: unknown) => setMouseTriggerMode(v === "click" ? "click" : "hold"),
		"helium-mouse-placement": (v: unknown) => setMousePlacement(v === "center" ? "center" : "cursor"),
		"helium-mouse-monitor": (v: unknown) => setMouseMonitor(v === "primary" ? "primary" : "cursor"),
		"helium-mouse-selection-mode": (v: unknown) => setMouseSelectionMode(v === "cursor" ? "cursor" : "area"),
		"helium-mouse-area-wedges": setMouseAreaWedges,
		"helium-mouse-instant-activate": (v: unknown) => setMouseInstantActivate(v === "dwell" ? "dwell" : "off"),
		"helium-mouse-instant-dwell-ms": setMouseInstantDwellMs,
		"helium-mouse-instant-sensitivity": (v: unknown) => setMouseInstantSensitivity(v === "low" || v === "high" ? v : "medium"),
		"helium-mouse-number-launch": setMouseNumberLaunch,
		"helium-mouse-number-labels": setMouseNumberLabels,
		"helium-mouse-workspace-peek": setMouseWorkspacePeek,
		"helium-mouse-workspace-peek-style": (v: unknown) => setMouseWorkspacePeekStyle(v === "ring" ? "ring" : "fan"),
		"helium-mouse-workspace-peek-delay-ms": setMouseWorkspacePeekDelayMs,
		"helium-mouse-game-mode-enabled": setMouseGameModeEnabled,
		"helium-mouse-game-mode-scope": (v: unknown) => setMouseGameModeScope(v === "list" ? "list" : "all"),
		"helium-mouse-game-mode-blocked-apps": setMouseGameModeBlockedApps,
		"helium-mouse-game-mode-auto-detect": setMouseGameModeAutoDetect,
		"helium-mouse-sound-enabled": setMouseSoundEnabled,

		// Translator Settings Sync
		"helium-translator-enabled": setTranslatorEnabled,
		"helium-translator-engine": (v: unknown) => setTranslatorEngine(v === "local" ? "local" : "cloud"),
		"helium-translator-provider": (v: unknown) =>
			setTranslatorProvider(v === "groq" || v === "openai" || v === "custom" ? v : "gemini"),
		"helium-translator-api-key": setTranslatorApiKey,
		"helium-translator-groq-api-key": setTranslatorGroqApiKey,
		"helium-translator-openai-api-key": setTranslatorOpenaiApiKey,
		"helium-translator-custom-api-url": setTranslatorCustomApiUrl,
		"helium-translator-custom-api-key": setTranslatorCustomApiKey,
		"helium-translator-custom-model": setTranslatorCustomModel,
		"helium-translator-custom-api-format": (v: unknown) =>
			setTranslatorCustomApiFormat(parseCustomApiFormat(v)),
		"helium-translator-target-language": setTranslatorTargetLanguage,
		"helium-translator-output-mode": (v: unknown) =>
			setTranslatorOutputMode(v === "explain" || v === "summarize" ? v : "full"),
		"helium-translator-display-target": (v: unknown) =>
			setTranslatorDisplayTarget(v === "notch" ? "notch" : "floating"),
		"helium-translator-select-all-fallback": setTranslatorSelectAllFallback,
		"helium-translator-auto-paste-ar-to-en": setTranslatorAutoPasteArToEn,
		"helium-translator-hotkey-ar-to-en": setTranslatorHotkeyArToEn,
		"helium-translator-hotkey-any-to-ar": setTranslatorHotkeyAnyToAr,
		"helium-translator-hotkey-screen": setTranslatorHotkeyScreen,
		"helium-translator-hotkey-fullpage": setTranslatorHotkeyFullpage,
		"helium-translator-hotkey-toggle": setTranslatorHotkeyToggle,
		"helium-translator-font-size": setTranslatorFontSize,
		"helium-translator-card-timeout-sec": setTranslatorCardTimeoutSec,
		"helium-translator-overlay-opacity": setTranslatorOverlayOpacity,
		"helium-translator-custom-prompt-inplace": setTranslatorCustomPromptInplace,
		"helium-translator-custom-prompt-quick": setTranslatorCustomPromptQuick,
		"helium-ai-chat-enabled": (v: unknown) => setAiChatEnabled(v !== false && v !== "false"),
		"helium-ai-chat-provider": (v: unknown) =>
			setAiChatProvider(
				v === "gemini" || v === "groq" || v === "openai" || v === "custom" || v === "local"
					? v
					: "inherit"
			),
		"helium-ai-chat-system-prompt": (v: unknown) => setAiChatSystemPrompt(String(v ?? "")),
		"helium-local-ai-idle-timeout": (v: unknown) => {
			const raw = String(v ?? "0");
			setLocalAiIdleTimeout(
				raw === "60" || raw === "300" || raw === "600" || raw === "900" ? raw : "0"
			);
		},
		"helium-voice-enabled": (v: unknown) => setVoiceEnabled(v !== false && v !== "false"),
		"helium-voice-engine": (v: unknown) => setVoiceEngine(v === "groq" ? "groq" : "local"),
		"helium-voice-model": (v: unknown) =>
			setVoiceModel(v === "small" || v === "turbo" ? v : "base"),
		"helium-voice-language": (v: unknown) =>
			setVoiceLanguage(v === "ar" || v === "en" || v === "ar-en" ? v : "auto"),
		"helium-voice-hotkey": (v: unknown) => setVoiceHotkey(String(v ?? "Win+Alt")),
		"helium-voice-auto-paste": (v: unknown) => setVoiceAutoPaste(v !== false && v !== "false"),
		"helium-voice-output-mode": (v: unknown) =>
			setVoiceOutputMode(
				v === "shelf" || v === "note" || v === "task" ? v : "paste"
			),
		"helium-voice-multi-hotkeys": (v: unknown) =>
			setVoiceMultiHotkeys(v === true || v === "true"),
		"helium-voice-hotkey-paste": (v: unknown) => setVoiceHotkeyPaste(String(v ?? "")),
		"helium-voice-hotkey-shelf": (v: unknown) => setVoiceHotkeyShelf(String(v ?? "")),
		"helium-voice-hotkey-note": (v: unknown) => setVoiceHotkeyNote(String(v ?? "")),
		"helium-voice-hotkey-task": (v: unknown) => setVoiceHotkeyTask(String(v ?? "")),
		"helium-voice-trigger-mode": (v: unknown) =>
			setVoiceTriggerMode(v === "hold" ? "hold" : "toggle"),
		"helium-mouse-sound-volume": setMouseSoundVolume,
		"helium-mouse-menu-radius": setMouseMenuRadius,
		"helium-mouse-icon-size": setMouseIconSize,
		"helium-mouse-app-spacing": setMouseAppSpacing,
		"helium-mouse-backdrop-opacity": setMouseBackdropOpacity,
		"helium-mouse-hover-color": setMouseHoverColor,
		"helium-mouse-activation-threshold": setMouseActivationThreshold,
		"helium-mouse-show-labels": setMouseShowLabels,
		"helium-mouse-always-show-labels": setMouseAlwaysShowLabels,
		"helium-mouse-show-workspace-pill": setMouseShowWorkspacePill,
		"helium-mouse-open-sound": setMouseOpenSound,
		"helium-mouse-hover-sound": setMouseHoverSound,

		// Tasks & Notes Sync
		"helium-tasks-enabled": (v: unknown) => setTasksEnabled(v !== false && v !== "false"),
		"helium-tasks-default-tab": (v: unknown) =>
			setTasksDefaultTab(v === "notes" || v === "remember" ? v : "tasks"),
		"helium-tasks-show-tasks": (v: unknown) => setTasksShowTasksTab(v !== false && v !== "false"),
		"helium-tasks-show-notes": (v: unknown) => setTasksShowNotesTab(v !== false && v !== "false"),
		"helium-tasks-show-quick-add": (v: unknown) => setTasksShowQuickAdd(v !== false && v !== "false"),
		"helium-tasks-show-completed": (v: unknown) => setTasksShowCompleted(v !== false && v !== "false"),
		"helium-tasks-show-task-notes": (v: unknown) => setTasksShowTaskNotes(v !== false && v !== "false"),
		"helium-tasks-show-source-badge": (v: unknown) => setTasksShowSourceBadge(v !== false && v !== "false"),
		"helium-tasks-density": (v: unknown) => setTasksDensity(v === "compact" ? "compact" : "comfortable"),
		"helium-tasks-default-source": (v: unknown) =>
			setTasksDefaultSource(v === "local" || v === "google" || v === "notion" ? v : "auto"),
		"helium-tasks-auto-sync": (v: unknown) => setTasksAutoSync(v !== false && v !== "false"),
		"helium-tasks-sync-interval": (v: unknown) => setTasksSyncIntervalSec(Number(v) || 120),
		"helium-tasks-notion-token": (v: unknown) => setTasksNotionToken(String(v ?? "")),
		"helium-tasks-notion-tasks-db": (v: unknown) => setTasksNotionTasksDb(String(v ?? "")),
		"helium-tasks-notion-notes-db": (v: unknown) => setTasksNotionNotesDb(String(v ?? "")),
		"helium-tasks-google-client-id": (v: unknown) => setTasksGoogleClientId(String(v ?? "")),
		"helium-tasks-google-client-secret": (v: unknown) => setTasksGoogleClientSecret(String(v ?? "")),
		"helium-tasks-google-list-id": (v: unknown) => setTasksGoogleListId(String(v || "@default")),

		// Converter Settings Sync
		"helium-converter-enabled": (v: unknown) => setConverterEnabled(v !== false && v !== "false"),
		"helium-converter-trigger-key": (v: unknown) =>
			setConverterTriggerKey(v === "alt" || v === "shift" || v === "right-drag" ? v : "ctrl"),
		"helium-converter-browser-drag": (v: unknown) => setConverterBrowserDrag(v !== false && v !== "false"),
		"helium-converter-output-mode": (v: unknown) =>
			setConverterOutputMode(v === "folder" ? "folder" : "next-to-source"),
		"helium-converter-output-folder": (v: unknown) => setConverterOutputFolder(String(v ?? "")),
		"helium-converter-explorer-menu": (v: unknown) =>
			setConverterExplorerMenu(v === true || v === "true")
	}, undefined, {
		shouldApply: (key, value, source) => {
			if (source !== "local-event") return true;
			const pending = pendingLocalWrites.current[key];
			if (!pending || Date.now() > pending.until) return true;
			return String(pending.value ?? "") === String(value ?? "");
		}
	});

	// ── Listen for system accent changes (adaptive theme) ──
	useEffect(() => {
		const unlisten = listen<string>("system-accent-changed", (event) => {
			const mode = localStorage.getItem("helium-theme-mode") || "dark";
			if (mode === "adaptive") {
				try {
					const hsl = hexToHsl(event.payload);
					setThemeSaturation(hsl.s / 100);
					setThemeBrightness(hsl.l / 100);
				} catch (e) {
					console.error("Failed to parse system accent color change HSL:", e);
				}
			}
		});
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// ── City search debounce ──
	useEffect(() => {
		if (cityName.trim().length < 2) {
			setCitySearchResults([]);
			setShowCityDropdown(false);
			return;
		}

		const timeout = setTimeout(async () => {
			try {
				const res = await fetch(
					`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=5&language=en&format=json`
				);
				const data = await res.json();
				if (data.results && data.results.length > 0) {
					setCitySearchResults(
						data.results.map((r: any) => ({
							name: r.name,
							country: r.country || "",
							latitude: r.latitude,
							longitude: r.longitude
						}))
					);
					setShowCityDropdown(true);
				} else {
					setCitySearchResults([]);
				}
			} catch {
				setCitySearchResults([]);
			}
		}, 300);

		return () => clearTimeout(timeout);
	}, [cityName]);

	// ── Update checker ──
	const checkForUpdates = async (manual = true) => {
		setUpdateStatus("checking");
		try {
			const result = await invoke<UpdateCheckResult>("check_for_updates", { force: manual });
			if (result.available) {
				setUpdateStatus("available");
				setUpdateVersion(result.version ?? "");
			} else {
				setUpdateStatus("uptodate");
			}
		} catch (e) {
			console.error("Updater error:", e);
			setUpdateStatus("error");
		}
	};

	const [updateProgress, setUpdateProgress] = useState(0);

	const installUpdate = async () => {
		try {
			setUpdateProgress(0);
			setUpdateStatus("downloading");
			await invoke("install_update");
			setUpdateStatus("idle");
		} catch (e) {
			console.error(e);
			setUpdateStatus("error");
		}
	};

	useEffect(() => {
		const unlisten = listen<{ status: string; progress?: number }>(
			"auto-update-status",
			(event) => {
				if (typeof event.payload.progress === "number") {
					setUpdateProgress(Math.max(0, Math.min(100, event.payload.progress)));
				}
				switch (event.payload.status) {
					case "downloading":
						setUpdateStatus("downloading");
						break;
					case "installing":
						setUpdateProgress(100);
						setUpdateStatus("installing");
						break;
					case "done":
						setUpdateProgress(0);
						setUpdateStatus((prev) =>
							prev === "downloading" || prev === "installing" ? "idle" : prev
						);
						break;
				}
			}
		);
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// ── Autostart ──
	const toggleAutostart = async () => {
		const next = !autostart;
		if (next && import.meta.env.DEV) {
			console.warn("Autostart cannot be enabled from dev mode (would register debug binary).");
			setAutostart(false);
			return;
		}
		try {
			const actual = await invoke<boolean>("set_autostart_enabled", { enabled: next });
			setAutostart(actual);
		} catch (err) {
			console.error("Failed to toggle autostart:", err);
			invoke<boolean>("get_autostart_enabled")
				.then(setAutostart)
				.catch(() => {});
		}
	};

	// ── Simple boolean toggles ──
	const toggleWeather = () => {
		const next = !weatherEnabled;
		setWeatherEnabled(next);
		saveSetting("helium-weather-enabled", String(next));
	};

	const toggleCalendar = () => {
		const next = !calendarEnabled;
		setCalendarEnabled(next);
		saveSetting("helium-calendar-enabled", String(next));
	};

	const togglePrayer = () => {
		const next = !prayerEnabled;
		setPrayerEnabled(next);
		saveSetting("helium-prayer-enabled", String(next));
	};

	const setPrayerCityValue = (val: string) => {
		setPrayerCity(val);
		saveSetting("helium-prayer-city", val);
		emit("prayer-refresh", { force: true }).catch(() => {});
	};

	const setPrayerCountryValue = (val: string) => {
		setPrayerCountry(val);
		saveSetting("helium-prayer-country", val);
		emit("prayer-refresh", { force: true }).catch(() => {});
	};

	const setPrayerLocationModeValue = (val: "auto" | "manual") => {
		setPrayerLocationMode(val);
		saveSetting("helium-prayer-location-mode", val);
		emit("prayer-refresh", { force: true, reDetect: val === "auto" }).catch(() => {});
	};

	const setPrayerMethodValue = (val: string) => {
		setPrayerMethod(val);
		saveSetting("helium-prayer-method", val);
	};

	const setPrayerTimeOffsetValue = (val: string) => {
		setPrayerTimeOffset(val);
		saveSetting("helium-prayer-time-offset", val);
	};

	const setPrayerAlertTypeValue = (val: string) => {
		setPrayerAlertType(val);
		saveSetting("helium-prayer-alert-type", val);
	};

	const togglePrayerPreAlert = () => {
		const next = !prayerPreAlert;
		setPrayerPreAlert(next);
		saveSetting("helium-prayer-pre-alert", String(next));
	};

	const togglePrayerNotchPopup = () => {
		const next = !prayerNotchPopup;
		setPrayerNotchPopup(next);
		saveSetting("helium-prayer-notch-popup", String(next));
	};

	const setPrayerCoordsValue = (lat: string, lon: string, city?: string, country?: string) => {
		setPrayerLat(lat);
		setPrayerLon(lon);
		saveSetting("helium-prayer-lat", lat);
		saveSetting("helium-prayer-lon", lon);
		if (city !== undefined && city.trim()) {
			setPrayerCity(city);
			saveSetting("helium-prayer-city", city);
		}
		if (country !== undefined && country.trim()) {
			setPrayerCountry(country);
			saveSetting("helium-prayer-country", country);
		}
		const latNum = Number(lat);
		const lonNum = Number(lon);
		if (Number.isFinite(latNum) && Number.isFinite(lonNum) && !(latNum === 0 && lonNum === 0)) {
			emit("prayer-refresh", {
				force: true,
				latitude: latNum,
				longitude: lonNum,
				city: city?.trim() || undefined,
				country: country?.trim() || undefined
			}).catch(() => {});
		} else {
			emit("prayer-refresh", { force: true }).catch(() => {});
		}
	};

	const toggleNotifications = () => {
		const next = !notificationsEnabled;
		setNotificationsEnabled(next);
		saveSetting("helium-notifications-enabled", String(next));
	};

	const toggleNotificationsSilent = () => {
		const next = !notificationsSilent;
		setNotificationsSilent(next);
		saveSetting("helium-notifications-silent", String(next));
	};

	const toggleNotificationsNotch = () => {
		const next = !notificationsNotchEnabled;
		setNotificationsNotchEnabled(next);
		saveSetting("helium-notifications-notch-enabled", String(next));
	};

	const toggleTimerSound = () => {
		const next = !timerSoundEnabled;
		setTimerSoundEnabled(next);
		saveSetting("helium-timer-sound-enabled", String(next));
	};

	const toggleMusicMode = () => {
		const next = !musicModeEnabled;
		setMusicModeEnabled(next);
		saveSetting("helium-music-mode-enabled", String(next));
	};

	const toggleNotchRememberPanel = () => {
		const next = !notchRememberPanel;
		setNotchRememberPanel(next);
		saveSetting("helium-notch-remember-panel", String(next));
	};

	const toggleClipboardEnabled = () => {
		saveSetting("helium-clipboard-enabled", String(!clipboardEnabled));
	};

	const toggleNotchPaletteEnabled = () => {
		saveSetting("helium-notch-palette-enabled", String(!notchPaletteEnabled));
	};

	const toggleTimerAutoDnd = () => {
		saveSetting("helium-timer-auto-dnd", String(!timerAutoDnd));
	};

	const handleClipboardMaxItemsChange = (val: string) => {
		saveSetting("helium-clipboard-max-items", val);
	};

	const toggleClipboardSaveImages = () => {
		saveSetting("helium-clipboard-save-images", String(!clipboardSaveImages));
	};

	const toggleClipboardIgnorePasswords = () => {
		saveSetting("helium-clipboard-ignore-passwords", String(!clipboardIgnorePasswords));
	};

	const toggleClipboardClearOnExit = () => {
		saveSetting("helium-clipboard-clear-on-exit", String(!clipboardClearOnExit));
	};

	const handleShareProviderChange = (val: string) => {
		saveSetting("helium-share-provider", val);
	};

	const handleShareTempExpiryChange = (val: string) => {
		saveSetting("helium-share-temp-expiry", val);
	};

	const handleShareCustomUrlChange = (val: string) => {
		saveSettingDebounced("helium-share-custom-url", val);
	};

	const handleShareCustomFieldChange = (val: string) => {
		saveSettingDebounced("helium-share-custom-field", val);
	};

	const handleShareCustomHeadersChange = (val: string) => {
		saveSettingDebounced("helium-share-custom-headers", val);
	};

	const handleShareCustomJsonPathChange = (val: string) => {
		saveSettingDebounced("helium-share-custom-json-path", val);
	};

	const toggleShareAutoCopy = () => {
		saveSetting("helium-share-auto-copy", String(!shareAutoCopy));
	};

	const handleScreenRecModeChange = (val: "monitor" | "window") => {
		saveSetting("helium-screen-rec-mode", val);
	};

	const handleScreenRecFpsChange = (val: "30" | "60") => {
		saveSetting("helium-screen-rec-fps", val);
	};

	const toggleScreenRecSystemAudio = () => {
		saveSetting("helium-screen-rec-system-audio", String(!screenRecSystemAudio));
	};

	const toggleScreenRecMic = () => {
		saveSetting("helium-screen-rec-mic", String(!screenRecMic));
	};

	const handleMeetingAiDefaultModeChange = (val: "audio_vision" | "vision_only" | "audio_only") => {
		saveSetting("helium-meeting-ai-default-mode", val);
	};

	const handleMeetingAiVisionIntervalChange = (val: "8" | "12" | "20" | "30") => {
		saveSetting("helium-meeting-ai-vision-interval", val);
	};

	const handleAppRulesChange = (val: string) => {
		saveSetting("helium-app-rules", val);
	};

	const changeNotchDefaultPanel = (panel: "calendar" | "command-center" | "prayer" | "tasks" | "ai-chat") => {
		setNotchDefaultPanel(panel);
		saveSetting("helium-notch-default-panel", panel);
	};

	const toggleMusicCompactNotch = () => {
		const next = !musicCompactNotch;
		setMusicCompactNotch(next);
		saveSetting("helium-music-compact-notch", String(next));
	};

	const toggleShelfPersist = () => {
		const next = !shelfPersist;
		setShelfPersist(next);
		saveSetting("helium-shelf-persist", String(next));
	};

	const toggleMediaLayout = (layout: "classic" | "compact") => {
		setMediaLayout(layout);
		saveSetting("helium-media-layout", layout);
	};

	const toggleOverlaysWorkMode = () => {
		saveSetting("helium-overlays-work-mode", String(!overlaysWorkMode));
	};

	const setOverlaysCycleKey = (val: "alt" | "tab" | "shift" | "space" | "off") => {
		saveSetting("helium-overlays-cycle-key", val);
	};

	const setVolumeOverlaySide = (side: "left" | "right") => {
		saveSetting("helium-volume-overlay-side", side);
	};

	const setBrightnessOverlaySide = (side: "left" | "right") => {
		saveSetting("helium-brightness-overlay-side", side);
	};

	const setMicOverlaySide = (side: "left" | "right") => {
		saveSetting("helium-mic-overlay-side", side);
	};

	const setWarmthOverlaySide = (side: "left" | "right") => {
		saveSetting("helium-warmth-overlay-side", side);
	};

	const setKeyboardOverlaySide = (side: "left" | "right") => {
		saveSetting("helium-keyboard-overlay-side", side);
	};

	const toggleVolumeOverlay = () => {
		const next = !volumeOverlayEnabled;
		saveSetting("helium-volume-overlay-enabled", String(next));
	};

	const toggleVolumeEdge = () => {
		const next = !volumeEdgeEnabled;
		saveSetting("helium-volume-edge-enabled", String(next));
	};

	const toggleBrightnessOverlay = () => {
		const next = !brightnessOverlayEnabled;
		saveSetting("helium-brightness-overlay-enabled", String(next));
	};

	const toggleBrightnessEdge = () => {
		const next = !brightnessEdgeEnabled;
		saveSetting("helium-brightness-edge-enabled", String(next));
	};

	const toggleKeyboardOverlay = () => {
		const next = !keyboardOverlayEnabled;
		saveSetting("helium-keyboard-overlay-enabled", String(next));
	};

	const toggleMicOverlay = () => {
		const next = !micOverlayEnabled;
		saveSetting("helium-mic-overlay-enabled", String(next));
	};

	const toggleWarmthOverlay = () => {
		const next = !warmthOverlayEnabled;
		saveSetting("helium-warmth-overlay-enabled", String(next));
	};

	const setExcludedApps = (val: string) => {
		saveSetting("helium-excluded-apps", val);
	};

	const toggleAmbience = () => {
		const next = !mediaAmbienceEnabled;
		setMediaAmbienceEnabled(next);
		saveSetting("helium-media-ambience-enabled", String(next));
	};

	const toggleCompactGlow = () => {
		const next = !mediaCompactGlowEnabled;
		setMediaCompactGlowEnabled(next);
		saveSetting("helium-media-compact-glow-enabled", String(next));
	};

	// Mouse & Radial Menu Actions
	const toggleMouseRadial = () => {
		const next = !mouseRadialEnabled;
		setMouseRadialEnabled(next);
		saveSetting("helium-mouse-radial-enabled", String(next));
	};

	const handleMouseTriggerButtonChange = (btn: string) => {
		setMouseTriggerButton(btn);
		saveSetting("helium-mouse-trigger-button", btn);
	};

	const handleMouseTriggerModeChange = (mode: "hold" | "click") => {
		setMouseTriggerMode(mode);
		saveSetting("helium-mouse-trigger-mode", mode);
	};

	const handleMousePlacementChange = (placement: "cursor" | "center") => {
		setMousePlacement(placement);
		saveSetting("helium-mouse-placement", placement);
	};

	const handleMouseMonitorChange = (monitor: "cursor" | "primary") => {
		setMouseMonitor(monitor);
		saveSetting("helium-mouse-monitor", monitor);
	};

	const handleMouseSelectionModeChange = (mode: "area" | "cursor") => {
		setMouseSelectionMode(mode);
		saveSetting("helium-mouse-selection-mode", mode);
	};

	const toggleMouseAreaWedges = () => {
		const next = !mouseAreaWedges;
		setMouseAreaWedges(next);
		saveSetting("helium-mouse-area-wedges", String(next));
	};

	const handleMouseInstantActivateChange = (val: "off" | "dwell") => {
		setMouseInstantActivate(val);
		saveSetting("helium-mouse-instant-activate", val);
	};

	const handleMouseInstantDwellMsChange = (val: number) => {
		setMouseInstantDwellMs(val);
		saveSettingDebounced("helium-mouse-instant-dwell-ms", String(val));
	};

	const handleMouseInstantSensitivityChange = (val: "low" | "medium" | "high") => {
		setMouseInstantSensitivity(val);
		saveSetting("helium-mouse-instant-sensitivity", val);
	};

	const toggleMouseNumberLaunch = () => {
		const next = !mouseNumberLaunch;
		setMouseNumberLaunch(next);
		saveSetting("helium-mouse-number-launch", String(next));
	};

	const toggleMouseNumberLabels = () => {
		const next = !mouseNumberLabels;
		setMouseNumberLabels(next);
		saveSetting("helium-mouse-number-labels", String(next));
	};

	const toggleMouseWorkspacePeek = () => {
		const next = !mouseWorkspacePeek;
		setMouseWorkspacePeek(next);
		saveSetting("helium-mouse-workspace-peek", String(next));
	};

	const handleMouseWorkspacePeekStyleChange = (style: "fan" | "ring") => {
		setMouseWorkspacePeekStyle(style);
		saveSetting("helium-mouse-workspace-peek-style", style);
	};

	const handleMouseWorkspacePeekDelayMsChange = (val: number) => {
		setMouseWorkspacePeekDelayMs(val);
		saveSettingDebounced("helium-mouse-workspace-peek-delay-ms", String(val));
	};

	const toggleMouseGameMode = () => {
		const next = !mouseGameModeEnabled;
		setMouseGameModeEnabled(next);
		saveSetting("helium-mouse-game-mode-enabled", String(next));
	};

	const handleMouseGameModeScopeChange = (scope: "all" | "list") => {
		setMouseGameModeScope(scope);
		saveSetting("helium-mouse-game-mode-scope", scope);
	};

	const handleMouseGameModeBlockedAppsChange = (apps: string) => {
		setMouseGameModeBlockedApps(apps);
		saveSetting("helium-mouse-game-mode-blocked-apps", apps);
	};

	const toggleMouseGameModeAutoDetect = () => {
		const next = !mouseGameModeAutoDetect;
		setMouseGameModeAutoDetect(next);
		saveSetting("helium-mouse-game-mode-auto-detect", String(next));
	};

	const toggleMouseSound = () => {
		const next = !mouseSoundEnabled;
		setMouseSoundEnabled(next);
		saveSetting("helium-mouse-sound-enabled", String(next));
	};

	const handleMouseSoundVolumeChange = (val: number) => {
		setMouseSoundVolume(val);
		saveSettingDebounced("helium-mouse-sound-volume", String(val));
	};

	const handleMouseMenuRadiusChange = (val: number) => {
		setMouseMenuRadius(val);
		saveSettingDebounced("helium-mouse-menu-radius", String(val));
	};

	const handleMouseIconSizeChange = (val: number) => {
		setMouseIconSize(val);
		saveSettingDebounced("helium-mouse-icon-size", String(val));
	};

	const handleMouseAppSpacingChange = (val: number) => {
		setMouseAppSpacing(val);
		saveSettingDebounced("helium-mouse-app-spacing", String(val));
	};

	const handleMouseBackdropOpacityChange = (val: number) => {
		setMouseBackdropOpacity(val);
		saveSettingDebounced("helium-mouse-backdrop-opacity", String(val));
	};

	const handleMouseHoverColorChange = (val: string) => {
		setMouseHoverColor(val);
		saveSettingDebounced("helium-mouse-hover-color", val);
	};

	const handleMouseActivationThresholdChange = (val: number) => {
		setMouseActivationThreshold(val);
		saveSettingDebounced("helium-mouse-activation-threshold", String(val));
	};

	const toggleMouseShowLabels = () => {
		const next = !mouseShowLabels;
		setMouseShowLabels(next);
		saveSetting("helium-mouse-show-labels", String(next));
	};

	const toggleMouseAlwaysShowLabels = () => {
		const next = !mouseAlwaysShowLabels;
		setMouseAlwaysShowLabels(next);
		saveSetting("helium-mouse-always-show-labels", String(next));
	};

	const toggleMouseShowWorkspacePill = () => {
		const next = !mouseShowWorkspacePill;
		setMouseShowWorkspacePill(next);
		saveSetting("helium-mouse-show-workspace-pill", String(next));
	};

	const handleMouseOpenSoundChange = (val: string) => {
		setMouseOpenSound(val);
		saveSetting("helium-mouse-open-sound", val);
	};

	const handleMouseHoverSoundChange = (val: string) => {
		setMouseHoverSound(val);
		saveSetting("helium-mouse-hover-sound", val);
	};

	const toggleCorners = () => {
		const next = !cornersEnabled;
		saveSetting("helium-corners-enabled", String(next));
	};

	const toggleNotchFloating = () => {
		const next = !notchFloating;
		saveSetting("helium-notch-floating", String(next));
	};

	const toggleNotch = () => {
		saveSetting("helium-notch-enabled", String(!notchEnabled));
	};

	const toggleNotchFixedWings = () => {
		saveSetting("helium-notch-fixed-wings", String(!notchFixedWings));
	};

	const toggleNotchWingActiveApp = () => {
		saveSetting("helium-notch-wing-active-app", String(!notchWingActiveApp));
	};

	const toggleNotchWingWindowControls = () => {
		saveSetting("helium-notch-wing-window-controls", String(!notchWingWindowControls));
	};

	const toggleNotchWingStatus = () => {
		saveSetting("helium-notch-wing-status", String(!notchWingStatus));
	};

	const handleNotchNavPositionChange = (
		pos: "integrated" | "right" | "left" | "off"
	) => {
		saveSetting("helium-notch-nav-position", pos);
	};

	const toggleUpdateIndicator = () => {
		const next = !showUpdateIndicator;
		saveSetting("helium-show-update-indicator", String(next));
	};

	const toggleTimeFormat24h = () => {
		const next = !timeFormat24h;
		saveSetting("helium-time-format-24h", String(next));
	};

	const toggleTempUnit = () => {
		const next = !tempUnitFahrenheit;
		setTempUnitFahrenheit(next);
		saveSetting("helium-temp-unit", next ? "fahrenheit" : "celsius");
	};

	const toggleDock = () => {
		const next = !dockEnabled;
		setDockEnabled(next);
		saveSetting("helium-dock-enabled", String(next));
	};

	const toggleDockPreview = () => {
		const next = !dockPreviewEnabled;
		setDockPreviewEnabled(next);
		saveSetting("helium-dock-preview-enabled", String(next));
	};

	const toggleDockIconOnly = () => {
		const next = !dockIconOnly;
		setDockIconOnly(next);
		saveSetting("helium-dock-icon-only", String(next));
	};

	const toggleDockSeparator = () => {
		const next = !dockSeparatorEnabled;
		setDockSeparatorEnabled(next);
		saveSetting("helium-dock-separator-enabled", String(next));
	};

	const handleStartIconChange = (icon: string) => {
		setStartIcon(icon);
		saveSetting("helium-start-icon", icon);
	};

	const toggleDockFixedWings = () => {
		saveSetting("helium-dock-fixed-wings", String(!dockFixedWings));
	};

	const toggleDockWingTray = () => {
		saveSetting("helium-dock-wing-tray", String(!dockWingTray));
	};

	const toggleDockWingMedia = () => {
		saveSetting("helium-dock-wing-media", String(!dockWingMedia));
	};

	const toggleDockFullWidth = () => {
		saveSetting("helium-dock-full-width", String(!dockFullWidth));
	};

	const handleDockScaleChange = (val: number) => {
		saveSettingDebounced("helium-dock-scale", val.toFixed(2), 120);
	};

	const setDockPositionValue = (pos: "bottom" | "left" | "right") => {
		saveSetting("helium-dock-position", pos);
	};

	const handleDockIconSizeChange = (val: number) => {
		saveSettingDebounced("helium-dock-icon-size", String(Math.round(val)), 120);
	};

	const toggleDockFloating = () => {
		saveSetting("helium-dock-floating", String(!dockFloating));
	};

	const handleDockBottomOffsetChange = (val: number) => {
		const clamped = Math.max(0, Math.min(48, Math.round(val)));
		saveSettingDebounced("helium-dock-bottom-offset", String(clamped), 120);
	};

	const toggleDockStacksEnabled = () => {
		saveSetting("helium-dock-stacks-enabled", String(!dockStacksEnabled));
	};

	const toggleDockDragDropOpen = () => {
		saveSetting("helium-dock-drag-drop-open", String(!dockDragDropOpen));
	};

	const toggleDockWindowActions = () => {
		saveSetting("helium-dock-window-actions", String(!dockWindowActions));
	};

	const toggleAutomationsEnabled = () => {
		saveSetting("helium-automations-enabled", String(!automationsEnabled));
	};

	const toggleDockAdaptive = () => {
		const next = !dockAdaptive;
		setDockAdaptive(next);
		saveSetting("helium-dock-adaptive", String(next));
	};

	const toggleDockWinNumber = () => {
		const next = !dockWinNumberEnabled;
		setDockWinNumberEnabled(next);
		saveSetting("helium-dock-win-number-enabled", String(next));
	};

	const handleDockExtrasPositionChange = (position: string) => {
		setDockExtrasPosition(position);
		saveSetting("helium-dock-extras-position", position);
	};

	const toggleDockExtrasDrives = () => {
		const next = !dockExtrasDrives;
		setDockExtrasDrives(next);
		saveSetting("helium-dock-extras-drives", String(next));
	};

	const toggleDockExtrasDrive = (letter: string) => {
		const next = toggleHiddenDrive(dockExtrasHiddenDrives, letter);
		setDockExtrasHiddenDrives(next);
		saveSetting("helium-dock-extras-hidden-drives", next);
	};

	const toggleDockExtrasRecycleBin = () => {
		const next = !dockExtrasRecycleBin;
		setDockExtrasRecycleBin(next);
		saveSetting("helium-dock-extras-recycle-bin", String(next));
	};

	const toggleDockTaskView = () => {
		const next = !dockTaskView;
		setDockTaskView(next);
		saveSetting("helium-dock-task-view", String(next));
	};

	const toggleDockExtraFolder = (id: string) => {
		const next = toggleEnabledFolder(dockExtrasFolders, id);
		setDockExtrasFolders(next);
		saveSetting("helium-dock-extras-folders", next);
	};

	const setDockExtraFolders = (ids: string[]) => {
		const next = serializeEnabledFolders(ids) || "none";
		setDockExtrasFolders(next);
		saveSetting("helium-dock-extras-folders", next);
	};

	const handleAddDockExtraFolder = async () => {
		try {
			const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
			const selected = await openDialog({
				title: "Add a folder to the dock",
				directory: true,
				multiple: false
			});
			if (typeof selected === "string") {
				const next = addCustomFolder(dockExtrasCustomFolders, selected);
				setDockExtrasCustomFolders(next);
				saveSetting("helium-dock-extras-custom-folders", next);
			}
		} catch (e) {
			console.error("Folder picker failed:", e);
		}
	};

	const handleRemoveDockExtraFolder = (path: string) => {
		const next = removeCustomFolder(dockExtrasCustomFolders, path);
		setDockExtrasCustomFolders(next);
		saveSetting("helium-dock-extras-custom-folders", next);
	};

	const toggleAutoUpdate = () => {
		const next = !autoUpdate;
		setAutoUpdate(next);
		saveSetting("helium-auto-update", String(next));
	};

	// ── Value setters ──
	const setDockModeValue = (newMode: string) => {
		setDockMode(newMode);
		saveSetting("helium-dock-mode", newMode);
	};

	const setNotchModeValue = (newMode: string) => {
		setNotchMode(newMode);
		saveSetting("helium-notch-mode", newMode);
	};

	const setNotchDisplayValue = (val: string) => {
		const target = displays.length <= 1 ? "primary" : val;
		setNotchDisplay(target);
		saveSetting("helium-notch-display", target);
	};

	const setDockDisplayValue = (val: string) => {
		const target = displays.length <= 1 ? "primary" : val;
		setDockDisplay(target);
		saveSetting("helium-dock-display", target);
	};

	const toggleDockIsolation = () => {
		const next = !dockIsolation;
		setDockIsolation(next);
		saveSetting("helium-dock-isolation", String(next));
	};

	const handleDockEdgeDelayChange = (val: number) => {
		setDockEdgeDelay(val);
		saveSettingDebounced("helium-dock-edge-delay", val.toString(), 120);
	};

	const handleNotchEdgeDelayChange = (val: number) => {
		setNotchEdgeDelay(val);
		saveSettingDebounced("helium-notch-edge-delay", val.toString(), 120);
	};

	const toggleNotchWorkNever = () => {
		if (notchWorkDelay === "never") {
			const next = String(notchWorkLastDelayMs);
			setNotchWorkDelay(next);
			saveSetting("helium-notch-work-delay", next);
		} else {
			setNotchWorkDelay("never");
			saveSetting("helium-notch-work-delay", "never");
		}
	};

	const handleNotchWorkDelayChange = (ms: number) => {
		const clamped = Math.min(5000, Math.max(0, Math.round(ms)));
		setNotchWorkLastDelayMs(clamped);
		const next = String(clamped);
		setNotchWorkDelay(next);
		saveSettingDebounced("helium-notch-work-delay", next);
	};

	const setNotchPositionValue = (pos: "left" | "center" | "right") => {
		setNotchPosition(pos);
		saveSetting("helium-notch-position", pos);
	};

	const handleThresholdChange = (val: number) => {
		saveSettingDebounced("helium-low-battery-threshold", val.toString(), 120);
	};

	const handleScaleChange = (val: number) => {
		setScale(val);
		saveSetting("helium-scale", val.toString());
	};

	const handleWidgetsChange = (config: WidgetConfig) => {
		setStatusWidgets(config);
		saveSetting("helium-status-widgets", JSON.stringify(config));
	};

	// ── Translator handlers ──
	const toggleTranslatorEnabled = () => {
		const next = !translatorEnabled;
		setTranslatorEnabled(next);
		saveSetting("helium-translator-enabled", String(next));
	};
	const handleTranslatorEngineChange = (v: "cloud" | "local") => {
		setTranslatorEngine(v);
		saveSetting("helium-translator-engine", v);
	};
	const handleTranslatorProviderChange = (v: "gemini" | "groq" | "openai" | "custom") => {
		setTranslatorProvider(v);
		saveSetting("helium-translator-provider", v);
	};
	const handleTranslatorApiKeyChange = (v: string) => {
		setTranslatorApiKey(v);
		saveSetting("helium-translator-api-key", v);
	};
	const handleTranslatorGroqApiKeyChange = (v: string) => {
		setTranslatorGroqApiKey(v);
		saveSetting("helium-translator-groq-api-key", v);
	};
	const handleTranslatorOpenaiApiKeyChange = (v: string) => {
		setTranslatorOpenaiApiKey(v);
		saveSetting("helium-translator-openai-api-key", v);
	};
	const handleTranslatorCustomApiUrlChange = (v: string) => {
		setTranslatorCustomApiUrl(v);
		saveSetting("helium-translator-custom-api-url", v);
	};
	const handleTranslatorCustomApiKeyChange = (v: string) => {
		setTranslatorCustomApiKey(v);
		saveSetting("helium-translator-custom-api-key", v);
	};
	const handleTranslatorCustomModelChange = (v: string) => {
		setTranslatorCustomModel(v);
		saveSetting("helium-translator-custom-model", v);
	};
	const handleTranslatorCustomApiFormatChange = (v: CustomApiFormat) => {
		setTranslatorCustomApiFormat(v);
		saveSetting("helium-translator-custom-api-format", v);
	};
	const handleTranslatorTargetLanguageChange = (v: string) => {
		setTranslatorTargetLanguage(v);
		saveSetting("helium-translator-target-language", v);
	};
	const handleTranslatorOutputModeChange = (v: "full" | "explain" | "summarize") => {
		setTranslatorOutputMode(v);
		saveSetting("helium-translator-output-mode", v);
	};
	const handleTranslatorDisplayTargetChange = (v: "floating" | "notch") => {
		setTranslatorDisplayTarget(v);
		saveSetting("helium-translator-display-target", v);
	};
	const toggleTranslatorSelectAllFallback = () => {
		const next = !translatorSelectAllFallback;
		setTranslatorSelectAllFallback(next);
		saveSetting("helium-translator-select-all-fallback", String(next));
	};
	const toggleTranslatorAutoPasteArToEn = () => {
		const next = !translatorAutoPasteArToEn;
		setTranslatorAutoPasteArToEn(next);
		saveSetting("helium-translator-auto-paste-ar-to-en", String(next));
	};
	const handleTranslatorHotkeyChange = (key: string, val: string) => {
		if (key === "helium-translator-hotkey-ar-to-en") setTranslatorHotkeyArToEn(val);
		else if (key === "helium-translator-hotkey-any-to-ar") setTranslatorHotkeyAnyToAr(val);
		else if (key === "helium-translator-hotkey-screen") setTranslatorHotkeyScreen(val);
		else if (key === "helium-translator-hotkey-fullpage") setTranslatorHotkeyFullpage(val);
		else if (key === "helium-translator-hotkey-toggle") setTranslatorHotkeyToggle(val);
		saveSetting(key, val);
	};
	const handleTranslatorFontSizeChange = (v: number) => {
		setTranslatorFontSize(v);
		saveSetting("helium-translator-font-size", String(v));
	};
	const handleTranslatorCardTimeoutSecChange = (v: number) => {
		setTranslatorCardTimeoutSec(v);
		saveSetting("helium-translator-card-timeout-sec", String(v));
	};
	const handleTranslatorOverlayOpacityChange = (v: number) => {
		setTranslatorOverlayOpacity(v);
		saveSetting("helium-translator-overlay-opacity", String(v));
	};
	const handleTranslatorCustomPromptInplaceChange = (v: string) => {
		setTranslatorCustomPromptInplace(v);
		saveSetting("helium-translator-custom-prompt-inplace", v);
	};
	const handleTranslatorCustomPromptQuickChange = (v: string) => {
		setTranslatorCustomPromptQuick(v);
		saveSetting("helium-translator-custom-prompt-quick", v);
	};

	// ── AI Chat handlers ──
	const toggleAiChatEnabled = () => {
		const next = !aiChatEnabled;
		setAiChatEnabled(next);
		saveSetting("helium-ai-chat-enabled", String(next));
	};
	const handleAiChatProviderChange = (v: "inherit" | "gemini" | "groq" | "openai" | "custom" | "local") => {
		setAiChatProvider(v);
		saveSetting("helium-ai-chat-provider", v);
	};
	const handleAiChatSystemPromptChange = (v: string) => {
		setAiChatSystemPrompt(v);
		saveSetting("helium-ai-chat-system-prompt", v);
	};
	const handleLocalAiIdleTimeoutChange = (v: "0" | "60" | "300" | "600" | "900") => {
		setLocalAiIdleTimeout(v);
		saveSetting("helium-local-ai-idle-timeout", v);
	};
	const toggleVoiceEnabled = () => {
		const next = !voiceEnabled;
		setVoiceEnabled(next);
		saveSetting("helium-voice-enabled", String(next));
	};
	const handleVoiceEngineChange = (v: "local" | "groq") => {
		setVoiceEngine(v);
		saveSetting("helium-voice-engine", v);
	};
	const handleVoiceModelChange = (v: "base" | "small" | "turbo") => {
		setVoiceModel(v);
		saveSetting("helium-voice-model", v);
	};
	const handleVoiceLanguageChange = (v: "auto" | "ar" | "en" | "ar-en") => {
		setVoiceLanguage(v);
		saveSetting("helium-voice-language", v);
	};
	const handleVoiceHotkeyChange = (v: string) => {
		setVoiceHotkey(v);
		saveSetting("helium-voice-hotkey", v);
	};
	const toggleVoiceAutoPaste = () => {
		const next = !voiceAutoPaste;
		setVoiceAutoPaste(next);
		saveSetting("helium-voice-auto-paste", String(next));
	};
	const handleVoiceOutputModeChange = (v: "paste" | "shelf" | "note" | "task") => {
		setVoiceOutputMode(v);
		setVoiceAutoPaste(v === "paste");
		saveSetting("helium-voice-output-mode", v);
		saveSetting("helium-voice-auto-paste", String(v === "paste"));
	};
	const toggleVoiceMultiHotkeys = () => {
		const next = !voiceMultiHotkeys;
		setVoiceMultiHotkeys(next);
		saveSetting("helium-voice-multi-hotkeys", String(next));
	};
	const handleVoiceHotkeyPasteChange = (v: string) => {
		setVoiceHotkeyPaste(v);
		saveSetting("helium-voice-hotkey-paste", v);
	};
	const handleVoiceHotkeyShelfChange = (v: string) => {
		setVoiceHotkeyShelf(v);
		saveSetting("helium-voice-hotkey-shelf", v);
	};
	const handleVoiceHotkeyNoteChange = (v: string) => {
		setVoiceHotkeyNote(v);
		saveSetting("helium-voice-hotkey-note", v);
	};
	const handleVoiceHotkeyTaskChange = (v: string) => {
		setVoiceHotkeyTask(v);
		saveSetting("helium-voice-hotkey-task", v);
	};
	const handleVoiceTriggerModeChange = (v: "toggle" | "hold") => {
		setVoiceTriggerMode(v);
		saveSetting("helium-voice-trigger-mode", v);
	};

	// ── Tasks & Notes handlers ──
	const toggleTasksEnabled = () => {
		const next = !tasksEnabled;
		setTasksEnabled(next);
		saveSetting("helium-tasks-enabled", String(next));
	};
	const handleTasksDefaultTabChange = (v: "tasks" | "notes" | "remember") => {
		setTasksDefaultTab(v);
		saveSetting("helium-tasks-default-tab", v);
	};
	const toggleTasksShowTasksTab = () => {
		const next = !tasksShowTasksTab;
		setTasksShowTasksTab(next);
		saveSetting("helium-tasks-show-tasks", String(next));
	};
	const toggleTasksShowNotesTab = () => {
		const next = !tasksShowNotesTab;
		setTasksShowNotesTab(next);
		saveSetting("helium-tasks-show-notes", String(next));
	};
	const toggleTasksShowQuickAdd = () => {
		const next = !tasksShowQuickAdd;
		setTasksShowQuickAdd(next);
		saveSetting("helium-tasks-show-quick-add", String(next));
	};
	const toggleTasksShowCompleted = () => {
		const next = !tasksShowCompleted;
		setTasksShowCompleted(next);
		saveSetting("helium-tasks-show-completed", String(next));
	};
	const toggleTasksShowTaskNotes = () => {
		const next = !tasksShowTaskNotes;
		setTasksShowTaskNotes(next);
		saveSetting("helium-tasks-show-task-notes", String(next));
	};
	const toggleTasksShowSourceBadge = () => {
		const next = !tasksShowSourceBadge;
		setTasksShowSourceBadge(next);
		saveSetting("helium-tasks-show-source-badge", String(next));
	};
	const handleTasksDensityChange = (v: "comfortable" | "compact") => {
		setTasksDensity(v);
		saveSetting("helium-tasks-density", v);
	};
	const handleTasksDefaultSourceChange = (v: "auto" | "local" | "google" | "notion") => {
		setTasksDefaultSource(v);
		saveSetting("helium-tasks-default-source", v);
	};
	const toggleTasksAutoSync = () => {
		const next = !tasksAutoSync;
		setTasksAutoSync(next);
		saveSetting("helium-tasks-auto-sync", String(next));
	};
	const handleTasksSyncIntervalSecChange = (v: number) => {
		setTasksSyncIntervalSec(v);
		saveSetting("helium-tasks-sync-interval", String(v));
	};
	const handleTasksNotionTokenChange = (v: string) => {
		setTasksNotionToken(v);
		saveSetting("helium-tasks-notion-token", v);
	};
	const handleTasksNotionTasksDbChange = (v: string) => {
		setTasksNotionTasksDb(v);
		saveSetting("helium-tasks-notion-tasks-db", v);
	};
	const handleTasksNotionNotesDbChange = (v: string) => {
		setTasksNotionNotesDb(v);
		saveSetting("helium-tasks-notion-notes-db", v);
	};
	const handleTasksGoogleClientIdChange = (v: string) => {
		setTasksGoogleClientId(v);
		saveSetting("helium-tasks-google-client-id", v);
	};
	const handleTasksGoogleClientSecretChange = (v: string) => {
		setTasksGoogleClientSecret(v);
		saveSetting("helium-tasks-google-client-secret", v);
	};
	const handleTasksGoogleListIdChange = (v: string) => {
		setTasksGoogleListId(v);
		saveSetting("helium-tasks-google-list-id", v);
	};

	// ── Converter handlers ──
	const toggleConverterEnabled = () => {
		const next = !converterEnabled;
		setConverterEnabled(next);
		saveSetting("helium-converter-enabled", String(next));
	};
	const handleConverterTriggerKeyChange = (v: "ctrl" | "alt" | "shift" | "right-drag") => {
		setConverterTriggerKey(v);
		saveSetting("helium-converter-trigger-key", v);
	};
	const handleConverterFlipKeyChange = (
		v: "trigger" | "tab" | "space" | "ctrl" | "alt" | "shift" | "right-click" | "off"
	) => {
		saveSetting("helium-converter-flip-key", v);
	};
	const toggleConverterBrowserDrag = () => {
		const next = !converterBrowserDrag;
		setConverterBrowserDrag(next);
		saveSetting("helium-converter-browser-drag", String(next));
	};
	const handleConverterOutputModeChange = (v: "next-to-source" | "folder") => {
		setConverterOutputMode(v);
		saveSetting("helium-converter-output-mode", v);
	};
	const handleConverterOutputFolderChange = (v: string) => {
		setConverterOutputFolder(v);
		saveSettingDebounced("helium-converter-output-folder", v);
	};

	// ── Theme handlers ──
	const handleThemeModeChange = async (mode: string) => {
		setThemeMode(mode);
		saveSetting("helium-theme-mode", mode);

		if (mode === "adaptive") {
			try {
				const accentHex = await invoke<string>("get_system_accent_color");
				const hsl = hexToHsl(accentHex);
				setThemeSaturation(hsl.s / 100);
				saveSetting("helium-theme-saturation", String(hsl.s / 100));
				setThemeBrightness(hsl.l / 100);
				saveSetting("helium-theme-brightness", String(hsl.l / 100));
			} catch (e) {
				console.error("Failed to parse adaptive accent HSL:", e);
			}
		}
	};

	const handleThemeColorChange = (color: string) => {
		setThemeColor(color);
		saveSetting("helium-theme-color", color);

		try {
			const hsl = hexToHsl(color);
			setThemeSaturation(hsl.s / 100);
			saveSetting("helium-theme-saturation", String(hsl.s / 100));
			setThemeBrightness(hsl.l / 100);
			saveSetting("helium-theme-brightness", String(hsl.l / 100));
		} catch (e) {
			console.error("Failed to parse custom color HSL:", e);
		}
	};

	const handleOpacityChange = (value: number) => {
		setThemeOpacity(value);
		void applyTheme(themeMode, themeColor, value, themeSaturation, themeBrightness);
		saveSettingDebounced("helium-theme-opacity", String(value), 120);
	};

	const handleSaturationChange = (value: number) => {
		setThemeSaturation(value);
		void applyTheme(themeMode, themeColor, themeOpacity, value, themeBrightness);
		saveSettingDebounced("helium-theme-saturation", String(value), 120);
	};

	const handleBrightnessChange = (value: number) => {
		setThemeBrightness(value);
		void applyTheme(themeMode, themeColor, themeOpacity, themeSaturation, value);
		saveSettingDebounced("helium-theme-brightness", String(value), 120);
	};

	// ── City search ──
	const selectCity = async (city: {
		name: string;
		country: string;
		latitude: number;
		longitude: number;
	}) => {
		setCityName(city.name);
		setShowCityDropdown(false);
		setCitySearchResults([]);
		const saved =
			(await saveLocation("helium-weather-lat", city.latitude.toString())) &&
			(await saveLocation("helium-weather-lon", city.longitude.toString())) &&
			(await saveSetting("helium-weather-city", city.name));
		if (saved) emit("weather-refresh", { lat: city.latitude, lon: city.longitude });
	};

	const handleCityClear = async () => {
		setCityName("");
		setShowCityDropdown(false);
		setCitySearchResults([]);
		const saved =
			(await saveLocation("helium-weather-lat", null)) &&
			(await saveLocation("helium-weather-lon", null)) &&
			(await saveSetting("helium-weather-city", null));
		if (saved) emit("weather-refresh", true);
	};

	// ── Reset to defaults ──
	const resetToDefaults = async () => {
		try {
			const t = getTranslations(getStoredLanguage()).general;
			const { ask } = await import("@tauri-apps/plugin-dialog");
			const confirmed = await ask(t.resetConfirmMessage, {
				title: t.resetConfirmTitle,
				kind: "warning",
				okLabel: t.resetConfirmOk,
				cancelLabel: t.resetConfirmCancel
			});
			if (!confirmed) return;

			await invoke("reset_settings");

			const keep = new Set(["helium-first-run", "helium-app-version"]);
			for (const key of Object.keys(localStorage)) {
				if ((key.startsWith("helium-") || key.startsWith("bloom-")) && !keep.has(key)) {
					localStorage.removeItem(key);
				}
			}

			await invoke("restart_helium").catch(console.error);
		} catch (e) {
			console.error("Reset failed:", e);
		}
	};

	// ── Export / Import ──
	const handleExportSettings = async () => {
		setExportStatus("exporting");
		try {
			const filePath = await invoke<string | null>("export_settings_to_file");
			if (filePath) {
				setExportStatus("success");
				setTimeout(() => setExportStatus("idle"), 2000);
			} else {
				setExportStatus("idle");
			}
		} catch (e) {
			console.error("Export failed:", e);
			setExportStatus("error");
			setTimeout(() => setExportStatus("idle"), 3000);
		}
	};

	const handleImportSettings = async () => {
		setImportStatus("importing");
		try {
			const filePath = await invoke<string | null>("import_settings_from_file");
			if (filePath) {
				await loadAllSettings();
				setImportStatus("success");
				setTimeout(() => setImportStatus("idle"), 2000);
			} else {
				setImportStatus("idle");
			}
		} catch (e) {
			console.error("Import failed:", e);
			setImportStatus("error");
			setTimeout(() => setImportStatus("idle"), 3000);
		}
	};

	return {
		saveError,
		dismissSaveError,
		// System
		autostart,
		toggleAutostart,
		autoUpdate,
		toggleAutoUpdate,
		lowBatteryThreshold,
		handleThresholdChange,
		timeFormat24h,
		toggleTimeFormat24h,
		showUpdateIndicator,
		toggleUpdateIndicator,
		scale,
		handleScaleChange,
		cornersEnabled,
		toggleCorners,
		notchFloating,
		toggleNotchFloating,
		notchEnabled,
		toggleNotch,
		notchFixedWings,
		toggleNotchFixedWings,
		notchWingActiveApp,
		toggleNotchWingActiveApp,
		notchWingWindowControls,
		toggleNotchWingWindowControls,
		notchWingStatus,
		toggleNotchWingStatus,
		notchNavPosition,
		handleNotchNavPositionChange,

		// Theme
		themeMode,
		handleThemeModeChange,
		themeColor,
		handleThemeColorChange,
		themeOpacity,
		handleOpacityChange,
		themeSaturation,
		handleSaturationChange,
		themeBrightness,
		handleBrightnessChange,

		// Notch
		notchMode,
		setNotchModeValue,
		notchEdgeDelay,
		handleNotchEdgeDelayChange,
		notchWorkDelay,
		toggleNotchWorkNever,
		handleNotchWorkDelayChange,
		notchPosition,
		setNotchPositionValue,
		notchDisplay,
		setNotchDisplayValue,
		displays,
		calendarEnabled,
		toggleCalendar,
		clipboardEnabled,
		toggleClipboardEnabled,
		notchPaletteEnabled,
		toggleNotchPaletteEnabled,
		timerAutoDnd,
		toggleTimerAutoDnd,
		clipboardMaxItems,
		handleClipboardMaxItemsChange,
		clipboardSaveImages,
		toggleClipboardSaveImages,
		clipboardIgnorePasswords,
		toggleClipboardIgnorePasswords,
		clipboardClearOnExit,
		toggleClipboardClearOnExit,
		prayerEnabled,
		togglePrayer,
		prayerCity,
		setPrayerCityValue,
		prayerCountry,
		setPrayerCountryValue,
		prayerLocationMode,
		setPrayerLocationModeValue,
		prayerMethod,
		setPrayerMethodValue,
		prayerTimeOffset,
		setPrayerTimeOffsetValue,
		prayerAlertType,
		setPrayerAlertTypeValue,
		prayerPreAlert,
		togglePrayerPreAlert,
		prayerNotchPopup,
		togglePrayerNotchPopup,
		prayerLat,
		prayerLon,
		setPrayerCoordsValue,
		timerSoundEnabled,
		toggleTimerSound,
		musicModeEnabled,
		toggleMusicMode,
		notchRememberPanel,
		toggleNotchRememberPanel,
		notchDefaultPanel,
		changeNotchDefaultPanel,
		musicCompactNotch,
		toggleMusicCompactNotch,
		shelfPersist,
		toggleShelfPersist,
		mediaLayout,
		toggleMediaLayout,
		mediaAmbienceEnabled,
		toggleAmbience,
		mediaCompactGlowEnabled,
		toggleCompactGlow,

		// Weather
		weatherEnabled,
		toggleWeather,
		tempUnitFahrenheit,
		toggleTempUnit,
		cityName,
		setCityName,
		citySearchResults,
		showCityDropdown,
		setShowCityDropdown,
		selectCity,
		handleCityClear,

		// Widgets
		statusWidgets,
		handleWidgetsChange,

		// Dock
		dockEnabled,
		toggleDock,
		dockMode,
		setDockModeValue,
		dockEdgeDelay,
		handleDockEdgeDelayChange,
		dockDisplay,
		setDockDisplayValue,
		dockIsolation,
		toggleDockIsolation,
		dockPreviewEnabled,
		toggleDockPreview,
		dockIconOnly,
		toggleDockIconOnly,
		dockSeparatorEnabled,
		toggleDockSeparator,
		startIcon,
		handleStartIconChange,
		dockAdaptive,
		toggleDockAdaptive,
		dockFixedWings,
		toggleDockFixedWings,
		dockWingTray,
		toggleDockWingTray,
		dockWingMedia,
		toggleDockWingMedia,
		dockFullWidth,
		toggleDockFullWidth,
		dockScale,
		handleDockScaleChange,
		dockPosition,
		setDockPositionValue,
		dockIconSize,
		handleDockIconSizeChange,
		dockFloating,
		toggleDockFloating,
		dockBottomOffset,
		handleDockBottomOffsetChange,
		dockStacksEnabled,
		toggleDockStacksEnabled,
		dockDragDropOpen,
		toggleDockDragDropOpen,
		dockWindowActions,
		toggleDockWindowActions,
		automationsEnabled,
		toggleAutomationsEnabled,
		dockWinNumberEnabled,
		toggleDockWinNumber,
		dockExtrasPosition,
		handleDockExtrasPositionChange,
		dockExtrasDrives,
		toggleDockExtrasDrives,
		dockExtrasHiddenDrives,
		toggleDockExtrasDrive,
		dockExtrasRecycleBin,
		toggleDockExtrasRecycleBin,
		dockTaskView,
		toggleDockTaskView,
		dockExtrasFolders,
		toggleDockExtraFolder,
		setDockExtraFolders,
		dockExtrasCustomFolders,
		handleAddDockExtraFolder,
		handleRemoveDockExtraFolder,

		// Overlays
		overlaysWorkMode,
		toggleOverlaysWorkMode,
		overlaysCycleKey,
		setOverlaysCycleKey,
		volumeOverlaySide,
		setVolumeOverlaySide,
		brightnessOverlaySide,
		setBrightnessOverlaySide,
		micOverlaySide,
		setMicOverlaySide,
		warmthOverlaySide,
		setWarmthOverlaySide,
		keyboardOverlaySide,
		setKeyboardOverlaySide,
		volumeOverlayEnabled,
		toggleVolumeOverlay,
		volumeEdgeEnabled,
		toggleVolumeEdge,
		brightnessOverlayEnabled,
		toggleBrightnessOverlay,
		brightnessEdgeEnabled,
		toggleBrightnessEdge,
		keyboardOverlayEnabled,
		toggleKeyboardOverlay,
		micOverlayEnabled,
		toggleMicOverlay,
		warmthOverlayEnabled,
		toggleWarmthOverlay,
		excludedApps,
		setExcludedApps,

		// Mouse & Radial Menu
		mouseRadialEnabled,
		toggleMouseRadial,
		mouseTriggerButton,
		handleMouseTriggerButtonChange,
		mouseTriggerMode,
		handleMouseTriggerModeChange,
		mousePlacement,
		handleMousePlacementChange,
		mouseMonitor,
		handleMouseMonitorChange,
		mouseSelectionMode,
		handleMouseSelectionModeChange,
		mouseAreaWedges,
		toggleMouseAreaWedges,
		mouseInstantActivate,
		handleMouseInstantActivateChange,
		mouseInstantDwellMs,
		handleMouseInstantDwellMsChange,
		mouseInstantSensitivity,
		handleMouseInstantSensitivityChange,
		mouseNumberLaunch,
		toggleMouseNumberLaunch,
		mouseNumberLabels,
		toggleMouseNumberLabels,
		mouseWorkspacePeek,
		toggleMouseWorkspacePeek,
		mouseWorkspacePeekStyle,
		handleMouseWorkspacePeekStyleChange,
		mouseWorkspacePeekDelayMs,
		handleMouseWorkspacePeekDelayMsChange,
		mouseGameModeEnabled,
		toggleMouseGameMode,
		mouseGameModeScope,
		handleMouseGameModeScopeChange,
		mouseGameModeBlockedApps,
		handleMouseGameModeBlockedAppsChange,
		mouseGameModeAutoDetect,
		toggleMouseGameModeAutoDetect,
		mouseSoundEnabled,
		toggleMouseSound,
		mouseSoundVolume,
		handleMouseSoundVolumeChange,
		mouseMenuRadius,
		handleMouseMenuRadiusChange,
		mouseIconSize,
		handleMouseIconSizeChange,
		mouseAppSpacing,
		handleMouseAppSpacingChange,
		mouseBackdropOpacity,
		handleMouseBackdropOpacityChange,
		mouseHoverColor,
		handleMouseHoverColorChange,
		mouseActivationThreshold,
		handleMouseActivationThresholdChange,
		mouseShowLabels,
		toggleMouseShowLabels,
		mouseAlwaysShowLabels,
		toggleMouseAlwaysShowLabels,
		mouseShowWorkspacePill,
		toggleMouseShowWorkspacePill,
		mouseOpenSound,
		handleMouseOpenSoundChange,
		mouseHoverSound,
		handleMouseHoverSoundChange,
		shareProvider,
		handleShareProviderChange,
		shareTempExpiry,
		handleShareTempExpiryChange,
		shareCustomUrl,
		handleShareCustomUrlChange,
		shareCustomField,
		handleShareCustomFieldChange,
		shareCustomHeaders,
		handleShareCustomHeadersChange,
		shareCustomJsonPath,
		handleShareCustomJsonPathChange,
		shareAutoCopy,
		toggleShareAutoCopy,

		// Screen Recording & Meeting AI
		screenRecMode,
		handleScreenRecModeChange,
		screenRecFps,
		handleScreenRecFpsChange,
		screenRecSystemAudio,
		toggleScreenRecSystemAudio,
		screenRecMic,
		toggleScreenRecMic,
		meetingAiDefaultMode,
		handleMeetingAiDefaultModeChange,
		meetingAiVisionInterval,
		handleMeetingAiVisionIntervalChange,

		// Per-App Suppression Rules
		appRulesJson,
		handleAppRulesChange,

		// Converter
		converterEnabled,
		toggleConverterEnabled,
		converterTriggerKey,
		handleConverterTriggerKeyChange,
		converterFlipKey,
		handleConverterFlipKeyChange,
		converterBrowserDrag,
		toggleConverterBrowserDrag,
		converterOutputMode,
		handleConverterOutputModeChange,
		converterOutputFolder,
		handleConverterOutputFolderChange,
		converterExplorerMenu,

		// Notifications
		notificationsEnabled,
		toggleNotifications,
		notificationsSilent,
		toggleNotificationsSilent,
		notificationsNotchEnabled,
		toggleNotificationsNotch,

		// Translator
		translatorEnabled,
		toggleTranslatorEnabled,
		translatorEngine,
		handleTranslatorEngineChange,
		translatorProvider,
		handleTranslatorProviderChange,
		translatorApiKey,
		handleTranslatorApiKeyChange,
		translatorGroqApiKey,
		handleTranslatorGroqApiKeyChange,
		translatorOpenaiApiKey,
		handleTranslatorOpenaiApiKeyChange,
		translatorCustomApiUrl,
		handleTranslatorCustomApiUrlChange,
		translatorCustomApiKey,
		handleTranslatorCustomApiKeyChange,
		translatorCustomModel,
		handleTranslatorCustomModelChange,
		translatorCustomApiFormat,
		handleTranslatorCustomApiFormatChange,
		translatorTargetLanguage,
		handleTranslatorTargetLanguageChange,
		translatorOutputMode,
		handleTranslatorOutputModeChange,
		translatorDisplayTarget,
		handleTranslatorDisplayTargetChange,
		translatorSelectAllFallback,
		toggleTranslatorSelectAllFallback,
		translatorAutoPasteArToEn,
		toggleTranslatorAutoPasteArToEn,
		translatorHotkeyArToEn,
		translatorHotkeyAnyToAr,
		translatorHotkeyScreen,
		translatorHotkeyFullpage,
		translatorHotkeyToggle,
		handleTranslatorHotkeyChange,
		translatorFontSize,
		handleTranslatorFontSizeChange,
		translatorCardTimeoutSec,
		handleTranslatorCardTimeoutSecChange,
		translatorOverlayOpacity,
		handleTranslatorOverlayOpacityChange,
		translatorCustomPromptInplace,
		handleTranslatorCustomPromptInplaceChange,
		translatorCustomPromptQuick,
		handleTranslatorCustomPromptQuickChange,

		// AI Chat
		aiChatEnabled,
		toggleAiChatEnabled,
		aiChatProvider,
		handleAiChatProviderChange,
		aiChatSystemPrompt,
		handleAiChatSystemPromptChange,
		localAiIdleTimeout,
		handleLocalAiIdleTimeoutChange,
		voiceEnabled,
		toggleVoiceEnabled,
		voiceEngine,
		handleVoiceEngineChange,
		voiceModel,
		handleVoiceModelChange,
		voiceLanguage,
		handleVoiceLanguageChange,
		voiceHotkey,
		handleVoiceHotkeyChange,
		voiceAutoPaste,
		toggleVoiceAutoPaste,
		voiceOutputMode,
		handleVoiceOutputModeChange,
		voiceMultiHotkeys,
		toggleVoiceMultiHotkeys,
		voiceHotkeyPaste,
		handleVoiceHotkeyPasteChange,
		voiceHotkeyShelf,
		handleVoiceHotkeyShelfChange,
		voiceHotkeyNote,
		handleVoiceHotkeyNoteChange,
		voiceHotkeyTask,
		handleVoiceHotkeyTaskChange,
		voiceTriggerMode,
		handleVoiceTriggerModeChange,

		// Tasks & Notes
		tasksEnabled,
		toggleTasksEnabled,
		tasksDefaultTab,
		handleTasksDefaultTabChange,
		tasksShowTasksTab,
		toggleTasksShowTasksTab,
		tasksShowNotesTab,
		toggleTasksShowNotesTab,
		tasksShowQuickAdd,
		toggleTasksShowQuickAdd,
		tasksShowCompleted,
		toggleTasksShowCompleted,
		tasksShowTaskNotes,
		toggleTasksShowTaskNotes,
		tasksShowSourceBadge,
		toggleTasksShowSourceBadge,
		tasksDensity,
		handleTasksDensityChange,
		tasksDefaultSource,
		handleTasksDefaultSourceChange,
		tasksAutoSync,
		toggleTasksAutoSync,
		tasksSyncIntervalSec,
		handleTasksSyncIntervalSecChange,
		tasksNotionToken,
		handleTasksNotionTokenChange,
		tasksNotionTasksDb,
		handleTasksNotionTasksDbChange,
		tasksNotionNotesDb,
		handleTasksNotionNotesDbChange,
		tasksGoogleClientId,
		handleTasksGoogleClientIdChange,
		tasksGoogleClientSecret,
		handleTasksGoogleClientSecretChange,
		tasksGoogleListId,
		handleTasksGoogleListIdChange,

		// Updates
		updateStatus,
		updateProgress,
		updateVersion,
		appVersion,
		checkForUpdates,
		installUpdate,

		// Import / Export
		exportStatus,
		importStatus,
		handleExportSettings,
		handleImportSettings,

		// Utilities
		restartHelium: () => invoke("restart_helium"),
		resetToDefaults,
		quitHelium: () => invoke("quit_helium"),
	};
}
