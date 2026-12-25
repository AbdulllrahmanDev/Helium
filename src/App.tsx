import { motion, AnimatePresence, useAnimation } from "framer-motion";
import { useEffect, useLayoutEffect, useState, useCallback, useMemo, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getVersion } from "@tauri-apps/api/app";
import { useI18n } from "./i18n";
import type { UpdateCheckResult } from "./updater";
import { batteryTooltip, type BatteryDetails } from "./batteryTooltip";
import {
	createRegionSender,
	measureElements,
	notchPillBox,
	onPixelRatioChange,
	type NotchPosition,
	type RegionRect
} from "./windowRegion";
import { currentNotchScreenFactor } from "./notchScale";
import "./App.css";
import { initTheme } from "./theme";
import { useTauriEvent } from "./hooks/useTauriEvent";
import { useNotchLook } from "./notch/notchLook";
import {
	PlayIcon,
	PauseIcon,
	SkipBackIcon,
	SkipForwardIcon,
	VolumeLowIcon,
	VolumeHighIcon,
	MusicNoteIcon,
	HeadphonesIcon
} from "./icons";
import { CompactMediaPlayer } from "./CompactMediaPlayer";
import { useWeather } from "./hooks/useWeather";
import { useSettingsSync } from "./hooks/useSettingsSync";
import {
	settingsStore,
	subscribeTauriSettingsSync,
	useSetting
} from "./settings/settingsStore";
import { NotchNavBar, type NotchNavItem, type NotchNavTabId } from "./notch/components/NotchNavBar";
import { NotchFixedWings } from "./notch/components/NotchFixedWings";
import { useTrailingThrottle } from "./hooks/useTrailingThrottle";
import { useVoiceNotch } from "./hooks/useVoiceNotch";
import { voiceNotchSize } from "./notch/utils/voiceView";
import { reloadIfMirrorWasStale } from "./hooks/settingsMirror";
import { NotchNotificationBanner } from "./notch/components/NotchNotificationBanner";
import {
	ContextClipboardPulseBar,
	ContextMeetingBar,
	type ClipboardPulseEvent,
	type MeetingContextState
} from "./notch/components/ContextNotchBars";
import { useWindowsNotifications } from "./notch/hooks/useWindowsNotifications";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { buildShelfDragCardPng } from "./utils/shelfDragCard";
import type { WidgetConfig } from "./components/StatusWidgetConfig";
import { EdgeSurface } from "./components/EdgeSurface";
import { WifiPanel } from "./components/WifiPanel";
import { BluetoothPanel } from "./components/BluetoothPanel";
import { PrayerTimesPanel } from "./components/PrayerTimesPanel";
import { TasksNotchPanel } from "./components/TasksNotchPanel";
import { AiChatNotchPanel } from "./components/AiChatNotchPanel";
import { AutomationsNotchPanel } from "./components/AutomationsNotchPanel";
import { ClipboardNotchPanel } from "./components/ClipboardNotchPanel";
import { VortexNotchPanel } from "./components/VortexNotchPanel";
import { VoiceNotchBar } from "./components/VoiceNotchBar";
import { AthanNotchBanner } from "./components/AthanNotchBanner";
import {
	ScreenRecorderPanel,
	type ScreenRecordStatus
} from "./components/ScreenRecorderPanel";
import {
	MeetingAiPanel,
	type MeetingAiStatus
} from "./components/MeetingAiPanel";
import type { TasksNotchConfig, TasksSnapshot, TasksSubTab } from "./types/tasks";
import type { AiChatNotchConfig, AiChatProviderChoice } from "./types/aiChat";
import { NotificationPanel } from "./components/NotificationPanel";
import { usePrayerTimes, formatPrayerTime } from "./hooks/usePrayerTimes";
import {
	Cpu,
	MemoryStick,
	HardDrive,
	ArrowUpDown,
	BellRing,
	QrCode,
	ChevronLeft,
	ChevronRight,
	Download,
	Inbox,
	Music
} from "lucide-react";

/**
 * The notch has two kinds of content:
 * - Panels are tools the user chooses. A click opens the last-used panel by
 *   default, or a selected fixed panel when panel memory is turned off.
 * - Live activities (music, a set timer, a filled shelf) show a compact form in
 *   the pill or a bubble beside it, and opening one shows its own view, which
 *   stands alone (no panel arrows) and is never remembered as the last panel.
 *   Dragging files onto the notch also opens the shelf. Wheel/swipe switches
 *   between tool panels, including when a live activity occupies the pill.
 */
import {
	type NotchPanel,
	NOTCH_PANELS,
	asNotchPanel,
	NOTCH_FLOAT_GAP,
	SHELF_MAX_ITEMS,
	type MediaInfo,
	type WifiStatus,
	type ShelfPreview,
	type ShelfItem,
	type NotchPanelMode,
	type NotchTranslationState,
	type NotchConverterToastState
} from "./notch/types";
import {
	BatteryIcon,
	GreenDownArrowIcon,
	Visualizer,
	calendarMonthRows,
	TitleMarquee
} from "./notch/components/NotchAtoms";
import { NotchCommandCenterPanel } from "./notch/components/NotchCommandCenterPanel";
import { NotchTranslatorCard } from "./notch/components/NotchTranslatorCard";
import { NotchConverterCard } from "./notch/components/NotchConverterCard";
import { NotchCalendarTimerPanel } from "./notch/components/NotchCalendarTimerPanel";
import { NotchShelfPanel } from "./notch/components/NotchShelfPanel";
import { useNotchTimer } from "./notch/hooks/useNotchTimer";
import { useNotchShare } from "./notch/hooks/useNotchShare";
import { useVortexDownloader } from "./notch/hooks/useVortexDownloader";
import { NotchCommandPalette } from "./notch/components/NotchCommandPalette";
import { subscribe } from "./hooks/useTauriEvent";

export { Visualizer };

function App() {
	const { t, lang, dir } = useI18n();
	const nu = t.notchUi;

	useEffect(() => {
		const unsubTheme = initTheme();
		const unsubStore = subscribeTauriSettingsSync();
		return () => {
			unsubTheme();
			unsubStore();
		};
	}, []);

	const [time, setTime] = useState("");
	const [isHovered, setIsHovered] = useState(false);
	// Expanded into a panel by a click. Hover alone only peeks.
	const [isOpen, setIsOpen] = useState(false);
	const isOpenRef = useRef(false);
	isOpenRef.current = isOpen;
	const [isReady, setIsReady] = useState(false);
	const [userScale, setScale] = useState(() =>
		parseFloat(localStorage.getItem("helium-scale") || "1.0")
	);
	// The notch grows and shrinks with its display on top of the user's
	// scale; the backend sizes the window with the same factor.
	const [screenFactor, setScreenFactor] = useState(currentNotchScreenFactor);
	useEffect(() => {
		const update = () => setScreenFactor(currentNotchScreenFactor());
		window.addEventListener("resize", update);
		const stopRatio = onPixelRatioChange(update);
		return () => {
			window.removeEventListener("resize", update);
			stopRatio();
		};
	}, []);
	const scale = userScale * screenFactor;
	const [timeFormat24h, setTimeFormat24h] = useState(
		() => localStorage.getItem("helium-time-format-24h") === "true"
	);

	const [batteryLevel, setBatteryLevel] = useState(100);
	const [isCharging, setIsCharging] = useState(false);
	// Fetched when the pointer reaches the battery widget, for its tooltip.
	const [batteryDetails, setBatteryDetails] = useState<BatteryDetails | null>(null);
	// The status widget whose tooltip is open, the side of the pill it hangs
	// from, and the distance from the widget to just past that edge.
	const [statusTooltip, setStatusTooltip] = useState<{
		id: string;
		side: "below" | "left" | "right";
		offset: number;
	} | null>(null);
	const statusTooltipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	// Width the hovered status strip needs so neither side runs into the clock.
	const [statusFitWidth, setStatusFitWidth] = useState(0);
	const [showPowerPulse, setShowPowerPulse] = useState(false);
	const [showLowBatteryPulse, setShowLowBatteryPulse] = useState(false);
	const [lowBatteryThreshold, setLowBatteryThreshold] = useState(() =>
		parseInt(localStorage.getItem("helium-low-battery-threshold") || "20")
	);
	const prevChargingRef = useRef<boolean | null>(null);
	const powerPulseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const lowBatteryPulseShownRef = useRef<boolean>(false);

	const [eventPeek, setEventPeek] = useState(false);
	const eventPeekTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const updatePulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const triggerEventPeek = useCallback((duration = 3000) => {
		setEventPeek(true);
		if (eventPeekTimeoutRef.current) clearTimeout(eventPeekTimeoutRef.current);
		eventPeekTimeoutRef.current = setTimeout(() => setEventPeek(false), duration);
	}, []);

	const [notchMode, setNotchMode] = useState(() => {
		const raw = localStorage.getItem("helium-notch-mode") || "fixed";
		if (raw === "auto-hide") return "smart";
		return raw;
	});
	const [notchWorkDelay, setNotchWorkDelay] = useState(() => {
		const val = localStorage.getItem("helium-notch-work-delay");
		if (val && val.trim().toLowerCase() === "never") return "never";
		const parsed = val !== null ? parseInt(val, 10) : 0;
		return Number.isFinite(parsed) ? String(Math.min(10000, Math.max(0, parsed))) : "0";
	});
	const [notchPosition, setNotchPosition] = useState<NotchPosition>(() => {
		const val = localStorage.getItem("helium-notch-position");
		return val === "left" || val === "right" ? val : "center";
	});
	const notchWorkDelayRef = useRef(notchWorkDelay);
	notchWorkDelayRef.current = notchWorkDelay;
	const isOverlappedRef = useRef(false);
	const isWorkNeverOverlappedRef = useRef(false);

	useEffect(() => {
		if (isReady && prevChargingRef.current !== null && prevChargingRef.current !== isCharging) {
			const dur = notchMode === "work" ? 1000 : 4000;
			setShowPowerPulse(true);
			if (notchMode === "peek" || notchMode === "work") triggerEventPeek(dur);
			if (powerPulseTimeoutRef.current) clearTimeout(powerPulseTimeoutRef.current);
			powerPulseTimeoutRef.current = setTimeout(() => {
				setShowPowerPulse(false);
			}, dur);
		}
		prevChargingRef.current = isCharging;
	}, [isCharging, isReady, notchMode, triggerEventPeek]);

	useEffect(() => {
		// Trigger pulse when dropping below threshold while discharging
		if (
			isReady &&
			batteryLevel <= lowBatteryThreshold &&
			!isCharging &&
			!lowBatteryPulseShownRef.current
		) {
			const dur = notchMode === "work" ? 1000 : 5000;
			setShowLowBatteryPulse(true);
			if (notchMode === "peek" || notchMode === "work") triggerEventPeek(dur);
			lowBatteryPulseShownRef.current = true;
			setTimeout(() => setShowLowBatteryPulse(false), dur);
		}

		// Reset the "shown" state if battery is charged or threshold is lowered
		if (isCharging || batteryLevel > lowBatteryThreshold) {
			lowBatteryPulseShownRef.current = false;
		}
	}, [batteryLevel, isCharging, lowBatteryThreshold, isReady, notchMode, triggerEventPeek]);

	// Weather state (managed by useWeather hook)

	// Media state
	const [isPlaying, setIsPlaying] = useState(false);
	const [mediaInfo, setMediaInfo] = useState<MediaInfo>({
		title: "",
		artist: "",
		is_playing: false,
		has_media: false
	});
	const [albumArtUrl, setAlbumArtUrl] = useState<string | null>(null);
	const [albumArtKey, setAlbumArtKey] = useState(0);
	const [volume, setVolume] = useState(0.5);
	const [isMuted, setIsMuted] = useState(false);
	// Sliders show 0 while muted, matching the overlay HUD.
	const displayVolume = isMuted ? 0 : volume;
	// Null until the first successful fetch so the pill can't flash a wrong
	// default on startup.
	const [wifiStatus, setWifiStatus] = useState<WifiStatus | null>(null);
	const wifiEnabled = wifiStatus?.enabled ?? false;
	const wifiConnected = wifiStatus?.connected ?? false;
	const [bluetoothEnabled, setBluetoothEnabled] = useState(true);
	const [bluetoothBusy, setBluetoothBusy] = useState(false);
	const bluetoothTogglingRef = useRef(false);
	// Names of connected Bluetooth devices, for the controls tile.
	const [btConnectedNames, setBtConnectedNames] = useState<string[]>([]);
	const [batterySaverEnabled, setBatterySaverEnabled] = useState(false);
	const [currentBrightness, setCurrentBrightness] = useState(50);

	// System metrics for status widgets
	const [cpuUsage, setCpuUsage] = useState(0);
	const [ramUsage, setRamUsage] = useState(0);
	const [diskSpace, setDiskSpace] = useState(0);
	const [netUpSpeed, setNetUpSpeed] = useState(0);
	const [netDownSpeed, setNetDownSpeed] = useState(0);
	const [statusWidgets, setStatusWidgets] = useState<WidgetConfig>({
		left: ["weather"],
		right: ["battery"]
	});

	const [windowLabel, setWindowLabel] = useState<string>("");
	useEffect(() => {
		setWindowLabel(getCurrentWebviewWindow().label);
	}, []);

	// Only the main notch schedules alerts and plays the athan; the other notches follow it.
	const prayerTimes = usePrayerTimes({ owner: windowLabel === "main" });
	const showAthanBanner = prayerTimes.athanBannerVisible;

	// Update state
	const [updateAvailable, setUpdateAvailable] = useState(false);
	const [showUpdateIndicator, setShowUpdateIndicator] = useState(
		() => localStorage.getItem("helium-show-update-indicator") !== "false"
	);
	const [showUpdatePulse, setShowUpdatePulse] = useState(false);

	useEffect(() => {
		if (windowLabel !== "main") return;

		let unlisten: (() => void) | undefined;
		let disposed = false;

		listen<UpdateCheckResult>("update-available", (event) => {
			setUpdateAvailable(event.payload.available);
			if (!event.payload.available) {
				setShowUpdatePulse(false);
				if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
				return;
			}
			const dur = notchMode === "work" ? 1000 : 6000;
			setShowUpdatePulse(true);
			if (notchMode === "peek" || notchMode === "work") triggerEventPeek(dur);
			if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
			updatePulseTimerRef.current = setTimeout(() => {
				setShowUpdatePulse(false);
			}, dur);
		}).then((fn) => {
			if (disposed) fn();
			else unlisten = fn;
		});

		invoke<UpdateCheckResult>("get_update_state")
			.then((state) => {
				// Only restore a badge; clearing is left to check results so a
				// late mount read cannot race an "update-available" event.
				if (state.available) setUpdateAvailable(true);
			})
			.catch((e) => console.error("Failed to read update state:", e));

		return () => {
			disposed = true;
			unlisten?.();
			if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
		};
	}, [windowLabel, notchMode, triggerEventPeek]);

	const [notchTranslation, setNotchTranslation] = useState<NotchTranslationState | null>(null);
	const [notchTranslationCopied, setNotchTranslationCopied] = useState(false);
	const [notchTranslationRemainingPct, setNotchTranslationRemainingPct] = useState(100);
	const notchTranslationOpen = notchTranslation !== null;
	const notchTranslationOpenRef = useRef(false);
	notchTranslationOpenRef.current = notchTranslationOpen;

	const [notchConverterToast, setNotchConverterToast] = useState<NotchConverterToastState | null>(null);
	const notchConverterOpen = notchConverterToast !== null;
	const notchConverterOpenRef = useRef(false);
	notchConverterOpenRef.current = notchConverterOpen;
	const seenConverterJobIdsRef = useRef<Set<string>>(new Set());

	const addShelfTextRef = useRef<(text: string) => void>(() => {});
	const { voiceState, setVoiceState, voiceLevel, voiceOpen, voiceOpenRef } = useVoiceNotch({
		windowLabel,
		getRestingMode: () => restingModeRef.current,
		addShelfTextRef,
		onExpand: () => setIsExpanded(true),
		onSetPanelMode: (updater) => setNotchPanelMode(updater)
	});

	const [isVisible, setIsVisible] = useState(true);
	const isVisibleRef = useRef(true);
	isVisibleRef.current = isVisible;
	const [isImpacted, setIsImpacted] = useState(false);
	const [isExpanded, setIsExpanded] = useState(false);
	const [startupAnimating, setStartupAnimating] = useState(false);

	const [dockMode, setDockMode] = useState(() => {
		const raw = localStorage.getItem("helium-dock-mode") || "smart";
		if (raw === "auto-hide") return "smart";
		return raw;
	});
	const [notificationBannerOpen, setNotificationBannerOpen] = useState(false);
	const notificationBannerOpenRef = useRef(false);
	notificationBannerOpenRef.current = notificationBannerOpen;
	const [dockEnabled, setDockEnabled] = useState(
		() => localStorage.getItem("helium-dock-enabled") === "true"
	);
	const [isNotchHovered, setIsNotchHovered] = useState(false);

	const [isEdgeHovered, setIsEdgeHovered] = useState(false);
	const isEdgeHoveredRef = useRef(false);
	isEdgeHoveredRef.current = isEdgeHovered;
	const [isOverlapped, setIsOverlapped] = useState(false);
	const [interactionState, setInteractionState] = useState<"active" | "grace" | "none">("none");
	const notchRef = useRef<HTMLDivElement>(null);
	// Measured to fit the hovered status strip; see statusFitWidth.
	const leftWidgetsRef = useRef<HTMLDivElement>(null);
	const rightWidgetsRef = useRef<HTMLDivElement>(null);
	const timeCenterRef = useRef<HTMLDivElement>(null);
	const musicBubbleRef = useRef<HTMLButtonElement>(null);
	const shelfBubbleRef = useRef<HTMLButtonElement>(null);
	const navRailRef = useRef<HTMLDivElement>(null);
	const notchEnabled = useSetting("helium-notch-enabled");
	const notchEnabledRef = useRef(notchEnabled);
	notchEnabledRef.current = notchEnabled;
	const showFixedWingsRef = useRef(false);
	const [rightCcClosing, setRightCcClosing] = useState(false);
	const rightCcCloseTimerRef = useRef<number | null>(null);
	const startRightCcClose = () => {
		setRightCcClosing(true);
		if (rightCcCloseTimerRef.current) window.clearTimeout(rightCcCloseTimerRef.current);
		rightCcCloseTimerRef.current = window.setTimeout(() => {
			rightCcCloseTimerRef.current = null;
			setRightCcClosing(false);
		}, 240);
	};
	const notchFixedWings = useSetting("helium-notch-fixed-wings");
	const notchWingActiveApp = useSetting("helium-notch-wing-active-app");
	const notchWingWindowControls = useSetting("helium-notch-wing-window-controls");
	const notchWingStatus = useSetting("helium-notch-wing-status");
	const notchNavPosition = useSetting("helium-notch-nav-position");
	const reportNotchRect = useRef<() => void>(() => {});
	const lastReportedNotchRectRef = useRef("");
	const targetBoxRef = useRef({ width: 34, height: 34, y: 250, visible: false });
	// The pill's target box in window CSS px, and the sender that applies the
	// notch window's region (holding earlier regions while it shrinks).
	const pillTargetRef = useRef<RegionRect | null>(null);
	const sendNotchRegion = useMemo(
		() =>
			createRegionSender((rects) => {
				invoke("set_window_region", { rects }).catch(() => {});
			}),
		[]
	);

	// Recomputes the notch window's region from the pill's target box and the
	// floating parts drawn around it, and sends it if it changed. Reads only
	// refs and the DOM, so it is safe to call from any callback.
	const updateNotchRegion = () => {
		if (!notchEnabledRef.current) {
			sendNotchRegion(measureElements([[".screen-corner", 0]]));
			return;
		}
		const wanted: RegionRect[] = [];
		if (pillTargetRef.current) wanted.push(pillTargetRef.current);
		if (
			targetBoxRef.current.visible &&
			targetBoxRef.current.y >= 0 &&
			notchRef.current
		) {
			const r = notchRef.current.getBoundingClientRect();
			if (r.width > 0 && r.height > 0) {
				const pad = 24 * scale;
				wanted.push({
					x: r.left - pad,
					y: Math.max(0, r.top),
					width: r.width + pad * 2,
					height: r.height + pad
				});
			}
		}
		// Each floating part, padded to cover what it paints outside its box: a
		// tooltip card's shadow reaches 20px out plus a 6px drop, a bubble's
		// glow less, and the screen corners nothing.
		wanted.push(
			...measureElements([
				[".activity-bubble", 16],
				[".status-tooltip", 28],
				[".notch-nav-rail", 16],
				[".notch-fixed-topbar", 0],
				[".screen-corner", 0]
			])
		);
		sendNotchRegion(wanted);
	};
	const [systemSettingsReady, setSystemSettingsReady] = useState(false);
	const [waitForStartupSplash, setWaitForStartupSplash] = useState(false);
	const initialSystemSyncDone = useRef(false);
	const splashDone = useRef(false);
	const systemSyncQueue = useRef<Promise<void>>(Promise.resolve());
	const appliedDock = useRef<{ enabled: boolean; mode: string } | null>(null);
	const appliedNotchMode = useRef<string | null>(null);

	const NOTCH_EDGE_INSET = 24;
	isOverlappedRef.current = isOverlapped;
	const [clipboardPulseOpen, setClipboardPulseOpen] = useState(false);
	const isWorkNeverOverlapped =
		notchMode === "work" &&
		notchWorkDelay === "never" &&
		isOverlapped &&
		!notificationBannerOpen &&
		!clipboardPulseOpen &&
		!notchTranslationOpen &&
		!notchConverterOpen &&
		!showAthanBanner;
	isWorkNeverOverlappedRef.current = isWorkNeverOverlapped;
	const effectiveEdgeHovered = isEdgeHovered && !isWorkNeverOverlapped;
	const isAnyInteraction =
		isHovered ||
		isNotchHovered ||
		effectiveEdgeHovered ||
		eventPeek ||
		notchTranslationOpen ||
		notchConverterOpen ||
		notificationBannerOpen ||
		clipboardPulseOpen ||
		showPowerPulse ||
		showLowBatteryPulse ||
		showUpdatePulse ||
		voiceOpen;
	const [notchPanelMode, setNotchPanelMode] = useState<NotchPanelMode>("status");
	const isHidden =
		!startupAnimating &&
		!showAthanBanner &&
		!notchTranslationOpen &&
		!notchConverterOpen &&
		!notificationBannerOpen &&
		!clipboardPulseOpen &&
		!showPowerPulse &&
		!showLowBatteryPulse &&
		!showUpdatePulse &&
		!voiceOpen &&
		!(notchPanelMode === "palette" && isOpen) &&
		(notchMode === "smart" || notchMode === "work") &&
		isOverlapped &&
		interactionState === "none";

	useEffect(() => {
		if (isAnyInteraction) {
			setInteractionState("active");
		} else if (interactionState !== "none") {
			setInteractionState("grace");
			const timer = setTimeout(() => setInteractionState("none"), 800);
			return () => clearTimeout(timer);
		}
	}, [isAnyInteraction]);

	useEffect(() => {
		if (windowLabel) {
			invoke("set_notch_hovered", { hovered: isNotchHovered }).catch(() => {});
		}
	}, [isNotchHovered, windowLabel]);

	useEffect(() => {
		if (!notchEnabled) {
			setIsOpen(false);
			setIsHovered(false);
			setIsNotchHovered(false);
			setIsEdgeHovered(false);
		}
	}, [notchEnabled]);

	// Tell the backend whether the notch is actually on screen so a hidden
	// notch (smart/peek mode) stays click-through instead of swallowing clicks
	// in its footprint.
	useEffect(() => {
		if (windowLabel) {
			invoke("set_notch_visible", { visible: notchEnabled && isVisible && !isHidden }).catch(() => {});
		}
	}, [notchEnabled, isVisible, isHidden, windowLabel]);

	useEffect(() => {
		const updateRect = () => {
			if (notchRef.current && windowLabel) {
				// Activity bubbles sit beside the pill and must stay clickable too.
				const rects = [
					notchRef.current,
					musicBubbleRef.current,
					shelfBubbleRef.current,
					navRailRef.current
				]
					.filter((el): el is NonNullable<typeof el> => el !== null)
					.map((el) => el.getBoundingClientRect());
				let left = Math.min(...rects.map((r) => r.left));
				let top = Math.min(...rects.map((r) => r.top));
				let right = Math.max(...rects.map((r) => r.right));
				let bottom = Math.max(...rects.map((r) => r.bottom));

				// Include the target notch box while visible so backend hit-testing
				// covers the full expanding area immediately instead of closing mid-spring.
				const tb = targetBoxRef.current;
				if (tb.visible && tb.y >= 0) {
					const targetW = tb.width * scale;
					const targetH = tb.height * scale;
					const targetLeft =
						notchPosition === "left"
							? NOTCH_EDGE_INSET * scale
							: notchPosition === "right"
								? window.innerWidth - targetW - NOTCH_EDGE_INSET * scale
								: (window.innerWidth - targetW) / 2;
					const targetTop = tb.y * scale;
					left = Math.min(left, targetLeft);
					top = Math.min(Math.max(0, top), targetTop);
					right = Math.max(right, targetLeft + targetW);
					bottom = Math.max(bottom, targetTop + targetH);
				}

				if (showFixedWingsRef.current) {
					left = 0;
					top = 0;
					right = Math.max(right, window.innerWidth);
					bottom = Math.max(bottom, Math.round(36 * scale));
				}

				const payload = {
					x: Math.round(left),
					y: Math.round(top),
					width: Math.round(right - left),
					height: Math.round(bottom - top)
				};
				const key = `${payload.x},${payload.y},${payload.width},${payload.height}`;
				if (key !== lastReportedNotchRectRef.current) {
					lastReportedNotchRectRef.current = key;
					invoke("update_notch_rect", { rect: payload }).catch(() => {});
				}
				// Bubbles finishing their entrance land here too.
				updateNotchRegion();
			}
		};
		reportNotchRect.current = updateRect;

		updateRect();
		window.addEventListener("resize", updateRect);
		const observer = new ResizeObserver(updateRect);
		if (notchRef.current) observer.observe(notchRef.current);

		return () => {
			window.removeEventListener("resize", updateRect);
			observer.disconnect();
		};
	}, [isExpanded, isHidden, windowLabel, scale, notchPosition]);

	useEffect(() => {
		if (!windowLabel) return;

		// Only animate the main top-bar
		if (windowLabel !== "main") {
			setIsReady(true);
			setIsImpacted(true);
			setIsExpanded(true);
			invoke("setup_shelf_drop").catch(() => {});
			return;
		}

		const proceedWithStartup = () => {
			let marked = false;
			// Reveals the notch and tells Rust it may reserve the fixed-mode
			// strip. The strip is never reserved before this, so a notch that
			// cannot paint never leaves an empty gap at the top.
			const markReady = () => {
				if (marked) return;
				marked = true;
				setStartupAnimating(true);
				setIsReady(true);
				// WebView2 may only create its render child once shown, so
				// refresh the drop targets.
				invoke("setup_shelf_drop").catch(() => {});
				invoke("notch_frontend_ready").catch(() => {});
				setTimeout(() => {
					setIsImpacted(true);
					setIsExpanded(true);
				}, 240);
				setTimeout(() => setStartupAnimating(false), 4000);
			};
			const checkVisibility = async () => {
				try {
					const win = getCurrentWebviewWindow();
					if (await win.isVisible()) {
						markReady();
						return true;
					}
				} catch (e) {}
				return false;
			};

			let attempts = 0;
			const interval = setInterval(async () => {
				attempts++;
				if (await checkVisibility()) {
					clearInterval(interval);
				} else if (attempts > 20) {
					// The window is shown late on slow machines or when the
					// notch display was missing at launch. Never stay stuck
					// unready: showing the notch also shows the window.
					clearInterval(interval);
					markReady();
				}
			}, 200);

			checkVisibility();
			return interval;
		};

		// Mirror Overlay.tsx's splash decision so we only wait when a splash will actually fire.
		// Overlay always emits splash-done, but on a normal relaunch it emits it near-instantly
		// (after one async getVersion() call) — before this listener would be registered.
		// By making the same decision here we avoid a race and avoid any unnecessary delay.
		const firstRun = localStorage.getItem("helium-first-run") === null;
		const storedVersion = localStorage.getItem("helium-app-version");

		const waitForSplash = () => {
			// Splash is definitely coming — register listener now (2800ms animation gives us plenty of time)
			let started = false;
			let interval: ReturnType<typeof setInterval> | undefined;
			const unlistenSplash = listen("splash-done", () => {
				if (started) return;
				started = true;
				interval = proceedWithStartup();
				unlistenSplash.then((fn) => fn());
			});
			const safetyTimer = setTimeout(() => {
				if (started) return;
				started = true;
				interval = proceedWithStartup();
				unlistenSplash.then((fn) => fn());
			}, 6000);
			return () => {
				clearTimeout(safetyTimer);
				if (interval) clearInterval(interval);
				unlistenSplash.then((fn) => fn());
			};
		};

		if (firstRun || storedVersion === null) {
			// Splash is definitely showing — wait for it
			return waitForSplash();
		}

		// Has a version key — need async check to know if version changed
		let interval: ReturnType<typeof setInterval> | undefined;
		getVersion()
			.then((currentVersion) => {
				if (storedVersion !== currentVersion) {
					// Version changed — splash is coming, wait for it
					// (splash takes 2800ms so there's plenty of time to register the listener)
					waitForSplash();
				} else {
					// Same version — no splash, start immediately
					interval = proceedWithStartup();
				}
			})
			.catch(() => {
				interval = proceedWithStartup();
			});
		return () => {
			if (interval) clearInterval(interval);
		};
	}, [windowLabel]);

	// Settings state
	const [settingsWeatherEnabled, setSettingsWeatherEnabled] = useState(
		() => localStorage.getItem("helium-weather-enabled") !== "false"
	);
	const [settingsCalendarEnabled, setSettingsCalendarEnabled] = useState(
		() => localStorage.getItem("helium-calendar-enabled") !== "false"
	);
	const [settingsPrayerEnabled, setSettingsPrayerEnabled] = useState(
		() => localStorage.getItem("helium-prayer-enabled") !== "false"
	);
	const [tasksConfig, setTasksConfig] = useState<TasksNotchConfig>(() => ({
		enabled: localStorage.getItem("helium-tasks-enabled") !== "false",
		defaultTab:
			localStorage.getItem("helium-tasks-default-tab") === "notes"
				? "notes"
				: localStorage.getItem("helium-tasks-default-tab") === "remember"
					? "remember"
					: "tasks",
		lastTab: localStorage.getItem("helium-tasks-last-tab") === "notes" ? "notes" : "tasks",
		showTasksTab: localStorage.getItem("helium-tasks-show-tasks") !== "false",
		showNotesTab: localStorage.getItem("helium-tasks-show-notes") !== "false",
		showCompleted: localStorage.getItem("helium-tasks-show-completed") !== "false",
		showTaskNotes: localStorage.getItem("helium-tasks-show-task-notes") !== "false",
		showSourceBadge: localStorage.getItem("helium-tasks-show-source-badge") !== "false",
		showQuickAdd: localStorage.getItem("helium-tasks-show-quick-add") !== "false",
		density: localStorage.getItem("helium-tasks-density") === "compact" ? "compact" : "comfortable",
		defaultSource:
			localStorage.getItem("helium-tasks-default-source") === "local" ||
			localStorage.getItem("helium-tasks-default-source") === "google" ||
			localStorage.getItem("helium-tasks-default-source") === "notion"
				? (localStorage.getItem("helium-tasks-default-source") as "local" | "google" | "notion")
				: "auto",
		autoSync: localStorage.getItem("helium-tasks-auto-sync") !== "false",
		syncIntervalSec: parseInt(localStorage.getItem("helium-tasks-sync-interval") || "120", 10) || 120
	}));
	const [aiChatConfig, setAiChatConfig] = useState<AiChatNotchConfig>(() => {
		const rawProv = localStorage.getItem("helium-ai-chat-provider");
		const defaultProvider: AiChatProviderChoice =
			rawProv === "gemini" ||
			rawProv === "groq" ||
			rawProv === "openai" ||
			rawProv === "custom" ||
			rawProv === "local"
				? rawProv
				: "inherit";
		const rawSharedProv = localStorage.getItem("helium-translator-provider");
		const sharedProvider =
			rawSharedProv === "groq" || rawSharedProv === "openai" || rawSharedProv === "custom"
				? rawSharedProv
				: "gemini";
		return {
			enabled: localStorage.getItem("helium-ai-chat-enabled") !== "false",
			defaultProvider,
			sharedEngine: localStorage.getItem("helium-translator-engine") === "local" ? "local" : "cloud",
			sharedProvider
		};
	});
	const aiChatEnabledRef = useRef(aiChatConfig.enabled);
	aiChatEnabledRef.current = aiChatConfig.enabled;
	const [pendingAiDropPaths, setPendingAiDropPaths] = useState<string[]>([]);
	const consumePendingAiDrop = useCallback(() => setPendingAiDropPaths([]), []);
	const [pendingAiText, setPendingAiText] = useState<string | null>(null);
	const consumePendingAiText = useCallback(() => setPendingAiText(null), []);
	const [pendingAiCaptureScreen, setPendingAiCaptureScreen] = useState(false);
	const consumePendingAiCaptureScreen = useCallback(() => setPendingAiCaptureScreen(false), []);
	const [settingsClipboardEnabled, setSettingsClipboardEnabled] = useState(
		() => localStorage.getItem("helium-clipboard-enabled") !== "false"
	);
	const [settingsVortexEnabled, setSettingsVortexEnabled] = useState(
		() => localStorage.getItem("helium-vortex-enabled") !== "false"
	);
	const [settingsAutomationsEnabled, setSettingsAutomationsEnabled] = useState(
		() => localStorage.getItem("helium-automations-enabled") !== "false"
	);
	const [settingsPaletteEnabled, setSettingsPaletteEnabled] = useState(
		() => localStorage.getItem("helium-notch-palette-enabled") !== "false"
	);
	const settingsPaletteEnabledRef = useRef(settingsPaletteEnabled);
	settingsPaletteEnabledRef.current = settingsPaletteEnabled;

	const [notificationsEnabled, setNotificationsEnabled] = useState(
		() => localStorage.getItem("helium-notifications-enabled") !== "false"
	);
	const [notificationsSilent, setNotificationsSilent] = useState(
		() => localStorage.getItem("helium-notifications-silent") === "true"
	);
	const [notificationsNotchEnabled, setNotificationsNotchEnabled] = useState(
		() => localStorage.getItem("helium-notifications-notch-enabled") !== "false"
	);

	const setNotificationsSilentValue = useCallback((silent: boolean) => {
		setNotificationsSilent(silent);
		localStorage.setItem("helium-notifications-silent", String(silent));
		invoke("save_setting", { key: "helium-notifications-silent", value: String(silent) }).catch(console.error);
	}, []);

	const toggleNotificationsSilentSetting = () => {
		setNotificationsSilentValue(!notificationsSilent);
	};

	const [settingsTimerSoundEnabled, setSettingsTimerSoundEnabled] = useState(
		() => localStorage.getItem("helium-timer-sound-enabled") !== "false"
	);
	const [settingsTimerAutoDnd, setSettingsTimerAutoDnd] = useState(
		() => localStorage.getItem("helium-timer-auto-dnd") === "true"
	);
	const [settingsMusicModeEnabled, setSettingsMusicModeEnabled] = useState(
		() => localStorage.getItem("helium-music-mode-enabled") !== "false"
	);
	const [rememberPanelEnabled, setRememberPanelEnabled] = useState(
		() => (localStorage.getItem("helium-notch-remember-panel") ??
			localStorage.getItem("helium-notch-click-to-open")) !== "false"
	);
	const rememberPanelEnabledRef = useRef(rememberPanelEnabled);
	rememberPanelEnabledRef.current = rememberPanelEnabled;
	const [defaultPanel, setDefaultPanel] = useState<NotchPanel>(() =>
		asNotchPanel(localStorage.getItem("helium-notch-default-panel")) ?? "calendar"
	);
	// The panel the open notch was last left on. Opening the notch returns to it,
	// across restarts too (helium-notch-last-panel).
	const [lastPanel, setLastPanel] = useState<NotchPanel | null>(() =>
		asNotchPanel(localStorage.getItem("helium-notch-last-panel"))
	);
	const lastPanelRef = useRef<NotchPanel | null>(lastPanel);
	lastPanelRef.current = lastPanel;
	const [settingsMusicCompactNotch, setSettingsMusicCompactNotch] = useState(
		() => localStorage.getItem("helium-music-compact-notch") !== "false"
	);
	const [shelfPersist, setShelfPersist] = useState(
		() => localStorage.getItem("helium-shelf-persist") === "true"
	);
	const [settingsVisualizerEnabled, setSettingsVisualizerEnabled] = useState(
		() => localStorage.getItem("helium-visualizer-enabled") !== "false"
	);
	const [settingsAlbumArtEnabled, setSettingsAlbumArtEnabled] = useState(
		() => localStorage.getItem("helium-media-album-art-enabled") !== "false"
	);
	const [settingsAmbienceEnabled, setSettingsAmbienceEnabled] = useState(
		() => localStorage.getItem("helium-media-ambience-enabled") !== "false"
	);
	const [settingsCompactGlowEnabled, setSettingsCompactGlowEnabled] = useState(
		() => localStorage.getItem("helium-media-compact-glow-enabled") !== "false"
	);
	const [settingsCornersEnabled, setSettingsCornersEnabled] = useState(
		() => localStorage.getItem("helium-corners-enabled") === "true"
	);
	// Floating notch: an island detached from the top edge (like the
	// iPhone's Dynamic Island) instead of hanging from it with flares.
	const [notchFloating, setNotchFloating] = useState(
		() => localStorage.getItem("helium-notch-floating") !== "false"
	);
	const [mediaLayout, setMediaLayout] = useState<"classic" | "compact">(
		() => (localStorage.getItem("helium-media-layout") as "classic" | "compact") || "classic"
	);
	const [compactVolumeExpanded, setCompactVolumeExpanded] = useState(false);

	// Weather hook
	const {
		temperature,
		weatherCondition,
		weatherIcon: WeatherIcon,
		cityName,
		tempUnit
	} = useWeather(settingsWeatherEnabled);

	useEffect(() => {
		if (!windowLabel) return;
		let cancelled = false;

		invoke<Record<string, string>>("load_settings")
			.then(async (settings) => {
				if (await reloadIfMirrorWasStale(settings)) return;
		if (settings) settingsStore.hydrate(settings);
				if (cancelled) return;
				const getVal = (key: string, fallback: string | null = null) => {
					const altKey = key.startsWith("bloom-")
						? "helium-" + key.slice("bloom-".length)
						: key.startsWith("helium-")
						? "bloom-" + key.slice("helium-".length)
						: key;
					const val = settings[key] ?? settings[altKey];
					if (val !== undefined && val !== null) return String(val);
					const local = localStorage.getItem(key) ?? localStorage.getItem(altKey);
					if (local !== null) return local;
					return fallback;
				};

				setSettingsWeatherEnabled(getVal("helium-weather-enabled", "true") !== "false");
				setSettingsCalendarEnabled(getVal("helium-calendar-enabled", "true") !== "false");
				setSettingsPrayerEnabled(getVal("helium-prayer-enabled", "true") !== "false");
				setNotificationsEnabled(getVal("helium-notifications-enabled", "true") !== "false");
				setNotificationsSilent(getVal("helium-notifications-silent", "false") === "true");
				setNotificationsNotchEnabled(getVal("helium-notifications-notch-enabled", "true") !== "false");
				setTasksConfig({
					enabled: getVal("helium-tasks-enabled", "true") !== "false",
					defaultTab:
						getVal("helium-tasks-default-tab", "tasks") === "notes"
							? "notes"
							: getVal("helium-tasks-default-tab", "tasks") === "remember"
								? "remember"
								: "tasks",
					lastTab: getVal("helium-tasks-last-tab", "tasks") === "notes" ? "notes" : "tasks",
					showTasksTab: getVal("helium-tasks-show-tasks", "true") !== "false",
					showNotesTab: getVal("helium-tasks-show-notes", "true") !== "false",
					showCompleted: getVal("helium-tasks-show-completed", "true") !== "false",
					showTaskNotes: getVal("helium-tasks-show-task-notes", "true") !== "false",
					showSourceBadge: getVal("helium-tasks-show-source-badge", "true") !== "false",
					showQuickAdd: getVal("helium-tasks-show-quick-add", "true") !== "false",
					density: getVal("helium-tasks-density", "comfortable") === "compact" ? "compact" : "comfortable",
					defaultSource:
						getVal("helium-tasks-default-source") === "local" ||
						getVal("helium-tasks-default-source") === "google" ||
						getVal("helium-tasks-default-source") === "notion"
							? (getVal("helium-tasks-default-source") as "local" | "google" | "notion")
							: "auto",
					autoSync: getVal("helium-tasks-auto-sync", "true") !== "false",
					syncIntervalSec: parseInt(getVal("helium-tasks-sync-interval", "120") || "120", 10) || 120
				});
				setSettingsTimerSoundEnabled(getVal("helium-timer-sound-enabled", "true") !== "false");
				setSettingsTimerAutoDnd(getVal("helium-timer-auto-dnd", "false") === "true");
				setSettingsMusicModeEnabled(getVal("helium-music-mode-enabled", "true") !== "false");
				setRememberPanelEnabled(
					(getVal("helium-notch-remember-panel") ?? getVal("helium-notch-click-to-open", "true")) !== "false"
				);
				setDefaultPanel(asNotchPanel(getVal("helium-notch-default-panel")) ?? "calendar");
				setShelfPersist(getVal("helium-shelf-persist", "false") === "true");
				setSettingsClipboardEnabled(getVal("helium-clipboard-enabled", "true") !== "false");
				setSettingsVortexEnabled(getVal("helium-vortex-enabled", "true") !== "false");
				setSettingsAutomationsEnabled(getVal("helium-automations-enabled", "true") !== "false");
				setSettingsPaletteEnabled(getVal("helium-notch-palette-enabled", "true") !== "false");
				setSettingsMusicCompactNotch(getVal("helium-music-compact-notch", "true") !== "false");
				setLastPanel(asNotchPanel(getVal("helium-notch-last-panel")));
				setAiChatConfig({
					enabled: getVal("helium-ai-chat-enabled", "true") !== "false",
					defaultProvider: (() => {
						const p = getVal("helium-ai-chat-provider", "inherit");
						return p === "gemini" ||
							p === "groq" ||
							p === "openai" ||
							p === "custom" ||
							p === "local"
							? p
							: "inherit";
					})(),
					sharedEngine:
						getVal("helium-translator-engine", "cloud") === "local" ? "local" : "cloud",
					sharedProvider: (() => {
						const p = getVal("helium-translator-provider", "gemini");
						return p === "groq" || p === "openai" || p === "custom" ? p : "gemini";
					})()
				});
				const viz =
					getVal("helium-media-visualizer-enabled") ?? getVal("helium-visualizer-enabled", "true");
				setSettingsVisualizerEnabled(viz !== "false");
				setSettingsAlbumArtEnabled(getVal("helium-media-album-art-enabled", "true") !== "false");
				setSettingsAmbienceEnabled(getVal("helium-media-ambience-enabled", "true") !== "false");
				setSettingsCompactGlowEnabled(
					getVal("helium-media-compact-glow-enabled", "true") !== "false"
				);
				setSettingsCornersEnabled(getVal("helium-corners-enabled", "false") === "true");
				setNotchFloating(getVal("helium-notch-floating", "true") !== "false");
				setMediaLayout(getVal("helium-media-layout", "classic") === "compact" ? "compact" : "classic");
				setTimeFormat24h(getVal("helium-time-format-24h") === "true");

				const thresholdStr = getVal("helium-low-battery-threshold", "20");
				if (thresholdStr) setLowBatteryThreshold(parseInt(thresholdStr as string));

				const nMode = getVal("helium-notch-mode", "fixed");
				if (nMode) {
					const mapped = nMode === "auto-hide" ? "smart" : nMode;
					setNotchMode(mapped);
				}

				const nWorkDelay = getVal("helium-notch-work-delay", "0");
				if (nWorkDelay) {
					if (nWorkDelay.trim().toLowerCase() === "never") {
						setNotchWorkDelay("never");
					} else {
						const parsed = parseInt(nWorkDelay, 10);
						setNotchWorkDelay(
							Number.isFinite(parsed) ? String(Math.min(10000, Math.max(0, parsed))) : "0"
						);
					}
				}

				const nPos = getVal("helium-notch-position", "center");
				setNotchPosition(nPos === "left" || nPos === "right" ? nPos : "center");

				if (windowLabel === "main") {
					const firstRun = localStorage.getItem("helium-first-run") === null;
					if (firstRun) {
						if (!import.meta.env.DEV) {
							invoke<boolean>("get_autostart_enabled")
								.then((enabled) => {
									if (!enabled) {
										return invoke("set_autostart_enabled", { enabled: true });
									}
								})
								.catch(() => {});
						}
						localStorage.setItem("helium-first-run", "done");
					}
					const rawDockMode = getVal("helium-dock-mode", "smart") as string;
					const dockMode = rawDockMode === "auto-hide" ? "smart" : rawDockMode;
					setDockMode(dockMode);
					setDockEnabled(getVal("helium-dock-enabled", "false") === "true");
					const storedVersion = localStorage.getItem("helium-app-version");
					let waitForSplash = firstRun || storedVersion === null;
					if (!waitForSplash) {
						try {
							waitForSplash = storedVersion !== (await getVersion());
						} catch {
							// Version lookup is optional; continue startup without a splash.
						}
					}
					if (cancelled) return;
					setWaitForStartupSplash(waitForSplash);
					setSystemSettingsReady(true);
				}

				const scaleVal = getVal("helium-scale");
				if (scaleVal !== null) setScale(parseFloat(scaleVal));

				const widgetsVal = getVal("helium-status-widgets");
				if (widgetsVal) {
					try {
						const parsed = JSON.parse(widgetsVal);
						if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
							setStatusWidgets(parsed);
						}
					} catch {}
				}
			})
			.catch((error) => {
				console.error(error);
				if (!cancelled && windowLabel === "main") setSystemSettingsReady(true);
			});
		return () => {
			cancelled = true;
		};
	}, [windowLabel]); // eslint-disable-line react-hooks/exhaustive-deps

	useEffect(() => {
		// Disable context menu globally
		const preventContext = (e: MouseEvent) => e.preventDefault();
		document.addEventListener("contextmenu", preventContext);

		const unlistenNotchVisibility = listen<boolean>("notch-visibility-change", (event) => {
			setIsVisible(event.payload);
			if (!event.payload) setIsEdgeHovered(false);
		});

		const unlistenNotchOverlap = listen<boolean | { target?: string; overlapped: boolean }>(
			"notch-overlap",
			(event) => {
				const payload = event.payload;
				if (typeof payload === "object" && payload !== null) {
					if (payload.target && payload.target !== windowLabel) return;
					setIsOverlapped(Boolean(payload.overlapped));
				} else {
					setIsOverlapped(Boolean(payload));
				}
			}
		);

		const unlistenNotchEdgeHover = listen<boolean | { target?: string; hovered: boolean; in_top_span?: boolean }>("notch-edge-hover", (event) => {
			const payload = event.payload;
			if (typeof payload === "object" && payload !== null) {
				if (payload.target && payload.target !== windowLabel) {
					return;
				}
				if (payload.hovered && isWorkNeverOverlappedRef.current) {
					setIsEdgeHovered(false);
					return;
				}
				setIsEdgeHovered(payload.hovered);
				if (payload.hovered) {
					releaseDeferredRef.current = false;
				}
			} else {
				if (payload && isWorkNeverOverlappedRef.current) {
					setIsEdgeHovered(false);
					return;
				}
				setIsEdgeHovered(payload);
				if (payload) {
					releaseDeferredRef.current = false;
				}
			}
		});

		// The backend emits this when the window flips to click-through while
		// the webview still thinks the pointer is inside the notch (it cannot
		// receive the mouseleave once the window is click-through).
		const unlistenNotchPointerLeft = listen<{ target?: string } | null>("notch-pointer-left", (event) => {
			if (event?.payload && typeof event.payload === "object" && event.payload.target) {
				if (event.payload.target !== windowLabel) return;
			}
			releaseNotchHover();
		});

		return () => {
			unlistenNotchVisibility.then((f) => f());
			unlistenNotchOverlap.then((f) => f());
			unlistenNotchEdgeHover.then((f) => f());
			unlistenNotchPointerLeft.then((f) => f());
			document.removeEventListener("contextmenu", preventContext);
		};
	}, [windowLabel]);

	// Settings sync — consolidated dispatch for all settings events
	useSettingsSync(
		{
			"helium-weather-enabled": setSettingsWeatherEnabled,
			"helium-calendar-enabled": setSettingsCalendarEnabled,
			"helium-prayer-enabled": setSettingsPrayerEnabled,
			"helium-notifications-enabled": (v: unknown) => setNotificationsEnabled(v !== false && v !== "false"),
			"helium-notifications-silent": (v: unknown) => setNotificationsSilent(v === true || v === "true"),
			"helium-notifications-notch-enabled": (v: unknown) => setNotificationsNotchEnabled(v !== false && v !== "false"),
			"helium-timer-sound-enabled": setSettingsTimerSoundEnabled,
			"helium-timer-auto-dnd": (v: unknown) => setSettingsTimerAutoDnd(v === true || v === "true"),
			"helium-music-mode-enabled": setSettingsMusicModeEnabled,
			"helium-notch-remember-panel": setRememberPanelEnabled,
			"helium-notch-default-panel": (v: unknown) =>
				setDefaultPanel(asNotchPanel(v) ?? "calendar"),
			"helium-shelf-persist": setShelfPersist,
			"helium-music-compact-notch": setSettingsMusicCompactNotch,
			"helium-notch-last-panel": (v: unknown) => setLastPanel(asNotchPanel(v)),
			"helium-media-visualizer-enabled": setSettingsVisualizerEnabled,
			"helium-visualizer-enabled": setSettingsVisualizerEnabled,
			"helium-media-album-art-enabled": setSettingsAlbumArtEnabled,
			"helium-media-ambience-enabled": setSettingsAmbienceEnabled,
			"helium-media-compact-glow-enabled": setSettingsCompactGlowEnabled,
			"helium-media-layout": setMediaLayout,
			"helium-corners-enabled": setSettingsCornersEnabled,
			"helium-notch-floating": setNotchFloating,
			"helium-scale": setScale,
			"helium-low-battery-threshold": setLowBatteryThreshold,
			"helium-dock-enabled": setDockEnabled,
			"helium-dock-mode": setDockMode,
			"helium-notch-mode": setNotchMode,
			"helium-notch-work-delay": (v: unknown) => {
				if (typeof v === "string" && v.trim().toLowerCase() === "never") {
					setNotchWorkDelay("never");
					return;
				}
				const parsed = typeof v === "number" ? v : parseInt(String(v), 10);
				setNotchWorkDelay(
					Number.isFinite(parsed) ? String(Math.min(10000, Math.max(0, Math.round(parsed)))) : "0"
				);
			},
			"helium-notch-position": (v: unknown) =>
				setNotchPosition(v === "left" || v === "right" ? v : "center"),
			"helium-status-widgets": (value) => {
				try {
					const parsed = JSON.parse(value);
					if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
						setStatusWidgets(parsed);
					}
				} catch {}
			},
			"helium-show-update-indicator": (value) => setShowUpdateIndicator(String(value) === "true"),
			"helium-time-format-24h": setTimeFormat24h,
			"helium-tasks-enabled": (v) => setTasksConfig((prev) => ({ ...prev, enabled: v !== false && v !== "false" })),
			"helium-tasks-default-tab": (v) =>
				setTasksConfig((prev) => ({
					...prev,
					defaultTab: v === "notes" || v === "remember" ? v : "tasks"
				})),
			"helium-tasks-last-tab": (v) =>
				setTasksConfig((prev) => ({
					...prev,
					lastTab: v === "notes" ? "notes" : "tasks"
				})),
			"helium-tasks-show-tasks": (v) => setTasksConfig((prev) => ({ ...prev, showTasksTab: v !== false && v !== "false" })),
			"helium-tasks-show-notes": (v) => setTasksConfig((prev) => ({ ...prev, showNotesTab: v !== false && v !== "false" })),
			"helium-tasks-show-completed": (v) => setTasksConfig((prev) => ({ ...prev, showCompleted: v !== false && v !== "false" })),
			"helium-tasks-show-task-notes": (v) => setTasksConfig((prev) => ({ ...prev, showTaskNotes: v !== false && v !== "false" })),
			"helium-tasks-show-source-badge": (v) => setTasksConfig((prev) => ({ ...prev, showSourceBadge: v !== false && v !== "false" })),
			"helium-tasks-show-quick-add": (v) => setTasksConfig((prev) => ({ ...prev, showQuickAdd: v !== false && v !== "false" })),
			"helium-tasks-density": (v) =>
				setTasksConfig((prev) => ({
					...prev,
					density: v === "compact" ? "compact" : "comfortable"
				})),
			"helium-tasks-default-source": (v) =>
				setTasksConfig((prev) => ({
					...prev,
					defaultSource: v === "local" || v === "google" || v === "notion" ? v : "auto"
				})),
			"helium-tasks-auto-sync": (v) => setTasksConfig((prev) => ({ ...prev, autoSync: v !== false && v !== "false" })),
			"helium-tasks-sync-interval": (v) =>
				setTasksConfig((prev) => ({ ...prev, syncIntervalSec: Number(v) || 120 })),
			"helium-ai-chat-enabled": (v) =>
				setAiChatConfig((prev) => ({ ...prev, enabled: v !== false && v !== "false" })),
			"helium-clipboard-enabled": (v) =>
				setSettingsClipboardEnabled(v !== false && v !== "false"),
			"helium-vortex-enabled": (v) =>
				setSettingsVortexEnabled(v !== false && v !== "false"),
			"helium-automations-enabled": (v) =>
				setSettingsAutomationsEnabled(v !== false && v !== "false"),
			"helium-notch-palette-enabled": (v) =>
				setSettingsPaletteEnabled(v !== false && v !== "false"),
			"helium-ai-chat-provider": (v) =>
				setAiChatConfig((prev) => ({
					...prev,
					defaultProvider:
						v === "gemini" || v === "groq" || v === "openai" || v === "custom" || v === "local"
							? v
							: "inherit"
				})),
			"helium-translator-engine": (v) =>
				setAiChatConfig((prev) => ({
					...prev,
					sharedEngine: v === "local" ? "local" : "cloud"
				})),
			"helium-translator-provider": (v) =>
				setAiChatConfig((prev) => ({
					...prev,
					sharedProvider:
						v === "groq" || v === "openai" || v === "custom" ? v : "gemini"
				}))
		},
		[windowLabel]
	);

	// One owner applies the latest window settings. Superseded splash timers and
	// retries are cancelled; an in-flight command finishes before the new state
	// is applied, so an old startup retry cannot overwrite a user change.
	useEffect(() => {
		if (windowLabel !== "main" || !systemSettingsReady) return;

		let cancelled = false;
		let started = false;
		let attempts = 0;
		let startTimer: number | undefined;
		let splashTimer: number | undefined;
		let retryTimer: number | undefined;
		let settleTimer: number | undefined;
		let unlistenSplash: (() => void) | undefined;

		const reconcile = () => {
			systemSyncQueue.current = systemSyncQueue.current
				.catch(() => {})
				.then(async () => {
					if (cancelled) return;
					try {
						if (dockEnabled) {
							if (!appliedDock.current?.enabled) {
								await invoke("init_dock", { mode: dockMode });
								appliedDock.current = { enabled: true, mode: dockMode };
							} else if (appliedDock.current.mode !== dockMode) {
								await invoke("change_dock_mode", { mode: dockMode });
								appliedDock.current = { enabled: true, mode: dockMode };
							}
						} else if (appliedDock.current?.enabled !== false) {
							await invoke("toggle_dock", { enable: false });
							appliedDock.current = { enabled: false, mode: dockMode };
						}
						if (cancelled) return;
						const effectiveNotchMode = notchEnabled ? notchMode : "peek";
						if (appliedNotchMode.current !== effectiveNotchMode) {
							await invoke("change_notch_mode", { mode: effectiveNotchMode });
							appliedNotchMode.current = effectiveNotchMode;
						}
						if (cancelled) return;
						await invoke("sync_appbar");
						if (cancelled) return;
						const wasInitialSync = !initialSystemSyncDone.current;
						initialSystemSyncDone.current = true;
						if (wasInitialSync) {
							if (
								notchEnabled &&
								(notchMode === "peek" ||
									notchMode === "smart" ||
									(notchMode === "work" &&
										!(notchWorkDelayRef.current === "never" && isOverlappedRef.current)))
							) {
								triggerEventPeek(4000);
							}
							settleTimer = window.setTimeout(() => {
								if (!cancelled) {
									systemSyncQueue.current = systemSyncQueue.current
										.catch(() => {})
										.then(() => invoke<void>("sync_appbar"))
										.catch((error) => console.error("AppBar settle failed", error));
								}
							}, 1000);
						}
					} catch (error) {
						console.error("Window reconciliation failed", error);
						if (!cancelled && attempts++ < 1) {
							retryTimer = window.setTimeout(reconcile, 1000);
						}
					}
				});
		};

		const start = () => {
			if (cancelled || started) return;
			started = true;
			splashDone.current = true;
			if (splashTimer !== undefined) window.clearTimeout(splashTimer);
			unlistenSplash?.();
			startTimer = window.setTimeout(reconcile, initialSystemSyncDone.current ? 0 : 400);
		};

		if (waitForStartupSplash && !splashDone.current && !initialSystemSyncDone.current) {
			void listen("splash-done", start)
				.then((unlisten) => {
					if (cancelled || started) unlisten();
					else unlistenSplash = unlisten;
				})
				.catch(() => start());
			splashTimer = window.setTimeout(start, 6000);
		} else {
			start();
		}

		return () => {
			cancelled = true;
			for (const timer of [startTimer, splashTimer, retryTimer, settleTimer]) {
				if (timer !== undefined) window.clearTimeout(timer);
			}
			unlistenSplash?.();
		};
	}, [windowLabel, systemSettingsReady, waitForStartupSplash, dockEnabled, dockMode, notchMode, notchEnabled]);

	// Notch panel mode state: 'music', 'calendar', 'command-center', 'shelf', or 'status'
	const canShowNotificationBanner =
		!showAthanBanner && !isOpen && (notchPanelMode === "status" || notchPanelMode === "music");
	const winNotifications = useWindowsNotifications({
		windowLabel,
		notificationsEnabled,
		notificationsNotchEnabled,
		notificationsSilent,
		isHovered,
		isNotchHovered,
		isVisible,
		canShowBanner: canShowNotificationBanner,
		notchMode,
		triggerEventPeek
	});
	const showNotificationBanner = Boolean(winNotifications.activeBanner) && canShowNotificationBanner;

	useEffect(() => {
		setNotificationBannerOpen(showNotificationBanner);
	}, [showNotificationBanner]);

	// Shelf: files and selected text stashed in the notch via drag-and-drop.
	// Files are stored as plain paths (references, never copies). Session-scoped
	// by default; the helium-shelf-persist setting keeps items across restarts.
	const [shelfItems, setShelfItems] = useState<ShelfItem[]>(() => {
		if (localStorage.getItem("helium-shelf-persist") !== "true") return [];
		try {
			const saved = localStorage.getItem("helium-shelf-items");
			const parsed = saved ? JSON.parse(saved) : [];
			if (!Array.isArray(parsed)) return [];
			return parsed
				.filter((i): i is ShelfItem => {
					if (typeof i?.id !== "string" || typeof i?.name !== "string") return false;
					// Items stored before text support have no `type`; treat as files.
					if (i.type === "text") return typeof i.text === "string";
					return typeof i.path === "string";
				})
				.map((i) => ({ ...i, type: i.type === "text" ? "text" : "file" }));
		} catch {
			return [];
		}
	});
	useEffect(() => {
		try {
			if (shelfPersist) {
				localStorage.setItem("helium-shelf-items", JSON.stringify(shelfItems));
			} else {
				localStorage.removeItem("helium-shelf-items");
			}
		} catch {
			/* storage full or unavailable — shelf just won't persist */
		}
	}, [shelfItems, shelfPersist]);

	// Drop file references whose files are gone (moved/deleted/drive unplugged)
	// once at startup, so a persisted shelf does not accumulate dead entries.
	// Text items are always kept.
	const shelfPrunedRef = useRef(false);
	useEffect(() => {
		if (shelfPrunedRef.current) return;
		shelfPrunedRef.current = true;
		const filePaths = shelfItems
			.filter((i) => i.type === "file" && i.path)
			.map((i) => i.path as string);
		if (filePaths.length === 0) return;
		invoke<string[]>("shelf_prune", { paths: filePaths })
			.then((existing) => {
				const alive = new Set(existing);
				setShelfItems((prev) => {
					const kept = prev.filter(
						(i) => i.type !== "file" || (i.path !== undefined && alive.has(i.path))
					);
					return kept.length === prev.length ? prev : kept;
				});
			})
			.catch(() => {});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Previews are generated lazily per path and cached. Images, PDFs, Office
	// files with a saved thumbnail, and anything Windows can thumbnail (videos,
	// folders...) show a picture; documents and text files show their opening
	// text; the rest fall back to an icon for their type. Text items render
	// their content.
	const [shelfThumbs, setShelfThumbs] = useState<Record<string, ShelfPreview>>({});
	const shelfThumbPending = useRef<Set<string>>(new Set());
	useEffect(() => {
		for (const item of shelfItems) {
			if (item.type !== "file" || !item.path) continue;
			const path = item.path;
			if (shelfThumbs[path] !== undefined || shelfThumbPending.current.has(path)) continue;
			shelfThumbPending.current.add(path);
			// The item may be removed while this is in flight; don't resurrect
			// a stale cache entry.
			const storeThumb = (preview: ShelfPreview) =>
				setShelfThumbs((prev) => {
					if (!shelfItemsRef.current.some((i) => i.path === path)) return prev;
					return { ...prev, [path]: preview };
				});
			invoke<ShelfPreview>("shelf_thumbnail", { path })
				.then(storeThumb)
				.catch(() => storeThumb({ thumb: null, text: null, folder: false }))
				.finally(() => shelfThumbPending.current.delete(path));
		}
	}, [shelfItems, shelfThumbs]);

	// Drop cached thumbnails for items that left the shelf so the cache cannot
	// grow without bound over a long session (each entry is a data URI).
	useEffect(() => {
		const current = new Set(shelfItems.filter((i) => i.path).map((i) => i.path as string));
		setShelfThumbs((prev) => {
			const keys = Object.keys(prev);
			if (keys.every((k) => current.has(k))) return prev;
			const next: Record<string, ShelfPreview> = {};
			for (const k of keys) {
				if (current.has(k)) next[k] = prev[k];
			}
			return next;
		});
	}, [shelfItems]);

	// Native drag preview for items without a thumbnail.
	const [shelfDragIcon, setShelfDragIcon] = useState<string | null>(null);
	useEffect(() => {
		invoke<string | null>("shelf_drag_icon")
			.then(setShelfDragIcon)
			.catch(() => {});
	}, []);

	// LAN Drop & Online Share state (managed by useNotchShare)
	const shelfItemsRef = useRef<ShelfItem[]>(shelfItems);
	shelfItemsRef.current = shelfItems;
	const addShelfItemsRef = useRef<(paths: string[], source?: "local" | "lan-drop") => void>(() => {});
	const showShelfNoticeRef = useRef<(message: string) => void>(() => {});
	const {
		lanDropSession,
		lanDropRemaining,
		lanDropConnected,
		lanDropError,
		lanDropCopied,
		setLanDropCopied,
		lanDropLoading,
		lanDropSvg,
		lanDropFirewallStatus,
		lanDropFirewallFixing,
		fixLanDropFirewall,
		startLanDrop,
		stopLanDrop,
		onlineShareResult,
		onlineShareLoading,
		onlineShareStatus,
		onlineShareError,
		onlineShareCopied,
		setOnlineShareCopied,
		onlineShareSvg,
		startOnlineShare,
		pickAndStartOnlineShare,
		stopOnlineShare
	} = useNotchShare({
		windowLabel,
		shelfItems,
		shelfItemsRef,
		addShelfItemsRef,
		showShelfNoticeRef
	});

	const vortex = useVortexDownloader({
		windowLabel,
		onAutoAddToShelf: (filepath) => addShelfItemsRef.current([filepath], "local")
	});

	const [shelfShareView, setShelfShareView] = useState<"qr" | "files">("qr");
	useEffect(() => {
		setShelfShareView("qr");
	}, [lanDropSession?.url, onlineShareResult?.url]);
	const showShelfQr = Boolean(onlineShareResult || lanDropSession) && shelfShareView === "qr";
	const hasLiveShareRef = useRef(false);
	hasLiveShareRef.current = Boolean(lanDropSession || onlineShareResult);
	const shelfShareViewRef = useRef<"qr" | "files">(shelfShareView);
	shelfShareViewRef.current = shelfShareView;
	const shelfDragPrevShareViewRef = useRef<"qr" | "files">("qr");

	// Picking a tile up supports clean horizontal reordering inside the shelf
	// and dragging a file tile outside the notch to copy it onto the desktop/apps.
	const [shelfDraggingId, setShelfDraggingId] = useState<string | null>(null);
	const [shelfCopiedOutId, setShelfCopiedOutId] = useState<string | null>(null);
	const shelfCopyFadeTimerRef = useRef<number | null>(null);
	useEffect(() => {
		return () => {
			if (shelfCopyFadeTimerRef.current !== null) {
				window.clearTimeout(shelfCopyFadeTimerRef.current);
			}
		};
	}, []);
	const shelfPointerRef = useRef<{
		id: string;
		startX: number;
		startY: number;
		notchRect: DOMRect | null;
		slots: Array<{ left: number; right: number }>;
		currentIndex: number;
		mode: "pending" | "reorder" | "native";
		moved: boolean;
	} | null>(null);
	// Timestamp of the last drop onto the notch. A drop recorded during our
	// own drag-out means the item came back to the notch (pointer still over
	// it), which decides whether the drag cleanup clears the hover flags.
	const shelfSelfDropAtRef = useRef(0);
	// True while our own drag-out is running, so the drag-enter we receive when
	// it starts over the notch does not flash the hover outline or re-open it.
	const shelfSelfDragRef = useRef(false);
	const handleShelfPointerDown = (e: React.PointerEvent<HTMLDivElement>, item: ShelfItem) => {
		if (e.button !== 0) return;
		if ((e.target as HTMLElement).closest(".shelf-tile-remove, .shelf-tile-reveal")) return;
		e.stopPropagation();
		const notchRect = notchRef.current?.getBoundingClientRect() ?? null;
		const slots: Array<{ left: number; right: number }> = [];
		const grid = shelfGridRef.current;
		if (grid) {
			const itemsNow = shelfItemsRef.current;
			for (let i = 0; i < itemsNow.length; i++) {
				const tileEl = grid.querySelector<HTMLElement>(`[data-shelf-id="${itemsNow[i].id}"]`);
				if (tileEl) {
					const r = tileEl.getBoundingClientRect();
					slots.push({ left: r.left, right: r.right });
				}
			}
		}
		const currentIndex = Math.max(0, shelfItemsRef.current.findIndex((i) => i.id === item.id));
		e.currentTarget.setPointerCapture(e.pointerId);
		shelfPointerRef.current = {
			id: item.id,
			startX: e.clientX,
			startY: e.clientY,
			notchRect,
			slots,
			currentIndex,
			mode: "pending",
			moved: false
		};
	};
	const handleShelfPointerMove = (e: React.PointerEvent<HTMLDivElement>, item: ShelfItem) => {
		const st = shelfPointerRef.current;
		if (!st || st.id !== item.id || st.mode === "native") return;

		if (st.mode === "pending") {
			if (Math.hypot(e.clientX - st.startX, e.clientY - st.startY) < 6) return;
			st.mode = "reorder";
			st.moved = true;
			clearShelfCollapse();
			setShelfDraggingId(item.id);
		}

		// Dragging a file tile outside the notch bounds hands off immediately to OS copy-drag.
		if (item.type === "file" && item.path) {
			const nr = st.notchRect;
			if (
				nr &&
				(e.clientY > nr.bottom + 16 ||
					e.clientY < nr.top - 16 ||
					e.clientX < nr.left - 16 ||
					e.clientX > nr.right + 16)
			) {
				const path = item.path;
				st.mode = "native";
				setShelfDraggingId(null);
				try {
					e.currentTarget.releasePointerCapture(e.pointerId);
				} catch {}
				shelfSelfDragRef.current = true;
				const dragStartedAt = Date.now();
				const isDark =
					!document.documentElement.classList.contains("light-mode") &&
					!document.body.classList.contains("light-mode");
				void buildShelfDragCardPng({
					name: item.name,
					thumb: shelfThumbs[path]?.thumb ?? null,
					isDark
				})
					.then((cardPng) => cardPng ?? shelfThumbs[path]?.thumb ?? shelfDragIcon)
					.then((icon) => {
						if (!icon) return;
						return startDrag({ item: [path], icon, mode: "copy" });
					})
					.catch((err) => console.error("[shelf] drag out failed:", path, err))
					.finally(() => {
						shelfSelfDragRef.current = false;
						const droppedOnSelf = shelfSelfDropAtRef.current >= dragStartedAt;
						if (!droppedOnSelf) {
							setShelfCopiedOutId(item.id);
							if (shelfCopyFadeTimerRef.current !== null) {
								window.clearTimeout(shelfCopyFadeTimerRef.current);
							}
							shelfCopyFadeTimerRef.current = window.setTimeout(() => {
								setShelfCopiedOutId((prev) => (prev === item.id ? null : prev));
								shelfCopyFadeTimerRef.current = null;
							}, 650);
							releaseNotchHover();
							invoke("set_notch_hovered", { hovered: false }).catch(() => {});
						}
					});
				return;
			}
		}

		// Lightweight oscillation-free horizontal reorder using static slot rects.
		if (st.slots.length > 1) {
			let targetIndex = st.currentIndex;
			for (let i = 0; i < st.slots.length; i++) {
				const slot = st.slots[i];
				if (e.clientX >= slot.left && e.clientX <= slot.right) {
					targetIndex = i;
					break;
				}
			}
			if (targetIndex !== st.currentIndex && targetIndex >= 0 && targetIndex < st.slots.length) {
				const fromIdx = st.currentIndex;
				const toIdx = targetIndex;
				st.currentIndex = toIdx;
				setShelfItems((prev) => {
					if (fromIdx < 0 || fromIdx >= prev.length || toIdx < 0 || toIdx >= prev.length) {
						return prev;
					}
					const next = [...prev];
					const [movedItem] = next.splice(fromIdx, 1);
					next.splice(toIdx, 0, movedItem);
					return next;
				});
			}
		}
	};
	const handleShelfPointerUp = (e: React.PointerEvent<HTMLDivElement>, item: ShelfItem) => {
		const st = shelfPointerRef.current;
		if (!st || st.id !== item.id) return;
		try {
			e.currentTarget.releasePointerCapture(e.pointerId);
		} catch {}
		if (st.mode === "reorder") {
			st.mode = "pending";
			setShelfDraggingId(null);
		}
	};
	const handleShelfTileClick = (e: React.MouseEvent<HTMLDivElement>, item: ShelfItem) => {
		e.stopPropagation();
		const st = shelfPointerRef.current;
		shelfPointerRef.current = null;
		// Only this tile's own drag suppresses the click; a stale flag from a
		// previous tile's drag-out must not swallow it.
		if (st && st.id === item.id && st.moved) return;
		openShelfItem(item);
	};

	// Wheel scrolling for the shelf strip: ease towards a target instead of
	// jumping, so wheel and trackpad input both feel fluid.
	const shelfScrollTargetRef = useRef<number | null>(null);
	const shelfGridRef = useRef<HTMLDivElement>(null);
	// Whether the shelf row overflows, so it gets room for its scrollbar.
	const [shelfOverflowing, setShelfOverflowing] = useState(false);
	// Measured against the open shelf's width (380px minus its 14px side
	// padding) rather than the live one, which is still growing while the
	// notch animates open. A removed tile stays in the row until its exit
	// animation ends, so the row is measured again then.
	const measureShelfOverflow = useCallback(() => {
		const el = shelfGridRef.current;
		setShelfOverflowing(!!el && el.scrollWidth > 380 - 28 + 1);
	}, []);
	useLayoutEffect(measureShelfOverflow, [shelfItems, notchPanelMode, measureShelfOverflow]);
	const shelfScrollRafRef = useRef<number | null>(null);
	// The wheel scrolls the row from anywhere over the shelf view, not just
	// over the tiles. Mice that report lines instead of pixels are scaled up.
	const handleShelfWheel = (e: React.WheelEvent<HTMLDivElement>) => {
		const el = shelfGridRef.current;
		if (!el) return;
		const max = el.scrollWidth - el.clientWidth;
		if (max <= 0) return;
		const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? el.clientWidth : 1;
		const base = shelfScrollTargetRef.current ?? el.scrollLeft;
		shelfScrollTargetRef.current = Math.max(0, Math.min(max, base + (e.deltaY + e.deltaX) * unit));
		if (shelfScrollRafRef.current !== null) return;
		const step = () => {
			const target = shelfScrollTargetRef.current;
			if (target === null) {
				shelfScrollRafRef.current = null;
				return;
			}
			const diff = target - el.scrollLeft;
			if (Math.abs(diff) < 0.5) {
				el.scrollLeft = target;
				shelfScrollTargetRef.current = null;
				shelfScrollRafRef.current = null;
				return;
			}
			const before = el.scrollLeft;
			el.scrollLeft += diff * 0.22;
			// At fractional display scales a small step can round back to the
			// same position; finish the move instead of stalling short of it.
			if (el.scrollLeft === before) {
				el.scrollLeft = target;
				shelfScrollTargetRef.current = null;
				shelfScrollRafRef.current = null;
				return;
			}
			shelfScrollRafRef.current = requestAnimationFrame(step);
		};
		shelfScrollRafRef.current = requestAnimationFrame(step);
	};

	// The shelf closes itself shortly after a drop so the notch does not stay
	// expanded. Hovering it cancels the timer; leaving collapses it.
	const shelfCollapseTimer = useRef<number | null>(null);
	// What the collapsed notch shows (see collapsedMode). Refs let the drop
	// listener and the backend pointer-left event, both mounted once, act on
	// the current state.
	const restingModeRef = useRef<NotchPanelMode>("status");
	const notchPanelModeRef = useRef<NotchPanelMode>("status");
	const rememberPanelRef = useRef<(panel: NotchPanel) => void>(() => {});
	const notchPinnedRef = useRef(false);
	const releaseDeferredRef = useRef(false);
	const clockHoverTimerRef = useRef<number | null>(null);
	const cancelClockHover = useCallback(() => {
		if (clockHoverTimerRef.current !== null) {
			window.clearTimeout(clockHoverTimerRef.current);
			clockHoverTimerRef.current = null;
		}
	}, []);
	useEffect(() => cancelClockHover, [cancelClockHover]);

	// Shared hover-release, called on DOM hover end and when the backend
	// reports the pointer left the (now click-through) notch window. Closes an
	// open notch, remembering its panel, and returns to the resting mode.
	const releaseNotchHover = () => {
		cancelClockHover();
		// A view being typed into (a Wi-Fi password) keeps the notch open; the
		// release happens once it lets go, if the pointer is still away.
		if (notchPinnedRef.current) {
			releaseDeferredRef.current = true;
			return;
		}
		setIsHovered(false);
		setIsNotchHovered(false);
		if (isOpenRef.current) {
			const panel = asNotchPanel(notchPanelModeRef.current);
			if (panel && rememberPanelEnabledRef.current) rememberPanelRef.current(panel);
			if (
				showFixedWingsRef.current &&
				(notchPanelModeRef.current === "command-center" ||
					notchPanelModeRef.current === "wifi" ||
					notchPanelModeRef.current === "bluetooth" ||
					notchPanelModeRef.current === "notifications")
			) {
				startRightCcClose();
			}
			setIsOpen(false);
		}
		if (showAthanBanner) {
			return;
		}
		if (notchPanelModeRef.current === "translator" && notchTranslationOpenRef.current) {
			return;
		}
		if (notchPanelModeRef.current === "converter" && notchConverterOpenRef.current) {
			return;
		}
		if (notchPanelModeRef.current === "voice" && voiceOpenRef.current) {
			return;
		}
		if (notificationBannerOpenRef.current) {
			return;
		}
		setNotchPanelMode((prev) =>
			prev === "music" ||
			prev === "command-center" ||
			prev === "calendar" ||
			prev === "prayer" ||
			prev === "tasks" ||
			prev === "ai-chat" ||
			prev === "automations" ||
			prev === "clipboard" ||
			prev === "status" ||
			prev === "shelf" ||
			prev === "wifi" ||
			prev === "bluetooth"
				? restingModeRef.current
				: prev
		);
	};

	const clearShelfCollapse = () => {
		if (shelfCollapseTimer.current !== null) {
			window.clearTimeout(shelfCollapseTimer.current);
			shelfCollapseTimer.current = null;
		}
	};

	const collapseShelfSoon = (delay = 1800) => {
		clearShelfCollapse();
		shelfCollapseTimer.current = window.setTimeout(() => {
			shelfCollapseTimer.current = null;
			if (notchPanelModeRef.current !== "shelf") return;
			setIsOpen(false);
			setNotchPanelMode(restingModeRef.current);
		}, delay);
	};

	const removeShelfItem = (id: string) => {
		const next = shelfItems.filter((i) => i.id !== id);
		setShelfItems(next);
		if (next.length === 0 && notchPanelMode === "shelf") {
			// Nothing left to show: an open notch moves to the remembered panel,
			// a closed one to its resting mode, instead of an empty shelf.
			clearShelfCollapse();
			setNotchPanelMode(isOpen ? openingPanel() : restingModeRef.current);
		}
	};

	// Tiles that were just added get an entrance animation; ones restored when
	// the panel reopens do not (the panel itself already fades in).
	const shelfNewIdsRef = useRef<Set<string>>(new Set());
	const markShelfNew = (ids: string[]) => {
		for (const id of ids) shelfNewIdsRef.current.add(id);
		window.setTimeout(() => {
			for (const id of ids) shelfNewIdsRef.current.delete(id);
		}, 900);
	};
	const [shelfNotice, setShelfNotice] = useState<string | null>(null);
	const shelfNoticeTimer = useRef<number | null>(null);
	const showShelfNotice = (message: string) => {
		setShelfNotice(message);
		if (shelfNoticeTimer.current !== null) window.clearTimeout(shelfNoticeTimer.current);
		shelfNoticeTimer.current = window.setTimeout(() => {
			shelfNoticeTimer.current = null;
			setShelfNotice(null);
		}, 2600);
	};
	showShelfNoticeRef.current = showShelfNotice;

	const addShelfItems = (paths: string[], source: "local" | "lan-drop" = "local") => {
		if (paths.length === 0) return;
		const prev = shelfItemsRef.current;
		const existing = new Set(prev.filter((i) => i.path).map((i) => i.path));
		const fresh: ShelfItem[] = [];
		for (const p of paths) {
			if (existing.has(p)) continue;
			existing.add(p);
			fresh.push({
				id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
				type: "file",
				name: p.split("\\").pop()?.split("/").pop() || p,
				path: p,
				timestamp: Date.now(),
				source
			});
		}
		if (fresh.length === 0) return;

		const room = Math.max(0, SHELF_MAX_ITEMS - prev.length);
		if (room === 0) {
			showShelfNotice(`Shelf is full (${SHELF_MAX_ITEMS}) — remove an item first`);
			return;
		}
		if (fresh.length > room) {
			showShelfNotice(`Shelf is full — added ${room} of ${fresh.length} items`);
		}
		const added = fresh.slice(0, room);
		markShelfNew(added.map((i) => i.id));
		setShelfItems([...added, ...prev]);
	};
	addShelfItemsRef.current = addShelfItems;

	const addShelfText = (text: string) => {
		const prev = shelfItemsRef.current;
		if (prev.some((i) => i.type === "text" && i.text === text)) return;
		if (prev.length >= SHELF_MAX_ITEMS) {
			showShelfNotice(`Shelf is full (${SHELF_MAX_ITEMS}) — remove an item first`);
			return;
		}
		const item: ShelfItem = {
			id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
			type: "text",
			name: text.trim().replace(/\s+/g, " ").slice(0, 48),
			text,
			timestamp: Date.now()
		};
		markShelfNew([item.id]);
		setShelfItems([item, ...prev]);
	};
	addShelfTextRef.current = addShelfText;

	// Files open in their default app; text items are copied to the clipboard
	// so they can be pasted anywhere. A file that no longer exists is reported
	// and dropped from the shelf.
	const openShelfItem = (item: ShelfItem) => {
		if (item.type === "text") {
			if (!item.text) return;
			writeText(item.text)
				.then(() => showShelfNotice(nu.shelfCopied))
				.catch((e) => console.error("[shelf] copy failed:", e));
			return;
		}
		if (item.path) {
			const path = item.path;
			invoke("shelf_open", { path }).catch(async (e) => {
				console.error("[shelf] open failed:", path, e);
				// Only a confirmed-missing file leaves the shelf; a transient
				// failure (e.g. no association) must not remove it.
				const alive = await invoke<string[]>("shelf_prune", { paths: [path] }).catch(() => null);
				if (alive && alive.length === 0) {
					showShelfNotice(nu.shelfPruned);
					removeShelfItem(item.id);
				} else {
					showShelfNotice(nu.shelfOpenError);
				}
			});
		}
	};

	// Shelf drag-and-drop plumbing. The backend registers its own OLE drop
	// target (src-tauri/src/shelf.rs) because wry's target can go stale when
	// WebView2 recreates its render child; it emits the shelf-drag-* events
	// below. Drag-enter switches to the shelf panel (restoring the previous
	// mode on cancel); drop stashes the real file paths.
	const [isDragHovering, setIsDragHovering] = useState(false);
	const shelfPrevModeRef = useRef<NotchPanelMode>("status");
	const shelfPrevOpenRef = useRef(false);
	const shelfDragActiveRef = useRef(false);
	const aiDragPrevModeRef = useRef<NotchPanelMode>("status");
	const aiDragPrevOpenRef = useRef(false);
	const aiDragActiveRef = useRef(false);
	useEffect(() => {
		let unlisteners: (() => void)[] = [];
		let cancelled = false;

		const shouldRouteDropToAi = () =>
			!hasLiveShareRef.current &&
			aiChatEnabledRef.current &&
			(notchPanelModeRef.current === "ai-chat" ||
				(!isOpenRef.current && lastPanelRef.current === "ai-chat"));

		const enter = (event: { payload: { paths?: string[]; text?: string } }) => {
			// Our own drag-out starts with the cursor over the notch; ignore
			// the enter it causes instead of flashing the hover state.
			if (shelfSelfDragRef.current) return;
			console.info("[shelf] drag-enter:", event.payload.paths ?? event.payload.text);
			setIsDragHovering(true);
			const prev = notchPanelModeRef.current;
			const hasPaths = (event.payload.paths?.length ?? 0) > 0;
			if (hasPaths && shouldRouteDropToAi()) {
				if (!isOpenRef.current || prev !== "ai-chat") {
					aiDragPrevModeRef.current = prev;
					aiDragPrevOpenRef.current = isOpenRef.current;
					aiDragActiveRef.current = true;
					setIsOpen(true);
					setNotchPanelMode("ai-chat");
				}
				return;
			}
			if (prev === "shelf") {
				if (hasLiveShareRef.current && shelfShareViewRef.current !== "files") {
					shelfDragPrevShareViewRef.current = shelfShareViewRef.current;
					shelfDragActiveRef.current = true;
					setShelfShareView("files");
				}
				return;
			}
			shelfPrevModeRef.current = prev;
			shelfPrevOpenRef.current = isOpenRef.current;
			shelfDragPrevShareViewRef.current = shelfShareViewRef.current;
			shelfDragActiveRef.current = true;
			if (hasLiveShareRef.current) setShelfShareView("files");
			setIsOpen(true);
			setNotchPanelMode("shelf");
		};
		const leave = () => {
			setIsDragHovering(false);
			if (aiDragActiveRef.current) {
				aiDragActiveRef.current = false;
				if (notchPanelModeRef.current === "ai-chat") {
					setIsOpen(aiDragPrevOpenRef.current);
					setNotchPanelMode(aiDragPrevModeRef.current);
				}
			}
			if (shelfDragActiveRef.current) {
				shelfDragActiveRef.current = false;
				if (notchPanelModeRef.current === "shelf") {
					if (hasLiveShareRef.current) setShelfShareView(shelfDragPrevShareViewRef.current);
					setIsOpen(shelfPrevOpenRef.current);
					setNotchPanelMode(shelfPrevModeRef.current);
				}
			}
		};
		const drop = (event: { payload: { paths?: string[]; text?: string } }) => {
			setIsDragHovering(false);
			const wasAiDrag = aiDragActiveRef.current;
			aiDragActiveRef.current = false;
			shelfDragActiveRef.current = false;
			shelfSelfDropAtRef.current = Date.now();
			const paths = event.payload.paths ?? [];
			const text = event.payload.text;
			if (
				paths.length > 0 &&
				(wasAiDrag || shouldRouteDropToAi())
			) {
				setIsOpen(true);
				setNotchPanelMode("ai-chat");
				setPendingAiDropPaths(paths);
				return;
			}
			console.info("[shelf] drop:", paths.length > 0 ? paths : text);
			if (paths.length === 0 && !text) return;
			if (paths.length > 0) addShelfItems(paths);
			if (text) addShelfText(text);
			if (hasLiveShareRef.current) setShelfShareView("files");
			setIsOpen(true);
			setNotchPanelMode("shelf");
			collapseShelfSoon();
		};

		Promise.all([
			listen<{ paths?: string[]; text?: string }>("shelf-drag-enter", enter),
			listen("shelf-drag-leave", leave),
			listen<{ paths?: string[]; text?: string }>("shelf-drag-drop", drop)
		])
			.then((fns) => {
				if (cancelled) {
					fns.forEach((fn) => fn());
				} else {
					unlisteners = fns;
				}
			})
			.catch((e) => console.error("[shelf] drag-drop listener failed:", e));

		invoke("setup_shelf_drop").catch((e) => console.error("[shelf] drop target setup failed:", e));

		return () => {
			cancelled = true;
			unlisteners.forEach((fn) => fn());
		};
	}, []);

	const dismissNotchTranslation = useCallback(() => {
		setNotchTranslation(null);
		setNotchTranslationCopied(false);
		setNotchTranslationRemainingPct(100);
		setIsOpen(false);
		setNotchPanelMode(restingModeRef.current);
	}, []);

	// Listen for translator results routed to the notch.
	useEffect(() => {
		if (windowLabel && windowLabel !== "main") return;
		const unlisten = subscribe<{
			status: "idle" | "loading" | "result";
			title?: string;
			text?: string;
			error?: boolean;
			font_size?: number;
			timeout_sec?: number;
		}>("translator-notch-state", (payload) => {
			const p = payload;
			if (!p || p.status === "idle") {
				dismissNotchTranslation();
				return;
			}
			const nextTimeout = Math.max(3, p.timeout_sec ?? 12);
			setNotchTranslation({
				id: Date.now(),
				status: p.status === "loading" ? "loading" : "result",
				title: p.title || "المترجم الفوري",
				text: p.text || "",
				error: Boolean(p.error),
				fontSize: p.font_size ?? 15,
				timeoutSec: nextTimeout
			});
			setNotchTranslationCopied(false);
			setNotchTranslationRemainingPct(100);
			setIsOpen(true);
			setNotchPanelMode("translator");
			if (notchMode === "peek" || notchMode === "smart" || notchMode === "work") {
				triggerEventPeek(p.status === "loading" ? 15000 : nextTimeout * 1000);
			}
		});

		return () => {
			unlisten();
		};
	}, [windowLabel, notchMode, triggerEventPeek, dismissNotchTranslation]);

	// Auto-dismiss notch translation after timeoutSec (paused while hovering the notch).
	useEffect(() => {
		if (!notchTranslation || notchTranslation.status !== "result" || isHovered || isNotchHovered) {
			return;
		}
		const totalMs = Math.max(3, notchTranslation.timeoutSec) * 1000;
		const tickMs = 200;
		let elapsed = ((100 - notchTranslationRemainingPct) / 100) * totalMs;

		const timer = window.setInterval(() => {
			elapsed += tickMs;
			const pct = Math.max(0, 100 - (elapsed / totalMs) * 100);
			setNotchTranslationRemainingPct(pct);
			if (elapsed >= totalMs) {
				window.clearInterval(timer);
				dismissNotchTranslation();
			}
		}, tickMs);

		return () => window.clearInterval(timer);
		// Re-run only when hover toggles or a new result payload arrives.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [notchTranslation?.id, notchTranslation?.status, isHovered, isNotchHovered, dismissNotchTranslation]);

	// Return to the resting view if another panel replaced "translator".
	useEffect(() => {
		if (notchTranslation && notchPanelMode !== "translator") {
			setNotchTranslation(null);
		}
	}, [notchTranslation, notchPanelMode]);

	const dismissNotchConverterToast = useCallback(() => {
		setNotchConverterToast(null);
		setIsOpen(false);
		setNotchPanelMode(restingModeRef.current);
	}, []);

	// Listen for finished file conversions and show a concise Notch toast.
	useEffect(() => {
		if (windowLabel && windowLabel !== "main") return;
		let cancelled = false;
		let unlisten: (() => void) | undefined;

		listen<{
			jobId?: string;
			status?: string;
			targetFormat?: string;
			targetLabel?: string;
			inputs?: string[];
			outputs?: string[];
			error?: string;
		}>("converter-job-finished", (ev) => {
			if (cancelled || !isVisibleRef.current) return;
			const p = ev.payload;
			if (!p || p.status === "cancelled") return;

			const isSuccess = p.status === "completed" || p.status === "done";
			const isFailure = p.status === "failed" || p.status === "error";
			if (!isSuccess && !isFailure) return;

			const jobId = typeof p.jobId === "string" ? p.jobId.trim() : "";
			if (jobId) {
				if (seenConverterJobIdsRef.current.has(jobId)) return;
				seenConverterJobIdsRef.current.add(jobId);
				if (seenConverterJobIdsRef.current.size > 32) {
					const oldest = seenConverterJobIdsRef.current.values().next().value;
					if (oldest !== undefined) seenConverterJobIdsRef.current.delete(oldest);
				}
			}

			const fmt = (p.targetFormat || "").trim();
			const label = (p.targetLabel || "").trim() || (fmt ? fmt.toUpperCase() : "");

			setNotchConverterToast({
				id: Date.now(),
				status: isSuccess ? "completed" : "failed",
				targetFormat: fmt,
				targetLabel: label,
				inputs: Array.isArray(p.inputs) ? p.inputs : [],
				outputs: Array.isArray(p.outputs) ? p.outputs : [],
				error: typeof p.error === "string" && p.error.trim() ? p.error.trim() : undefined
			});
			setIsOpen(true);
			setNotchPanelMode("converter");
			if (notchMode === "peek" || notchMode === "smart") {
				triggerEventPeek(5000);
			}
		})
			.then((fn) => {
				if (cancelled) fn();
				else unlisten = fn;
			})
			.catch(() => {});

		return () => {
			cancelled = true;
			unlisten?.();
		};
	}, [windowLabel, notchMode, triggerEventPeek]);

	// Auto-dismiss converter toast after ~5s (paused while hovering the notch).
	useEffect(() => {
		if (!notchConverterToast || isHovered || isNotchHovered) {
			return;
		}
		const timer = window.setTimeout(() => {
			dismissNotchConverterToast();
		}, 5000);

		return () => window.clearTimeout(timer);
	}, [notchConverterToast?.id, isHovered, isNotchHovered, dismissNotchConverterToast]);

	// Dismiss converter toast if fullscreen activates or another panel replaces "converter".
	useEffect(() => {
		if (!isVisible && notchConverterToast) {
			dismissNotchConverterToast();
		}
	}, [isVisible, notchConverterToast, dismissNotchConverterToast]);

	useEffect(() => {
		if (notchConverterToast && notchPanelMode !== "converter") {
			setNotchConverterToast(null);
		}
	}, [notchConverterToast, notchPanelMode]);

	// Window height is now kept constant to prevent rendering layout lag and sharp corners

	const notchLook = useNotchLook(isOpen);

	const lastScrollTime = useRef(0);
	const handleWheel = (e: React.WheelEvent) => {
		const target = e.target as HTMLElement;
		// A list that has more to show scrolls instead.
		for (let el: Element | null = target; el && el !== e.currentTarget; el = el.parentElement) {
			if (
				el.scrollHeight > el.clientHeight + 1 &&
				/auto|scroll/.test(getComputedStyle(el).overflowY)
			) {
				return;
			}
		}
		if (
			isOpen &&
			(notchPanelMode === "wifi" ||
				notchPanelMode === "bluetooth" ||
				notchPanelMode === "notifications")
		) {
			return;
		}
		// Rows of tiles that the wheel moves sideways, and cards on a timer.
		if (
			target.closest(
				".shelf-content, .ai-chat-staged-row, .translator-notch-content, .converter-notch-content, .notification-notch-body"
			)
		) {
			return;
		}

		const now = Date.now();
		if (now - lastScrollTime.current < 250) return;

		// Use absolute values to detect horizontal swipe gestures on trackpad
		const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
		if (Math.abs(delta) < 5) return; // Ignore tiny movements

		if (cycleNotchPanelMode(delta > 0 ? 1 : -1)) lastScrollTime.current = now;
	};

	function panelAvailable(panel: NotchPanel) {
		if (panel === "command-center") return !showFixedWingsRef.current;
		if (panel === "calendar") return settingsCalendarEnabled;
		if (panel === "prayer") return settingsPrayerEnabled;
		if (panel === "tasks") return tasksConfig.enabled;
		if (panel === "ai-chat") return aiChatConfig.enabled;
		if (panel === "automations") return settingsAutomationsEnabled;
		if (panel === "clipboard") return settingsClipboardEnabled;
		if (panel === "vortex") return settingsVortexEnabled;
		return true;
	}

	// Wheel and swipe navigate panels, even from a collapsed live activity.
	// Music and shelf remain entry points through their activity affordances.
	const cycleNotchPanelMode = (direction: 1 | -1) => {
		if (
			notificationBannerOpenRef.current ||
			notchPanelMode === "translator" ||
			notchPanelMode === "converter" ||
			notchPanelMode === "voice" ||
			notchPanelMode === "palette"
		) {
			return false;
		}
		const panels = NOTCH_PANELS.filter(panelAvailable);
		const currentIndex = panels.indexOf(notchPanelMode as NotchPanel);
		const nextMode = currentIndex === -1
			? openingPanel()
			: panels[(currentIndex + direction + panels.length) % panels.length];
		setIsOpen(true);
		setNotchPanelMode(nextMode);
		return true;
	};

	// Arrows and wheel both stay within panels once one is open.
	const cyclePanel = (direction: 1 | -1) => {
		const panels = NOTCH_PANELS.filter(panelAvailable);
		const index = panels.indexOf(notchPanelMode as NotchPanel);
		if (index === -1 || panels.length < 2) return;
		setNotchPanelMode(panels[(index + direction + panels.length) % panels.length]);
	};

	// Timer state (managed by useNotchTimer)
	const {
		timerSeconds,
		isTimerRunning,
		isTimerFinished,
		lastDurationSeconds,
		isEditingTimer,
		timerEditDigits,
		setTimerEditDigits,
		timerInputRef,
		timerEditValid,
		timerState,
		timerEndTime,
		minuteDigitItems,
		secondDigitItems,
		clockCompact,
		primaryTimerLabel,
		timerActive,
		startTimer,
		resetTimer,
		handlePrimaryTimerAction,
		beginTimerEdit,
		commitTimerEdit,
		formatTimerTime
	} = useNotchTimer({
		timeFormat24h,
		settingsTimerSoundEnabled,
		settingsTimerAutoDnd,
		notificationsSilent,
		setNotificationsSilentValue,
		notchMode,
		triggerEventPeek
	});

	const lastTrackRef = useRef<string | null>(null);
	const lastPlayingRef = useRef<boolean>(false);
	const [musicActivityVisible, setMusicActivityVisible] = useState(false);

	// Keep a paused media session visible briefly so it can be resumed, then
	// clear its compact activity even if Windows retains the media session.
	useEffect(() => {
		if (!settingsMusicModeEnabled || !mediaInfo.has_media) {
			setMusicActivityVisible(false);
			return;
		}
		setMusicActivityVisible(true);
		if (isPlaying) return;
		const timeout = window.setTimeout(() => setMusicActivityVisible(false), 5000);
		return () => window.clearTimeout(timeout);
	}, [settingsMusicModeEnabled, mediaInfo.has_media, isPlaying]);

	// Like the Dynamic Island, the collapsed notch shows one live activity at a
	// time. Music fades a few seconds after playback stops. A set timer
	// (running, paused or just finished) takes the pill, and music then moves to
	// its own bubble beside it.
	const peekMuted = notchMode === "peek" && !isHovered;
	const musicActivity =
		!peekMuted &&
		settingsMusicModeEnabled &&
		settingsMusicCompactNotch &&
		mediaInfo.has_media &&
		musicActivityVisible;
	const collapsedMode = musicActivity && !timerActive ? "music" : "status";
	const showMusicBubble = musicActivity && timerActive && !isOpen && isVisible && !isHidden && !showAthanBanner && !showNotificationBanner;
	const showShelfBubble =
		(shelfItems.length > 0 || Boolean(lanDropSession) || Boolean(onlineShareResult)) &&
		!isOpen &&
		isVisible &&
		!isHidden &&
		!showAthanBanner &&
		!showNotificationBanner;
	const showVortexBubble =
		(vortex.downloading || vortex.paused) &&
		!isOpen &&
		isVisible &&
		!isHidden &&
		!showAthanBanner &&
		!showNotificationBanner;
	restingModeRef.current = collapsedMode;
	notchPanelModeRef.current = notchPanelMode;

	const wasAthanBannerVisibleRef = useRef(false);
	useEffect(() => {
		if (!wasAthanBannerVisibleRef.current && showAthanBanner) {
			setIsOpen(true);
			triggerEventPeek(15000);
		}
		if (wasAthanBannerVisibleRef.current && !showAthanBanner) {
			setIsOpen(false);
			setNotchPanelMode(collapsedMode);
		}
		wasAthanBannerVisibleRef.current = showAthanBanner;
	}, [showAthanBanner, collapsedMode, triggerEventPeek]);

	// A click opens the last-used panel when memory is enabled, otherwise the
	// selected default. The controls panel is always available as a fallback.
	const openingPanel = (): NotchPanel => {
		const preferred = rememberPanelEnabled ? lastPanel ?? defaultPanel : defaultPanel;
		return panelAvailable(preferred) ? preferred : NOTCH_PANELS.find(panelAvailable) ?? "command-center";
	};

	// Expands the notch into a panel, or into an activity's own view.
	const openNotch = (view: NotchPanel | "music" | "shelf" | "wifi" | "screen-recorder") => {
		if (
			notificationBannerOpenRef.current ||
			notchPanelMode === "translator" ||
			notchPanelMode === "converter" ||
			notchPanelMode === "voice" ||
			notchPanelMode === "palette"
		) {
			return;
		}
		setIsOpen(true);
		setNotchPanelMode(view);
	};

	const rememberPanel = (panel: NotchPanel) => {
		if (panel === lastPanel) return;
		setLastPanel(panel);
		localStorage.setItem("helium-notch-last-panel", panel);
		invoke("save_setting", { key: "helium-notch-last-panel", value: panel }).catch(console.error);
	};
	rememberPanelRef.current = rememberPanel;

	// Called by views that take typed input; see releaseNotchHover.
	const setNotchPinned = useCallback((pinned: boolean) => {
		notchPinnedRef.current = pinned;
		if (!pinned && releaseDeferredRef.current) {
			releaseDeferredRef.current = false;
			releaseNotchHover();
		}
		// releaseNotchHover only touches refs and state setters.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// In peek mode, briefly show the notch when a new track starts or playback
	// resumes. The notch itself never switches views for media; the collapsed
	// pill follows the live-activity rule below.
	useEffect(() => {
		const isNewTrackWhilePlaying = mediaInfo.title !== lastTrackRef.current && isPlaying;
		const justStartedPlaying = isPlaying && !lastPlayingRef.current;

		// Peek notch on media events (play start or track change)
		if (notchMode === "peek" && (isNewTrackWhilePlaying || justStartedPlaying)) {
			triggerEventPeek(3000);
		}

		lastTrackRef.current = mediaInfo.title;
		lastPlayingRef.current = isPlaying;
	}, [isPlaying, mediaInfo.title, notchMode, triggerEventPeek]);

	// Reset notch panel mode when calendar setting is disabled
	useEffect(() => {
		if (!settingsCalendarEnabled && notchPanelMode === "calendar") {
			setNotchPanelMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [settingsCalendarEnabled, notchPanelMode, isOpen]);

	// Reset notch panel mode when tasks setting is disabled
	useEffect(() => {
		if (!tasksConfig.enabled && notchPanelMode === "tasks") {
			setNotchPanelMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [tasksConfig.enabled, notchPanelMode, isOpen]);

	// Reset notch panel mode when AI Chat setting is disabled
	useEffect(() => {
		if (!aiChatConfig.enabled && notchPanelMode === "ai-chat") {
			setNotchPanelMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [aiChatConfig.enabled, notchPanelMode, isOpen]);

	useEffect(() => {
		if (!settingsAutomationsEnabled && notchPanelMode === "automations") {
			setNotchPanelMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [settingsAutomationsEnabled, notchPanelMode, isOpen]);

	useEffect(() => {
		if (!settingsPaletteEnabled && notchPanelMode === "palette") {
			setNotchPinned(false);
			setNotchPanelMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [settingsPaletteEnabled, notchPanelMode, isOpen]);

	useEffect(() => {
		if (windowLabel !== "main") return;
		const unsub = listen("notch-toggle-palette", () => {
			if (!settingsPaletteEnabledRef.current) return;
			if (notchPanelModeRef.current === "palette" && isOpenRef.current) {
				setNotchPinned(false);
				setIsOpen(false);
				setIsHovered(false);
				setIsNotchHovered(false);
				setNotchPanelMode(restingModeRef.current);
				return;
			}
			setIsHovered(true);
			setIsOpen(true);
			setNotchPinned(true);
			setNotchPanelMode("palette");
		});
		return () => {
			void unsub.then((f) => f());
		};
	}, [windowLabel]);

	// The dock's Wi-Fi and clock buttons open their panel here.
	const openedByDockRef = useRef(0);
	const isNotchHoveredRef = useRef(isNotchHovered);
	isNotchHoveredRef.current = isNotchHovered;
	// The Start menu opens its tools here too.
	const [newNoteId, setNewNoteId] = useState<string | null>(null);
	useTauriEvent<{
		target: string;
		mode: "wifi" | "calendar" | "screen-recorder" | "clipboard" | "ai-chat" | "new-note";
		text?: string;
	}>(
		"notch-open-panel",
		({ target, mode, text }) => {
			if (target !== windowLabel) return;
			if (mode === "ai-chat" && text) setPendingAiText(text);
			if (mode === "new-note") {
				invoke<TasksSnapshot>("tasks_add_note", { title: "", content: "", syncToNotion: false })
					.then((snap) => setNewNoteId(snap.notes[0]?.id ?? null))
					.catch(console.error);
			}
			const wanted = mode === "new-note" ? "tasks" : mode;
			const known = asNotchPanel(wanted);
			const panel = known && !panelAvailable(known) ? openingPanel() : wanted;
			setIsHovered(true);
			openNotch(panel);
			// The pointer is still at the dock: close again if it never comes.
			window.clearTimeout(openedByDockRef.current);
			openedByDockRef.current = window.setTimeout(() => {
				if (!isNotchHoveredRef.current && !isEdgeHoveredRef.current) releaseNotchHover();
			}, 8000);
		}
	);
	useEffect(() => () => window.clearTimeout(openedByDockRef.current), []);
	useEffect(() => {
		if (notchPanelMode !== "tasks") setNewNoteId(null);
	}, [notchPanelMode]);

	const rememberTasksSubTab = useCallback((tab: TasksSubTab) => {
		setTasksConfig((prev) => ({ ...prev, lastTab: tab }));
		localStorage.setItem("helium-tasks-last-tab", tab);
		invoke("save_setting", { key: "helium-tasks-last-tab", value: tab }).catch(() => {});
	}, []);

	// Reset notch panel mode when prayer setting is disabled
	useEffect(() => {
		if (!settingsPrayerEnabled && notchPanelMode === "prayer") {
			setNotchPanelMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [settingsPrayerEnabled, notchPanelMode, isOpen]);

	// Leave the music view when music is turned off or the player ends its media
	// session: an open notch falls back to the remembered panel.
	useEffect(() => {
		if (notchPanelMode === "music" && !(settingsMusicModeEnabled && mediaInfo.has_media)) {
			setNotchPanelMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [settingsMusicModeEnabled, mediaInfo.has_media, notchPanelMode, isOpen]);

	// The collapsed notch always shows its current live activity: music while a
	// session exists, the timer (with music in its bubble) once one is set, and
	// the clock otherwise. An open notch is left alone.
	useEffect(() => {
		if (
			isOpen ||
			notificationBannerOpenRef.current ||
			notchTranslationOpenRef.current ||
			notchConverterOpenRef.current ||
			voiceOpenRef.current
		) {
			return;
		}
		if (notchPanelMode !== collapsedMode && notchPanelMode !== "shelf") {
			setNotchPanelMode(collapsedMode);
		}
	}, [collapsedMode, notchPanelMode, isOpen]);

	// Update time
	useEffect(() => {
		const updateTime = () => {
			const now = new Date();
			setTime(
				now.toLocaleTimeString([], {
					hour: "2-digit",
					minute: "2-digit",
					hour12: !timeFormat24h
				})
			);
		};

		updateTime();
		const interval = setInterval(updateTime, 1000);

		return () => {
			clearInterval(interval);
		};
	}, [timeFormat24h]);

	// Battery API
	useEffect(() => {
		interface BrowserBatteryManager extends EventTarget {
			level: number;
			charging: boolean;
		}
		type NavigatorWithBattery = Navigator & {
			getBattery?: () => Promise<BrowserBatteryManager>;
		};
		let battery: BrowserBatteryManager | null = null;
		let cancelled = false;
		let updateBattery: (() => void) | null = null;

		const initBattery = async () => {
			try {
				const getBattery = (navigator as NavigatorWithBattery).getBattery;
				if (!getBattery) return;
				const currentBattery = await getBattery.call(navigator);
				if (cancelled) return;
				battery = currentBattery;

				const onBatteryChange = () => {
					setBatteryLevel(Math.round(currentBattery.level * 100));
					setIsCharging(currentBattery.charging);
				};
				updateBattery = onBatteryChange;

				onBatteryChange();

				currentBattery.addEventListener("levelchange", onBatteryChange);
				currentBattery.addEventListener("chargingchange", onBatteryChange);
			} catch (e) {
				// Battery API not supported
			}
		};

		void initBattery();
		return () => {
			cancelled = true;
			if (battery && updateBattery) {
				battery.removeEventListener("levelchange", updateBattery);
				battery.removeEventListener("chargingchange", updateBattery);
			}
		};
	}, []);

	// Listen for Volume Changes
	useEffect(() => {
		const unlisten = listen<{ volume: number; is_muted: boolean }>("volume-change", (event) => {
			setVolume(event.payload.volume);
			setIsMuted(event.payload.is_muted);
		});
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// Wi-Fi is a three-state control: Off, on-but-not-connected, Connected.
	// The radio state alone can't tell those apart, so get_wifi_status returns
	// both flags, plus the connected network's name. Returns false so the startup loader knows to retry.
	const refreshWifiStatus = useCallback(async (): Promise<boolean> => {
		try {
			setWifiStatus(await invoke<WifiStatus>("get_wifi_status"));
			return true;
		} catch {
			return false;
		}
	}, []);

	// Seed the Wi-Fi pill at startup. The first call can fail while the WLAN
	// service is still coming up, so retry instead of leaving the pill stuck on
	// its default.
	useEffect(() => {
		let cancelled = false;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		const initializeWifiStatus = async (attempt: number) => {
			const loaded = await refreshWifiStatus();
			if (!loaded && !cancelled && attempt < 3) {
				retryTimer = setTimeout(() => void initializeWifiStatus(attempt + 1), (attempt + 1) * 1000);
			}
		};
		void initializeWifiStatus(0);
		return () => {
			cancelled = true;
			if (retryTimer) clearTimeout(retryTimer);
		};
	}, [refreshWifiStatus]);

	// Connected Bluetooth devices for the tile, refreshed whenever the backend
	// reports a device connecting, disconnecting, pairing or being removed.
	useEffect(() => {
		if (!bluetoothEnabled) {
			setBtConnectedNames([]);
			return;
		}
		const refresh = () =>
			invoke<{ name: string; connected: boolean }[]>("bluetooth_list_devices")
				.then((devices) =>
					setBtConnectedNames(devices.filter((d) => d.connected).map((d) => d.name))
				)
				.catch(() => {});
		let debounce: ReturnType<typeof setTimeout> | undefined;
		void refresh();
		const unlisten = listen("bluetooth-changed", () => {
			clearTimeout(debounce);
			debounce = setTimeout(() => void refresh(), 400);
		});
		return () => {
			clearTimeout(debounce);
			unlisten.then((f) => f());
		};
	}, [bluetoothEnabled]);

	// The backend reports connection changes and finished scans as they
	// happen, so the pill follows without waiting for the next poll.
	useEffect(() => {
		let debounce: ReturnType<typeof setTimeout> | undefined;
		const unlisten = listen("wifi-changed", () => {
			clearTimeout(debounce);
			debounce = setTimeout(() => void refreshWifiStatus(), 300);
		});
		return () => {
			clearTimeout(debounce);
			unlisten.then((f) => f());
		};
	}, [refreshWifiStatus]);

	const refreshBluetoothState = useCallback(async () => {
		if (bluetoothTogglingRef.current) return;
		try {
			const enabled = await invoke<boolean>("get_bluetooth_state");
			if (!bluetoothTogglingRef.current) {
				setBluetoothEnabled(enabled);
			}
		} catch {
			// Keep current state if the radio query times out or fails.
		}
	}, []);

	// Load bluetooth/volume/brightness state on mount
	useEffect(() => {
		void refreshBluetoothState();
		invoke<boolean>("get_battery_saver_state")
			.then(setBatterySaverEnabled)
			.catch(() => {});
		invoke<{ volume: number; is_muted: boolean }>("get_volume_state")
			.then((state) => {
				setVolume(state.volume);
				setIsMuted(state.is_muted);
			})
			.catch(() => {});
		invoke<number>("get_brightness")
			.then(setCurrentBrightness)
			.catch(() => {});

		// Poll battery saver state every 5s (since we can't listen for changes)
		const interval = setInterval(() => {
			invoke<boolean>("get_battery_saver_state")
				.then(setBatterySaverEnabled)
				.catch(() => {});
		}, 5000);
		return () => clearInterval(interval);
	}, [refreshBluetoothState]);

	// Refresh Wi-Fi status while the command center is open so changes made
	// outside Helium (keyboard toggle, Windows quick settings) show up.
	useEffect(() => {
		if (notchPanelMode !== "command-center") return;
		void refreshWifiStatus();
		const interval = setInterval(() => void refreshWifiStatus(), 5000);
		return () => clearInterval(interval);
	}, [notchPanelMode, refreshWifiStatus]);

	// Refresh Bluetooth radio state while the command center or Bluetooth panel is open.
	useEffect(() => {
		if (notchPanelMode !== "command-center" && notchPanelMode !== "bluetooth") return;
		void refreshBluetoothState();
		const interval = setInterval(() => void refreshBluetoothState(), 5000);
		return () => clearInterval(interval);
	}, [notchPanelMode, refreshBluetoothState]);

	// Poll system metrics for status widgets
	useEffect(() => {
		const fetchMetrics = () => {
			invoke<number>("get_cpu_usage")
				.then(setCpuUsage)
				.catch((e) => console.warn("CPU:", e));
			invoke<number>("get_ram_usage")
				.then(setRamUsage)
				.catch((e) => console.warn("RAM:", e));
			invoke<number>("get_disk_space")
				.then(setDiskSpace)
				.catch((e) => console.warn("Disk:", e));
			invoke<[number, number]>("get_network_speed")
				.then(([up, down]) => {
					setNetUpSpeed(up);
					setNetDownSpeed(down);
				})
				.catch(() => {});
		};
		fetchMetrics();
		const interval = setInterval(fetchMetrics, 3000);
		return () => clearInterval(interval);
	}, []);

	// Listen for brightness changes
	useEffect(() => {
		const unlisten = listen<{ brightness: number }>("brightness-change", (event) => {
			setCurrentBrightness(event.payload.brightness);
		});
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// Native Windows Media Controls - Listen for updates from background worker
	useEffect(() => {
		const unlisten = listen<MediaInfo>("media-update", (event) => {
			const info = event.payload;
			if (!info) return;

			// Ignore Helium's internal sounds (e.g. Athan audio from webview)
			const titleLower = (info.title || "").toLowerCase();
			const artistLower = (info.artist || "").toLowerCase();
			if (titleLower.includes("helium") || titleLower.includes("zenith") || titleLower.includes("athan") || artistLower.includes("helium") || artistLower.includes("zenith")) {
				return;
			}

			setMediaInfo((prev) => {
				// Find if artwork changed by checking the first element
				const prevArt = prev.artwork?.[0];
				const nextArt = info.artwork?.[0];
				const artChanged = prevArt !== nextArt;

				if (
					prev.title === info.title &&
					prev.artist === info.artist &&
					prev.is_playing === info.is_playing &&
					prev.has_media === info.has_media &&
					!artChanged &&
					prev.position_ms === info.position_ms &&
					prev.duration_ms === info.duration_ms
				) {
					return prev;
				}

				// Update playing state separately for the hook triggers
				setIsPlaying(info.is_playing);

				if (info.artwork && info.artwork.length > 0) {
					const newArt = info.artwork[0];
					setAlbumArtUrl((prev) => {
						if (prev !== newArt) {
							setAlbumArtKey((k) => k + 1);
							return newArt;
						}
						return prev;
					});
				} else {
					setAlbumArtUrl(null);
				}

				return info;
			});
		});

		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// Media controls via Tauri commands
	/* Unused saveAndBroadcast removed to fix TS build error */
	const togglePlayPause = useCallback(async () => {
		try {
			await invoke("media_play_pause");
			setIsPlaying(!isPlaying);
		} catch (e) {
			console.error("Failed to toggle play/pause:", e);
		}
	}, [isPlaying]);

	const skipNext = useCallback(async () => {
		try {
			await invoke("media_next");
		} catch (e) {
			console.error("Failed to skip next:", e);
		}
	}, []);

	const skipPrevious = useCallback(async () => {
		try {
			await invoke("media_previous");
		} catch (e) {
			console.error("Failed to skip previous:", e);
		}
	}, []);

	// Slide-push animation for prev/next buttons
	const prevFront = useAnimation();
	const prevBack = useAnimation();
	const nextFront = useAnimation();
	const nextBack = useAnimation();

	const animatePrev = useCallback(async () => {
		prevFront.set({ x: 0 });
		prevBack.set({ x: 30 });
		prevFront.start({ x: -30, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
		await prevBack.start({ x: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
		skipPrevious();
	}, [skipPrevious, prevFront, prevBack]);

	const animateNext = useCallback(async () => {
		nextFront.set({ x: 0 });
		nextBack.set({ x: -30 });
		nextFront.start({ x: 30, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
		await nextBack.start({ x: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
		skipNext();
	}, [skipNext, nextFront, nextBack]);

	const sendVolume = useTrailingThrottle((newVol: number) => {
		invoke("set_volume", { volume: newVol }).catch(() => {});
	}, 50);

	const handleVolumeChange = useCallback(
		(newVol: number) => {
			setVolume(newVol);
			// set_volume unmutes for any non-zero level.
			setIsMuted(newVol === 0);
			sendVolume(newVol);
		},
		[sendVolume]
	);

	// WiFi toggle
	const toggleWifi = useCallback(async () => {
		const previous = wifiStatus;
		const newState = !(previous?.enabled ?? false);
		setWifiStatus({
			enabled: newState,
			connected: newState ? (previous?.connected ?? false) : false,
			ssid: newState ? (previous?.ssid ?? null) : null
		});
		try {
			await invoke("set_wifi_state", { enabled: newState });
			// The radio and association take a moment to settle.
			setTimeout(() => void refreshWifiStatus(), 800);
		} catch (e) {
			setWifiStatus(previous);
			console.error("Failed to toggle WiFi:", e);
		}
	}, [wifiStatus, refreshWifiStatus]);

	// Bluetooth toggle
	const toggleBluetooth = useCallback(async () => {
		if (bluetoothTogglingRef.current) return;
		bluetoothTogglingRef.current = true;
		setBluetoothBusy(true);
		const previous = bluetoothEnabled;
		const newState = !previous;
		setBluetoothEnabled(newState);
		let succeeded = false;
		try {
			await invoke("set_bluetooth_state", { enabled: newState });
			succeeded = true;
		} catch (e) {
			setBluetoothEnabled(previous);
			console.error("Failed to toggle Bluetooth:", e);
		} finally {
			bluetoothTogglingRef.current = false;
			setBluetoothBusy(false);
			if (succeeded) {
				setTimeout(() => void refreshBluetoothState(), 800);
			} else {
				void refreshBluetoothState();
			}
		}
	}, [bluetoothEnabled, refreshBluetoothState]);

	// The notch never takes focus, and native `title` tooltips only show for an
	// active window, so the status widgets draw their own. A tooltip opens
	// after a tooltip-like delay, by which time the battery details fetched on
	// enter are in. Under the status strip it hangs below the pill; once the
	// notch is open the pill is the tall panel, so it sits beside the pill on
	// the widget's side instead, level with the widget.
	const showStatusTooltip = useCallback(
		(id: string, widget: HTMLElement) => {
			if (statusTooltipTimerRef.current) clearTimeout(statusTooltipTimerRef.current);
			statusTooltipTimerRef.current = setTimeout(() => {
				const pill = notchRef.current?.getBoundingClientRect();
				const own = widget.getBoundingClientRect();
				// Client rects are zoomed by the notch scale; offsets are not.
				if (!pill) {
					setStatusTooltip({ id, side: "below", offset: 8 });
				} else if (!isOpen) {
					const gap = (pill.bottom - own.bottom) / scale;
					setStatusTooltip({ id, side: "below", offset: Math.max(0, gap) + 8 });
				} else if (own.left + own.width / 2 >= pill.left + pill.width / 2) {
					const gap = (pill.right - own.right) / scale;
					setStatusTooltip({ id, side: "right", offset: Math.max(0, gap) + 10 });
				} else {
					const gap = (own.left - pill.left) / scale;
					setStatusTooltip({ id, side: "left", offset: Math.max(0, gap) + 10 });
				}
			}, 400);
		},
		[scale, isOpen]
	);

	const hideStatusTooltip = useCallback(() => {
		if (statusTooltipTimerRef.current) clearTimeout(statusTooltipTimerRef.current);
		statusTooltipTimerRef.current = null;
		setStatusTooltip(null);
	}, []);

	// Widgets unmount when the notch collapses, without a mouse leave, and an
	// open card is placed for the notch's shape when it opened.
	useEffect(() => {
		hideStatusTooltip();
	}, [isHovered, isOpen, hideStatusTooltip]);

	// Both sides of the status strip get equal width around the centered
	// clock, so the notch must fit the clock plus twice the wider side. Widget
	// widths vary (network speed especially), so they are measured rather than
	// counted. The width only grows during a hover, so a live label getting
	// shorter doesn't make the notch jitter. Layout widths are unaffected by
	// the notch scale.
	useLayoutEffect(() => {
		if (!isHovered || notchPanelMode !== "status") {
			if (statusFitWidth !== 0) setStatusFitWidth(0);
			return;
		}
		// offsetWidth, not scrollWidth: an open tooltip card overflows its
		// widget and must not widen the notch.
		const side = Math.max(
			leftWidgetsRef.current?.offsetWidth ?? 0,
			rightWidgetsRef.current?.offsetWidth ?? 0
		);
		const clock = timeCenterRef.current?.offsetWidth ?? 0;
		// The pill's 12px padding on each side, and a 10px gap to the clock.
		const needed = Math.ceil(clock + 2 * (side + 10) + 24);
		if (side > 0 && needed > statusFitWidth) setStatusFitWidth(needed);
	}, [
		isHovered,
		notchPanelMode,
		statusWidgets,
		cpuUsage,
		ramUsage,
		diskSpace,
		netUpSpeed,
		netDownSpeed,
		temperature,
		batteryLevel,
		time,
		lang,
		statusFitWidth
	]);

	const refreshBatteryDetails = useCallback(() => {
		invoke<BatteryDetails>("get_battery_details")
			.then(setBatteryDetails)
			.catch((err) => console.error("Failed to read battery details:", err));
	}, []);

	// Battery Saver - opens settings (no public API to toggle without admin)
	const openBatterySaverSettings = useCallback(async () => {
		try {
			await invoke("open_battery_saver_settings");
		} catch (e) {
			console.error("Failed to open Battery Saver settings:", e);
		}
	}, []);

	const [keepAwakeEnabled, setKeepAwakeEnabled] = useState(false);

	useEffect(() => {
		refreshBatteryDetails();
		invoke<boolean>("get_keep_awake_state")
			.then(setKeepAwakeEnabled)
			.catch(() => {});
	}, [refreshBatteryDetails]);

	const toggleKeepAwake = useCallback(async () => {
		try {
			const next = await invoke<boolean>("set_keep_awake_state", {
				enabled: !keepAwakeEnabled
			});
			setKeepAwakeEnabled(next);
		} catch (e) {
			console.error("Failed to toggle Keep Awake:", e);
		}
	}, [keepAwakeEnabled]);

	// Brightness change with throttling
	const sendBrightness = useTrailingThrottle((newVal: number) => {
		invoke("set_brightness", { brightness: newVal }).catch(() => {});
	}, 50);

	const handleBrightnessChange = useCallback(
		(newVal: number) => {
			setCurrentBrightness(newVal);
			sendBrightness(newVal);
		},
		[sendBrightness]
	);

	// Open system tray (unhide taskbar and invoke Win+B)
	const openSettingsWindow = useCallback(async () => {
		try {
			await invoke("open_settings_window");
		} catch (e) {
			console.error("Failed to open settings window:", e);
		}
	}, []);

	// Right-click opens the tile's own view, the same as its › button.
	const handleWifiRightClick = useCallback((e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		setNotchPanelMode("wifi");
	}, []);

	const chooseDockMode = useCallback((mode: string) => {
		setDockMode(mode);
		localStorage.setItem("helium-dock-mode", mode);
		invoke("save_setting", { key: "helium-dock-mode", value: mode }).catch(console.error);
		invoke("change_dock_mode", { mode }).catch((err) =>
			console.error("Failed to change dock mode:", err)
		);
	}, []);

	const chooseNotchMode = useCallback((mode: string) => {
		setNotchMode(mode);
		localStorage.setItem("helium-notch-mode", mode);
		invoke("save_setting", { key: "helium-notch-mode", value: mode }).catch(console.error);
	}, []);

	const handleBluetoothRightClick = useCallback((e: React.MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
		setNotchPanelMode("bluetooth");
	}, []);

	const toggleCalendarMode = (e: React.MouseEvent) => {
		e.stopPropagation();
		if (isTimerFinished) {
			resetTimer();
			return;
		}
		// The time is part of the notch: a click opens it like anywhere else.
		// Once open, it is a shortcut to the calendar.
		if (!isOpen) {
			openNotch(openingPanel());
		} else if (settingsCalendarEnabled) {
			setNotchPanelMode("calendar");
		}
	};

	// Where a status tooltip card sits and how it slides in, by placement.
	const statusTooltipMotion = (side: "below" | "left" | "right", offset: number) => {
		if (side === "below") {
			return {
				style: { top: `calc(100% + ${offset}px)`, left: "50%" },
				hidden: { opacity: 0, x: "-50%", y: -4 },
				shown: { opacity: 1, x: "-50%", y: 0 }
			};
		}
		// Top-aligned with the widget rather than centered on it: the widgets
		// sit near the top of the screen, which would cut a centered card off.
		const nudge = side === "right" ? -4 : 4;
		return {
			style: { top: -8, [side === "right" ? "left" : "right"]: `calc(100% + ${offset}px)` },
			hidden: { opacity: 0, x: nudge, y: 0 },
			shown: { opacity: 1, x: 0, y: 0 }
		};
	};

	// A status widget with its tooltip card, which hangs outside the pill.
	const statusWidget = (
		id: string,
		tooltip: string,
		content: React.ReactNode,
		onEnter?: () => void
	) => (
		<div
			className="passive-feature"
			key={id}
			onMouseEnter={(e) => {
				onEnter?.();
				showStatusTooltip(id, e.currentTarget);
			}}
			onMouseLeave={hideStatusTooltip}
		>
			{content}
			<AnimatePresence>
				{statusTooltip?.id === id &&
					(() => {
						const placed = statusTooltipMotion(statusTooltip.side, statusTooltip.offset);
						return (
							<motion.div
								className="status-tooltip"
								style={placed.style}
								initial={placed.hidden}
								animate={placed.shown}
								exit={placed.hidden}
								transition={{ duration: 0.15 }}
							>
								{tooltip}
							</motion.div>
						);
					})()}
			</AnimatePresence>
		</div>
	);

	// Render a status widget by ID
	const renderStatusWidget = (id: string) => {
		switch (id) {
			case "weather": {
				if (!settingsWeatherEnabled || temperature === null) return null;
				const localizedCondition = t.weather.codes[weatherCondition] ?? weatherCondition;
				return statusWidget(
					"weather",
					cityName ? `${localizedCondition} — ${cityName}` : localizedCondition,
					<>
						<WeatherIcon size={12} strokeWidth={2.2} />
						<span className="label">
							{temperature}°{tempUnit === "fahrenheit" ? "F" : "C"}
						</span>
					</>
				);
			}
			case "battery":
				return statusWidget(
					"battery",
					batteryTooltip(
						batteryDetails,
						{ level: batteryLevel, charging: isCharging },
						batterySaverEnabled,
						lang
					),
					<>
						<BatteryIcon
							charging={isCharging}
							level={batteryLevel}
							threshold={lowBatteryThreshold}
						/>
						<span className="label">{batteryLevel}%</span>
					</>,
					refreshBatteryDetails
				);
			case "cpu":
				return statusWidget(
					"cpu",
					nu.statusTooltips.cpu,
					<>
						<Cpu size={12} strokeWidth={2} />
						<span className="label">{cpuUsage}%</span>
					</>
				);
			case "ram":
				return statusWidget(
					"ram",
					nu.statusTooltips.ram,
					<>
						<MemoryStick size={12} strokeWidth={2} />
						<span className="label">{Math.round(ramUsage)}%</span>
					</>
				);
			case "disk":
				return statusWidget(
					"disk",
					nu.statusTooltips.disk,
					<>
						<HardDrive size={12} strokeWidth={2} />
						<span className="label">{diskSpace}GB</span>
					</>
				);
			case "net":
				return statusWidget(
					"net",
					nu.statusTooltips.net,
					<>
						<ArrowUpDown size={12} strokeWidth={2} />
						<span className="label">
							↑{formatBytes(netUpSpeed)} ↓{formatBytes(netDownSpeed)}
						</span>
					</>
				);
			default:
				return null;
		}
	};

	const formatBytes = (bytes: number) => {
		if (bytes < 1024) return `${bytes}B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
		return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
	};

	// Music mode shows any time we have media info (playing or paused) and music mode setting is enabled
	const isMusicMode = mediaInfo.has_media && notchPanelMode === "music" && settingsMusicModeEnabled;
	// A media session remains reachable on hover after its activity fades, or
	// whenever the compact music display is disabled.
	const showMusicOnStatusHover =
		!isOpen && isHovered && notchPanelMode === "status" && settingsMusicModeEnabled &&
		mediaInfo.has_media && (!musicActivityVisible || !settingsMusicCompactNotch);
	const showCompactMusicIcons = isMusicMode || showMusicOnStatusHover;

	const [clipboardPulse, setClipboardPulse] = useState<ClipboardPulseEvent | null>(null);
	useEffect(() => {
		setClipboardPulseOpen(Boolean(clipboardPulse));
	}, [clipboardPulse]);
	const [ocrBusy, setOcrBusy] = useState(false);
	const [meetingState, setMeetingState] = useState<MeetingContextState | null>(null);
	const [liveMeetingNoteId, setLiveMeetingNoteId] = useState<string | null>(null);
	const [meetingLiveCaption, setMeetingLiveCaption] = useState("");
	const [meetingAiStatus, setMeetingAiStatus] = useState<MeetingAiStatus>({
		active: false,
		phase: "idle",
		mode: "audio_vision",
		note_id: null,
		error: null
	});
	const meetingRecording = meetingAiStatus.active;
	const [screenRecordStatus, setScreenRecordStatus] = useState<ScreenRecordStatus>({
		recording: false,
		finalizing: false,
		elapsed_ms: 0,
		target_label: "",
		encoder: "libx264",
		output_path: null,
		error: null
	});

	useEffect(() => {
		if (!clipboardPulse || isHovered || isNotchHovered) return;
		const delay =
			notchMode === "work" ? 1000 : clipboardPulse.kind === "foreign-text" ? 3000 : 7000;
		const timer = window.setTimeout(() => {
			setClipboardPulse(null);
		}, delay);
		return () => window.clearTimeout(timer);
	}, [clipboardPulse, isHovered, isNotchHovered, notchMode]);

	useEffect(() => {
		if (windowLabel !== "main") return;
		void invoke<MeetingContextState>("context_get_meeting_state")
			.then((s) => {
				if (s?.active) setMeetingState(s);
			})
			.catch(() => {});
		void invoke<ScreenRecordStatus>("screen_recorder_status")
			.then((st) => {
				if (st) setScreenRecordStatus(st);
			})
			.catch(() => {});
		void invoke<MeetingAiStatus>("meeting_ai_status")
			.then((st) => {
				if (st) setMeetingAiStatus(st);
			})
			.catch(() => {});

		const unsubs = [
			listen<MeetingContextState>("context-meeting-state", (e) => {
				setMeetingState(e.payload);
			}),
			listen<MeetingAiStatus>("meeting-ai-status", (e) => {
				if (e.payload) setMeetingAiStatus(e.payload);
			}),
			listen<{ note_id: string }>("meeting-note-started", (e) => {
				if (e.payload?.note_id) {
					setLiveMeetingNoteId(e.payload.note_id);
				}
			}),
			listen<{ text: string; note_id?: string }>("meeting-live-caption", (e) => {
				const chunk = e.payload?.text?.trim();
				if (!chunk) return;
				setMeetingLiveCaption((prev) => {
					const combined = prev ? `${prev} ${chunk}` : chunk;
					return combined.length > 180 ? combined.slice(combined.length - 180) : combined;
				});
			}),
			listen<ScreenRecordStatus>("screen-recorder-status", (e) => {
				if (e.payload) setScreenRecordStatus(e.payload);
			}),
			listen<ClipboardPulseEvent>("context-clipboard-pulse", (e) => {
				if (!e.payload) return;
				setClipboardPulse(e.payload);
				if (notchMode === "peek" || notchMode === "smart" || notchMode === "work") {
					triggerEventPeek(
						notchMode === "work"
							? 1000
							: e.payload.kind === "foreign-text"
								? 3000
								: 7000
					);
				}
			})
		];
		return () => {
			unsubs.forEach((p) => p.then((f) => f()));
		};
	}, [windowLabel, notchMode, triggerEventPeek]);

	const handleToggleMeetingMute = useCallback(async () => {
		try {
			const muted = await invoke<boolean>("context_toggle_mic_mute");
			setMeetingState((prev) => (prev ? { ...prev, mic_muted: muted } : prev));
		} catch {
			/* ignore */
		}
	}, []);

	const handleToggleMeetingRecord = useCallback(() => {
		setIsOpen(true);
		setNotchPanelMode("meeting-ai");
	}, []);

	const handleOpenLiveNote = useCallback(() => {
		if (tasksConfig.enabled && tasksConfig.showNotesTab) {
			setTasksConfig((prev) => ({ ...prev, lastTab: "notes" }));
			setIsOpen(true);
			setNotchPanelMode("tasks");
		}
	}, [tasksConfig.enabled, tasksConfig.showNotesTab]);

	const handleToggleScreenRecord = useCallback(() => {
		setIsOpen(true);
		setNotchPanelMode("screen-recorder");
	}, []);

	const handlePulseTranslate = useCallback(() => {
		if (!clipboardPulse) return;
		void invoke("clipboard_translate_item", { id: clipboardPulse.id }).catch(() => {});
		setClipboardPulse(null);
	}, [clipboardPulse]);

	const handlePulseOcr = useCallback(async () => {
		if (!clipboardPulse?.image_path || ocrBusy) return;
		setOcrBusy(true);
		try {
			const text = await invoke<string>("context_ocr_image", {
				path: clipboardPulse.image_path
			});
			await writeText(text);
			showShelfNotice(nu.contextOcrCopied);
			setClipboardPulse(null);
		} catch {
			showShelfNotice(nu.contextOcrEmpty);
		} finally {
			setOcrBusy(false);
		}
	}, [clipboardPulse, ocrBusy, nu.contextOcrCopied, nu.contextOcrEmpty]);

	const handlePulseConvert = useCallback(() => {
		if (!clipboardPulse?.image_path) return;
		void invoke("context_convert_image", { path: clipboardPulse.image_path }).catch(() => {});
		setClipboardPulse(null);
	}, [clipboardPulse]);

	const handlePulseSummarize = useCallback(() => {
		if (!clipboardPulse?.text) return;
		const prompt =
			lang === "ar"
				? `لخّص واشرح هذا المحتوى باختصار:\n\n${clipboardPulse.text}`
				: `Summarize and explain this concisely:\n\n${clipboardPulse.text}`;
		setPendingAiText(prompt);
		setIsOpen(true);
		setNotchPanelMode("ai-chat");
		setClipboardPulse(null);
	}, [clipboardPulse, lang]);

	const handlePulseSaveShelf = useCallback(() => {
		if (!clipboardPulse) return;
		if (clipboardPulse.text) {
			addShelfText(clipboardPulse.text);
		} else if (clipboardPulse.image_path) {
			addShelfItems([clipboardPulse.image_path]);
		}
		setClipboardPulse(null);
	}, [clipboardPulse]);

	const showClipboardPulse =
		Boolean(clipboardPulse) &&
		!isOpen &&
		!showAthanBanner &&
		!showNotificationBanner &&
		(notchPanelMode === "status" || notchPanelMode === "music");
	const showMeetingBar =
		Boolean(meetingState?.active) &&
		!showClipboardPulse &&
		!isOpen &&
		!showAthanBanner &&
		!showNotificationBanner &&
		(notchPanelMode === "status" || notchPanelMode === "music");

	// The 24-hour clock is ~16px narrower than the 12-hour one.
	const clock24hTrim = timeFormat24h ? 16 : 0;

	// Calculate width dynamically based on enabled features
	const getDynamicWidth = () => {
		if (showAthanBanner) return isOpen ? 420 : 260;
		if (notchPanelMode === "translator" && notchTranslation) {
			if (notchTranslation.status === "loading") return 260;
			return notchTranslation.text.length > 260 ? 480 : 420;
		}
		if (notchPanelMode === "converter" && notchConverterToast) return 360;
		if (showNotificationBanner && winNotifications.activeBanner) return 420;
		if (showClipboardPulse && clipboardPulse) {
			if (clipboardPulse.kind === "media-url") return 310;
			return clipboardPulse.kind === "foreign-text" ? 210 : 280;
		}
		if (showMeetingBar) {
			return meetingRecording ? 360 : screenRecordStatus.recording ? 290 : 240;
		}
		if (notchPanelMode === "voice" && voiceState) {
			return voiceNotchSize(voiceState).width;
		}
		if (isCalendarMode) return 480;
		if (notchPanelMode === "prayer" && isOpen) return 480;
		if (notchPanelMode === "tasks" && isOpen) return 480;
		if (notchPanelMode === "ai-chat" && isOpen) return 480;
		if (notchPanelMode === "automations" && isOpen) return 480;
		if (notchPanelMode === "clipboard" && isOpen) return 480;
		if (notchPanelMode === "vortex" && isOpen) return 480;
		if (notchPanelMode === "palette" && isOpen) return 480;
		if (notchPanelMode === "screen-recorder" && isOpen) return 480;
		if (notchPanelMode === "meeting-ai" && isOpen) return 440;
		if (notchPanelMode === "shelf") return showShelfQr ? 480 : 380;
		if (notchPanelMode === "command-center" && isOpen) return 404;
		if (
			notchPanelMode === "wifi" ||
			notchPanelMode === "bluetooth" ||
			notchPanelMode === "notifications"
		) {
			return 404;
		}
		if (showMusicOnStatusHover) {
			return 170 + (settingsVisualizerEnabled ? 30 : 0);
		}
		if (notchPanelMode === "status" && isHovered) {
			const totalWidgets = statusWidgets.left.length + statusWidgets.right.length;
			return Math.max(Math.min(200 + totalWidgets * 50, 380) - clock24hTrim, statusFitWidth);
		}
		if (isMusicMode && isOpen) return mediaLayout === "compact" ? 300 : 340;
		if ((showPowerPulse || showLowBatteryPulse || showUpdatePulse) && !isHovered && notchMode !== "peek") return 200;

		let w = 140 - clock24hTrim;
		if (isMusicMode) {
			if (settingsVisualizerEnabled && isPlaying) w += 30;
			if (settingsAlbumArtEnabled) w += 30;
		}

		return w;
	};

	const getDynamicHeight = () => {
		if (showAthanBanner) return isOpen ? 116 : 36;
		if (!isExpanded || !isVisible || isHidden) {
			return isImpacted ? 28.9 : 44.2;
		}
		if (notchPanelMode === "translator" && notchTranslation) {
			if (notchTranslation.status === "loading") return 88;
			const lineChars = notchTranslation.text.length > 260 ? 50 : 42;
			const explicitLines = notchTranslation.text.split("\n").length;
			const wrappedLines = Math.ceil(notchTranslation.text.length / lineChars);
			const estLines = Math.max(2, Math.min(8, Math.max(explicitLines, wrappedLines)));
			const bodyH = estLines * ((notchTranslation.fontSize || 15) + 8);
			return Math.min(268, Math.max(146, 36 + 56 + bodyH));
		}
		if (notchPanelMode === "converter" && notchConverterToast) {
			return notchConverterToast.status === "failed" && notchConverterToast.error ? 114 : 102;
		}
		if (showNotificationBanner && winNotifications.activeBanner) {
			const bodyText = winNotifications.activeBanner.body.trim();
			const bodyLines = bodyText
				? Math.min(3, Math.max(bodyText.split("\n").length, Math.ceil(bodyText.length / 46)))
				: 0;
			const actionsH = winNotifications.activeBanner.actions.length > 0 ? 34 : 0;
			const bodyH = bodyLines * 17;
			return Math.min(196, Math.max(106, 36 + 52 + bodyH + actionsH));
		}
		if (notchPanelMode === "voice" && voiceState) {
			return voiceNotchSize(voiceState).height;
		}
		// Sized to the calendar's week-row count plus the timer's fixed content.
		if (notchPanelMode === "calendar") return calendarMonthRows >= 6 ? 305 : 273;
		if (notchPanelMode === "prayer") return isOpen ? 273 : 36;
		if (notchPanelMode === "tasks") return isOpen ? 284 : 36;
		if (notchPanelMode === "ai-chat") return isOpen ? 310 : 36;
		if (notchPanelMode === "automations") return isOpen ? 310 : 36;
		if (notchPanelMode === "clipboard") return isOpen ? 300 : 36;
		if (notchPanelMode === "vortex") return isOpen ? 310 : 36;
		if (notchPanelMode === "palette") return isOpen ? 310 : 36;
		if (notchPanelMode === "screen-recorder") return isOpen ? 320 : 36;
		if (notchPanelMode === "meeting-ai") return isOpen ? 290 : 36;
		// Shelf expands on mode alone (no hover needed: there is no cursor
		// hover during an OS drag) and is sized to exactly one row of tiles,
		// plus room for the scrollbar once the tiles overflow it.
		if (notchPanelMode === "shelf") {
			if (showShelfQr) return 236;
			if (shelfItems.length === 0) return 148;
			return shelfOverflowing ? 214 : 200;
		}
		if (notchPanelMode === "command-center") return isOpen ? 322 : 36;
		if (
			notchPanelMode === "wifi" ||
			notchPanelMode === "bluetooth" ||
			notchPanelMode === "notifications"
		) {
			return 322;
		}
		if (notchPanelMode === "status") return 36;
		if (isMusicMode && isOpen) {
			const hasProgressBar = (mediaInfo.duration_ms ?? 0) > 0;
			let h = mediaLayout === "compact" ? (hasProgressBar ? 132 : 116) : 120;
			if (mediaLayout === "compact") {
				if (compactVolumeExpanded) h += 36;
			}
			return h;
		}
		return 36;
	};

	const isCalendarMode = notchPanelMode === "calendar";
	// Arrows switch between the two tool panels; wheel/swipe can also open one
	// directly from the collapsed pill or a live activity.
	const showPanelArrows =
		isOpen && asNotchPanel(notchPanelMode) !== null && NOTCH_PANELS.filter(panelAvailable).length > 1;

	// Close compact media player expansions when notch is unhovered or mode changes
	useEffect(() => {
		if (mediaLayout === "compact") {
			setCompactVolumeExpanded(false);
		}
	}, [isHovered, mediaLayout, notchPanelMode]);

	// The pill's target geometry: the animation springs toward it, and the
	// window region below is cut from it, so the region is already at the
	// final size while the pill animates.
	const showFixedWings =
		notchEnabled &&
		notchMode === "fixed" &&
		notchFixedWings &&
		isVisible &&
		!isHidden &&
		isReady;
	showFixedWingsRef.current = showFixedWings;

	const isRightCommandCenter =
		showFixedWings &&
		isOpen &&
		(notchPanelMode === "command-center" ||
			notchPanelMode === "wifi" ||
			notchPanelMode === "bluetooth" ||
			notchPanelMode === "notifications");
	const holdRightAnchor = isRightCommandCenter || rightCcClosing;

	const effectiveNotchAnchorPos: "left" | "center" | "right" = holdRightAnchor
		? "right"
		: showFixedWings
			? "center"
			: notchPosition;

	const pillTargetY = !isReady
		? -14
		: !notchEnabled
			? -150
			: isVisible
				? isHidden
					? -100
					: holdRightAnchor
						? 35
						: showFixedWings
							? 0
							: notchFloating && isImpacted
								? NOTCH_FLOAT_GAP
								: 0
				: -150;
	const showNotchNav =
		notchEnabled &&
		isOpen &&
		!isRightCommandCenter &&
		notchNavPosition !== "off" &&
		!showAthanBanner &&
		!showClipboardPulse &&
		!showMeetingBar &&
		notchPanelMode !== "voice" &&
		notchPanelMode !== "translator" &&
		notchPanelMode !== "converter" &&
		notchPanelMode !== "screen-recorder" &&
		notchPanelMode !== "meeting-ai" &&
		notchPanelMode !== "palette" &&
		!(isMusicMode && !isCalendarMode);

	const isIntegratedNav = showNotchNav && notchNavPosition === "integrated";

	const pillTargetWidth = !isReady
		? 34
		: (isExpanded && isVisible && !isHidden) || showAthanBanner
			? getDynamicWidth() + (isIntegratedNav ? 36 : 0)
			: isImpacted
				? 39.1
				: 30.6;
	const navItems = useMemo<NotchNavItem[]>(() => {
		const list: NotchNavItem[] = [];
		if (!showFixedWings) list.push({ id: "command-center", label: nu.navHome });
		if (settingsCalendarEnabled) list.push({ id: "calendar", label: nu.navCalendar });
		if (settingsPrayerEnabled) list.push({ id: "prayer", label: nu.navPrayer });
		if (tasksConfig.enabled) list.push({ id: "tasks", label: nu.navTasks });
		if (aiChatConfig.enabled) list.push({ id: "ai-chat", label: nu.navAi });
		if (settingsAutomationsEnabled) {
			list.push({ id: "automations", label: t.automationsPanel.title });
		}
		if (settingsClipboardEnabled) list.push({ id: "clipboard", label: nu.navClipboard });
		if (settingsVortexEnabled) list.push({ id: "vortex", label: nu.navVortex });
		list.push({ id: "shelf", label: nu.navShare });
		return list;
	}, [
		showFixedWings,
		settingsCalendarEnabled,
		settingsPrayerEnabled,
		tasksConfig.enabled,
		aiChatConfig.enabled,
		settingsClipboardEnabled,
		settingsVortexEnabled,
		nu.navHome,
		nu.navCalendar,
		nu.navPrayer,
		nu.navTasks,
		nu.navAi,
		nu.navClipboard,
		nu.navVortex,
		nu.navShare
	]);

	const handleNavSelect = useCallback((panel: NotchNavTabId) => {
		setNotchPanelMode(panel);
		const remembered = asNotchPanel(panel);
		if (remembered !== null) {
			rememberPanel(remembered);
		}
		setIsOpen(true);
	}, []);

	const pillTargetHeight = !isReady
		? 34
		: rightCcClosing && !isOpen
			? 0
			: Math.max(36, getDynamicHeight() + (isIntegratedNav ? 30 : 0) - (isRightCommandCenter ? 36 : 0));
	const pillBottomRadius =
		isCalendarMode ||
		notchPanelMode === "prayer" ||
		notchPanelMode === "tasks" ||
		notchPanelMode === "ai-chat" ||
		notchPanelMode === "automations" ||
		notchPanelMode === "clipboard" ||
		notchPanelMode === "vortex" ||
		notchPanelMode === "shelf" ||
		notchPanelMode === "translator" ||
		notchPanelMode === "palette" ||
		(showAthanBanner && isOpen)
			? 18
			: notchPanelMode === "converter" || notchPanelMode === "voice" || showNotificationBanner
				? 16
				: 18;
	targetBoxRef.current = {
		width: pillTargetWidth,
		height: pillTargetHeight,
		y: pillTargetY,
		visible: notchEnabled && isVisible && !isHidden
	};
	// Shadow and the edge flares beside the pill.
	pillTargetRef.current = notchPillBox(
		window.innerWidth,
		scale,
		pillTargetY,
		pillTargetWidth,
		pillTargetHeight,
		24,
		effectiveNotchAnchorPos,
		NOTCH_EDGE_INSET
	);

	// Clip the notch window to what it draws (see window_region.rs): outside
	// these rectangles the window takes no clicks, whatever its click-through
	// state. Syncs whenever target geometry or floating chrome changes.
	useEffect(() => {
		if (windowLabel) reportNotchRect.current();
	}, [
		windowLabel,
		notchEnabled,
		showFixedWings,
		notchWingActiveApp,
		notchWingWindowControls,
		notchWingStatus,
		isReady,
		isVisible,
		isHidden,
		isExpanded,
		isImpacted,
		isHovered,
		isOpen,
		notchPanelMode,
		notchPosition,
		pillTargetY,
		pillTargetWidth,
		pillTargetHeight,
		scale,
		notchFloating,
		settingsCornersEnabled,
		statusTooltip?.id,
		mediaInfo.has_media,
		shelfItems.length,
		vortex.downloading,
		vortex.paused,
		showAthanBanner,
		showNotificationBanner,
		winNotifications.activeBanner?.id,
		winNotifications.activeBanner?.actions.length,
		notchTranslation?.id,
		notchTranslation?.status,
		notchTranslation?.text,
		notchConverterToast?.id,
		notchConverterToast?.status
	]);

	const renderShelfBubble = (clustered: boolean) =>
		notchEnabled && showShelfBubble ? (
			<motion.button
				key="shelf-bubble"
				ref={shelfBubbleRef}
				type="button"
				className={`activity-bubble shelf-bubble ${isHovered ? "expanded" : ""} ${notchFloating ? "is-floating" : ""} ${lanDropSession ? "is-landrop-live" : ""}`}
				aria-label={nu.shelfBubbleAria(shelfItems.length)}
				style={clustered ? undefined : { right: "100%", marginRight: 8 }}
				initial={
					clustered
						? { opacity: 0, scale: 0.4, x: notchPosition === "left" ? -16 : 16 }
						: { opacity: 0, scale: 0.4, x: 28 }
				}
				animate={{ opacity: 1, scale: 1, x: 0 }}
				exit={
					clustered
						? { opacity: 0, scale: 0.4, x: notchPosition === "left" ? -16 : 16 }
						: { opacity: 0, scale: 0.4, x: 28 }
				}
				transition={{
					type: "spring",
					stiffness: 400,
					damping: 31,
					opacity: { duration: 0.15 }
				}}
				onAnimationComplete={() => reportNotchRect.current()}
				onMouseEnter={() => {
					cancelClockHover();
					setIsHovered(false);
				}}
				onClick={(e) => {
					e.stopPropagation();
					setIsHovered(true);
					openNotch("shelf");
				}}
			>
				{(lanDropSession || onlineShareResult?.is_live_tunnel) && (
					<span className="shelf-bubble-live-dot" aria-hidden="true" />
				)}
				{shelfItems.length > 0 ? (
					<>
						<Inbox size={notchFloating ? 13 : 12} strokeWidth={2.4} />
						<span>{shelfItems.length}</span>
					</>
				) : (
					<QrCode size={notchFloating ? 13 : 12} strokeWidth={2.2} />
				)}
			</motion.button>
		) : null;

	const renderVortexBubble = (clustered: boolean) =>
		notchEnabled && showVortexBubble ? (
			<motion.button
				key="vortex-bubble"
				type="button"
				className={`activity-bubble vortex-bubble ${isHovered ? "expanded" : ""} ${notchFloating ? "is-floating" : ""}`}
				aria-label={nu.navVortex}
				style={clustered ? undefined : { left: "100%", marginLeft: 8 }}
				initial={
					clustered
						? { opacity: 0, scale: 0.4, x: notchPosition === "left" ? -16 : 16 }
						: { opacity: 0, scale: 0.4, x: -28 }
				}
				animate={{ opacity: 1, scale: 1, x: 0 }}
				exit={
					clustered
						? { opacity: 0, scale: 0.4, x: notchPosition === "left" ? -16 : 16 }
						: { opacity: 0, scale: 0.4, x: -28 }
				}
				transition={{
					type: "spring",
					stiffness: 400,
					damping: 31,
					opacity: { duration: 0.15 }
				}}
				onAnimationComplete={() => reportNotchRect.current()}
				onMouseEnter={() => {
					cancelClockHover();
					setIsHovered(false);
				}}
				onClick={(e) => {
					e.stopPropagation();
					setIsHovered(true);
					openNotch("vortex");
				}}
			>
				<Download size={notchFloating ? 13 : 12} strokeWidth={2.2} />
				<span>{Math.round(vortex.progress?.percent ?? 0)}%</span>
			</motion.button>
		) : null;

	const renderMusicBubble = (clustered: boolean) =>
		notchEnabled && showMusicBubble ? (
			<motion.button
				key="music-bubble"
				ref={musicBubbleRef}
				type="button"
				className={`activity-bubble ${isHovered ? "expanded" : ""} ${notchFloating ? "is-floating" : ""}`}
				aria-label={nu.musicBubbleAria(mediaInfo.title)}
				style={clustered ? undefined : { left: "100%", marginLeft: 8 }}
				initial={
					clustered
						? { opacity: 0, scale: 0.4, x: notchPosition === "left" ? -16 : 16 }
						: { opacity: 0, scale: 0.4, x: -28 }
				}
				animate={{ opacity: 1, scale: 1, x: 0 }}
				exit={
					clustered
						? { opacity: 0, scale: 0.4, x: notchPosition === "left" ? -16 : 16 }
						: { opacity: 0, scale: 0.4, x: -28 }
				}
				transition={{
					type: "spring",
					stiffness: 400,
					damping: 31,
					opacity: { duration: 0.15 }
				}}
				onAnimationComplete={() => reportNotchRect.current()}
				onMouseEnter={() => {
					cancelClockHover();
					setIsHovered(false);
				}}
				onClick={(e) => {
					e.stopPropagation();
					setIsHovered(true);
					openNotch("music");
				}}
			>
				{settingsAlbumArtEnabled && albumArtUrl ? (
					<img src={albumArtUrl} alt="" draggable={false} />
				) : (
					<Music size={14} strokeWidth={2.2} />
				)}
			</motion.button>
		) : null;

	return (
		<div className="screen" style={{ overflow: "hidden" }}>
			{/* Screen Corners (Top) */}
			<AnimatePresence>
				{isVisible && settingsCornersEnabled && (
					<>
						<motion.div
							className="screen-corner top-left"
							initial={{ opacity: 0 }}
							animate={{ opacity: 1, filter: "blur(0px)" }}
							exit={{ opacity: 0, filter: "blur(10px)" }}
						/>
						<motion.div
							className="screen-corner top-right"
							initial={{ opacity: 0 }}
							animate={{ opacity: 1, filter: "blur(0px)" }}
							exit={{ opacity: 0, filter: "blur(10px)" }}
						/>
					</>
				)}
			</AnimatePresence>

			<div
				style={{
					zoom: scale,
					width: "100%",
					display: "flex",
					position: "relative"
				}}
			>
				{showFixedWings && (
					<NotchFixedWings
						notchPosition={notchPosition}
						showActiveApp={notchWingActiveApp}
						showWindowControls={notchWingWindowControls}
						showStatus={notchWingStatus}
						statusContent={
							notchWingStatus
								? [...statusWidgets.left, ...statusWidgets.right]
										.map(renderStatusWidget)
										.filter(Boolean)
								: null
						}
						showCenterClock={!isOpen || holdRightAnchor}
						centerClockText={time}
						onOpenCenter={() => {
							if (isOpen && !isRightCommandCenter) {
								setIsOpen(false);
							} else {
								if (rightCcCloseTimerRef.current) {
									window.clearTimeout(rightCcCloseTimerRef.current);
									rightCcCloseTimerRef.current = null;
								}
								setRightCcClosing(false);
								openNotch(openingPanel());
							}
						}}
						onToggleRightControls={() => {
							if (isRightCommandCenter) {
								startRightCcClose();
								setIsOpen(false);
								setNotchPanelMode(restingModeRef.current);
							} else {
								if (rightCcCloseTimerRef.current) {
									window.clearTimeout(rightCcCloseTimerRef.current);
									rightCcCloseTimerRef.current = null;
								}
								setRightCcClosing(false);
								setNotchPanelMode("command-center");
								setIsOpen(true);
							}
						}}
						isRightControlsOpen={isRightCommandCenter}
						wifiEnabled={true}
						bluetoothEnabled={bluetoothEnabled}
						controlsAriaLabel={nu.navHome}
						labels={{
							pinTitle: t.notch.wingPinTitle,
							unpinTitle: t.notch.wingUnpinTitle,
							snapLeft: t.notch.wingSnapLeft,
							snapRight: t.notch.wingSnapRight
						}}
						onMouseEnter={() => setIsNotchHovered(true)}
						onMouseLeave={() => setIsNotchHovered(false)}
					/>
				)}
				<div
					className="notch-anchor"
					style={{
						marginLeft: effectiveNotchAnchorPos === "left" ? NOTCH_EDGE_INSET : "auto",
						marginRight: effectiveNotchAnchorPos === "right" ? 12 : "auto"
					}}
				>
				<motion.div
					ref={notchRef}
					className={`helium-notch ${isHovered ? "expanded" : ""} ${isImpacted ? "is-impacted" : ""} ${isDragHovering ? "drag-hover" : ""} ${showFixedWings ? "is-topbar-merged" : ""} ${holdRightAnchor ? "is-right-cc" : ""} ${isOpen ? "is-open" : ""} ${showNotchNav && notchNavPosition === "integrated" ? "has-integrated-nav" : ""} ${notchPanelMode === "translator" && notchTranslation ? "is-translator" : ""} ${notchPanelMode === "converter" && notchConverterToast ? `is-converter is-converter-${notchConverterToast.status}` : ""} ${showNotificationBanner ? "is-notification-banner" : ""} ${notchLook.clear ? "is-clear" : ""}`}
					onMouseEnter={() => {
						if (!notchEnabled || (notchMode === "work" && isHidden)) return;
						setIsNotchHovered(true);
					}}
					onMouseLeave={() => setIsNotchHovered(false)}
					onWheel={handleWheel}
					initial={{
						y: -14,
						width: 30.6,
						height: 44.2,
						borderTopLeftRadius: 18,
						borderTopRightRadius: 18,
						borderBottomLeftRadius: 18,
						borderBottomRightRadius: 18,
						scaleX: 1,
						scaleY: 1,
						opacity: 0
					}}
					animate={{
						y: pillTargetY,
						width: pillTargetWidth,
						height: pillTargetHeight,
						opacity: notchEnabled && isVisible && !rightCcClosing && (!showFixedWings || isOpen) ? 1 : 0,
						scaleX: 1,
						scaleY: 1,
						borderTopLeftRadius: (isImpacted && !notchFloating) || showFixedWings ? 0 : pillBottomRadius,
						borderTopRightRadius: (isImpacted && !notchFloating) || showFixedWings ? 0 : pillBottomRadius,
						borderBottomLeftRadius: pillBottomRadius,
						borderBottomRightRadius: pillBottomRadius,
						filter: notchEnabled && isVisible && !rightCcClosing && (!showFixedWings || isOpen) ? "blur(0px)" : "blur(8px)",
						pointerEvents: notchEnabled && isVisible && !rightCcClosing && (!showFixedWings || isOpen) ? "auto" : "none"
					}}
					onClick={(e) => {
						e.stopPropagation();
						if (!notchEnabled) return;
						if (showAthanBanner) {
							if (!isOpen) setIsOpen(true);
							return;
						}
						if (!isOpen) openNotch(openingPanel());
					}}
					onHoverStart={() => {
						releaseDeferredRef.current = false;
						if (isOpenRef.current || notchPanelModeRef.current !== "status") {
							setIsHovered(true);
						}
						// Hovering the shelf cancels its post-drop auto-close.
						if (notchPanelMode === "shelf") clearShelfCollapse();
					}}
					onHoverEnd={() => {
						cancelClockHover();
						if (!isOpenRef.current && notchPanelModeRef.current === "status") {
							setIsHovered(false);
						}
						if (!isEdgeHoveredRef.current) releaseNotchHover();
					}}
					style={{ originY: 0 }}
					transition={{
						width: { type: "spring", stiffness: 400, damping: 31 },
						height: { type: "spring", stiffness: 450, damping: 29 },
						y: { type: "spring", stiffness: 550, damping: 45, mass: 0.8, restDelta: 0.001 },
						opacity: { duration: 0.2 },
						borderTopLeftRadius: { type: "spring", stiffness: 1000, damping: 40 },
						borderTopRightRadius: { type: "spring", stiffness: 1000, damping: 40 },
						borderBottomLeftRadius: { type: "spring", stiffness: 1000, damping: 40 },
						borderBottomRightRadius: { type: "spring", stiffness: 1000, damping: 40 },
						default: { type: "spring", stiffness: 500, damping: 30, mass: 1 }
					}}
				>
					<EdgeSurface edge="top" flares={isImpacted && !notchFloating && !showFixedWings} />
					<AnimatePresence>
						{isMusicMode && settingsAmbienceEnabled && albumArtUrl && isOpen && !isCalendarMode && (
							<motion.div
								className="notch-ambient-glow"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.15 }}
							>
								<AnimatePresence mode="wait">
									<motion.img
										key={albumArtUrl}
										src={albumArtUrl}
										alt=""
										draggable={false}
										initial={{ opacity: 0, scale: 1.1 }}
										animate={{ opacity: 1, scale: 1.8 }}
										exit={{ opacity: 0 }}
										transition={{ duration: 0.3 }}
									/>
								</AnimatePresence>
							</motion.div>
						)}
					</AnimatePresence>
					<AnimatePresence mode="wait">
						{isExpanded && (
							<motion.div
								key="helium-content"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.1 }}
								style={{
									width: "100%",
									height: "100%",
									display: "flex",
									flexDirection: "column",
									alignItems: "center",
									position: "relative",
									borderRadius: "inherit"
								}}
							>
								{/* Athan Dynamic Island Alert Banner */}
								<AnimatePresence>
									{showAthanBanner && (
										<motion.div
											key="athan-notch-banner"
											className={`athan-banner-wrapper ${isOpen ? "is-expanded" : "is-collapsed"}`}
											initial={{ opacity: 0, scale: 0.96 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
											transition={{ type: "spring", stiffness: 450, damping: 32 }}
										>
											<AthanNotchBanner
												isExpanded={isOpen}
												onExpand={() => setIsOpen(true)}
												prayerKey={prayerTimes.athanPrayerKey || prayerTimes.activePrayer || "Asr"}
												prayerNameAr={prayerTimes.athanPrayerName || "الصلاة"}
												variant={prayerTimes.athanVariant}
												formattedTime={
													prayerTimes.timings
														? formatPrayerTime(
																prayerTimes.timings[
																	prayerTimes.athanPrayerKey || prayerTimes.activePrayer || "Asr"
																],
																timeFormat24h,
																prayerTimes.timeOffset
														  )
														: "--:--"
												}
												isPlaying={prayerTimes.isPlayingAthan}
												onStopAthan={prayerTimes.stopAthan}
												onClose={() => {
													prayerTimes.stopAthan();
													prayerTimes.setAthanBannerVisible(false);
													setIsOpen(false);
												}}
											/>
										</motion.div>
									)}
								</AnimatePresence>

								<AnimatePresence>
									{showClipboardPulse && clipboardPulse && (
										<motion.div
											key="context-pulse-bar"
											className="context-notch-wrapper"
											dir={dir}
											initial={{ opacity: 0, scale: 0.96 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
											transition={{ type: "spring", stiffness: 460, damping: 32 }}
										>
											<ContextClipboardPulseBar
												pulse={clipboardPulse}
												ocrBusy={ocrBusy}
												onTranslate={handlePulseTranslate}
												onOcr={handlePulseOcr}
												onConvert={handlePulseConvert}
												onSummarize={handlePulseSummarize}
												onSaveShelf={handlePulseSaveShelf}
												onDownloadVideo={() => {
													const u = clipboardPulse.text;
													setClipboardPulse(null);
													if (u) void vortex.startDownload(u, undefined, "video");
												}}
												onDownloadAudio={() => {
													const u = clipboardPulse.text;
													setClipboardPulse(null);
													if (u) void vortex.startDownload(u, undefined, "audio");
												}}
												onDownloadOptions={() => {
													const u = clipboardPulse.text;
													setClipboardPulse(null);
													if (u) {
														setIsOpen(true);
														setNotchPanelMode("vortex");
														void vortex.probe(u);
													}
												}}
												onDismiss={() => setClipboardPulse(null)}
												labels={{
													translate: nu.contextTranslate,
													ocr: nu.contextOcr,
													convert: nu.contextConvert,
													summarizeAi: nu.contextSummarizeAi,
													saveShelf: nu.contextSaveShelf,
													downloadVideo: nu.contextDownloadVideo,
													downloadAudio: nu.contextDownloadAudio,
													downloadOptions: nu.contextDownloadOptions
												}}
											/>
										</motion.div>
									)}
									{showMeetingBar && meetingState && (
										<motion.div
											key="context-meeting-bar"
											className="context-notch-wrapper"
											dir={dir}
											initial={{ opacity: 0, scale: 0.96 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }}
											transition={{ type: "spring", stiffness: 460, damping: 32 }}
										>
											<ContextMeetingBar
												meeting={meetingState}
												recording={meetingRecording}
												liveCaption={meetingLiveCaption}
												screenRecording={screenRecordStatus.recording}
												screenRecordElapsedMs={screenRecordStatus.elapsed_ms}
												onToggleMute={handleToggleMeetingMute}
												onToggleRecord={handleToggleMeetingRecord}
												onOpenLiveNote={handleOpenLiveNote}
												onToggleScreenRecord={handleToggleScreenRecord}
												labels={{
													mute: nu.contextMeetingMute,
													unmute: nu.contextMeetingUnmute,
													record: nu.contextMeetingRecord,
													stopRecord: nu.contextMeetingStopRecord,
													listening:
														lang === "ar" ? "جاري الاستماع..." : "Listening...",
													screenRecord:
														lang === "ar" ? "تسجيل الشاشة" : "Screen Record",
													stopScreenRecord:
														lang === "ar" ? "فتح مسجل الشاشة" : "Open Screen Recorder"
												}}
											/>
										</motion.div>
									)}
								</AnimatePresence>

								{/* Faster Waiting Transition Area */}
								<AnimatePresence mode="wait">
									{!showAthanBanner &&
										!showClipboardPulse &&
										!showMeetingBar &&
										notchPanelMode !== "voice" && (
										isOpen && isMusicMode && !isCalendarMode ? (
											<motion.div
											key="expanded-music"
											className="expanded-music-container"
											initial={{ opacity: 0, scale: 0.98 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
											transition={{ type: "spring", stiffness: 500, damping: 30 }}
										>
											{mediaLayout === "compact" ? (
												<CompactMediaPlayer
													mediaInfo={mediaInfo}
													albumArtUrl={albumArtUrl}
													albumArtKey={albumArtKey}
													isPlaying={isPlaying}
													volume={displayVolume}
													volumeExpanded={compactVolumeExpanded}
													onVolumeExpandedChange={setCompactVolumeExpanded}
													onTogglePlayPause={togglePlayPause}
													onVolumeChange={handleVolumeChange}
													prevFront={prevFront}
													prevBack={prevBack}
													nextFront={nextFront}
													nextBack={nextBack}
													onAnimatePrev={animatePrev}
													onAnimateNext={animateNext}
													onLayoutChange={(layout) => {
														setMediaLayout(layout);
														localStorage.setItem("helium-media-layout", layout);
														invoke("save_setting", {
															key: "helium-media-layout",
															value: layout
														}).catch(console.error);
														window.dispatchEvent(
															new CustomEvent("settings-changed", {
																detail: { key: "media-layout", value: layout }
															})
														);
													}}
												/>
											) : (
												<div className="compact-premium-layout">
													<div className="album-art-section">
														<motion.div
															className="premium-album-art"
															whileHover={{ scale: 1.05 }}
															whileTap={{ scale: 0.95 }}
															onClick={(e) => {
																e.stopPropagation();
																setMediaLayout("compact");
																localStorage.setItem("helium-media-layout", "compact");
																invoke("save_setting", {
																	key: "helium-media-layout",
																	value: "compact"
																}).catch(console.error);
																window.dispatchEvent(
																	new CustomEvent("settings-changed", {
																		detail: { key: "media-layout", value: "compact" }
																	})
																);
															}}
															style={{ cursor: "pointer" }}
														>
															<AnimatePresence mode="wait" initial={false}>
																{albumArtUrl ? (
																	<motion.img
																		key={`art-${albumArtKey}`}
																		src={albumArtUrl}
																		alt="Art"
																		initial={{ rotateY: 90, opacity: 0 }}
																		animate={{ rotateY: 0, opacity: 1 }}
																		exit={{ rotateY: -90, opacity: 0 }}
																		transition={{ duration: 0.3, ease: "easeInOut" }}
																		style={{ width: "100%", height: "100%", objectFit: "cover" }}
																	/>
																) : (
																	<motion.div
																		key="placeholder"
																		className="art-placeholder-mini"
																		initial={{ rotateY: 90, opacity: 0 }}
																		animate={{ rotateY: 0, opacity: 1 }}
																		exit={{ rotateY: -90, opacity: 0 }}
																		transition={{ duration: 0.3, ease: "easeInOut" }}
																	>
																		<MusicNoteIcon size={32} className="music-placeholder-svg" />
																	</motion.div>
																)}
															</AnimatePresence>
														</motion.div>
													</div>

													<div className="metadata-controls-section-middle">
														<div className="track-header-row">
															<div className="track-info-middle">
																<TitleMarquee title={mediaInfo.title} />
																<span className="premium-artist">{mediaInfo.artist}</span>
															</div>
															<div className="header-visualizer-wrap">
																<div className="header-visualizer">
																	<Visualizer isPlaying={isPlaying} bars={5} height={18} />
																</div>
																<motion.button
																	className="classic-audio-output-btn"
																	onClick={(e) => {
																		e.stopPropagation();
																		invoke("open_sound_settings").catch(() => {});
																	}}
																	whileTap={{ scale: 0.9 }}
																	title={nu.audioOutput}
																>
																	<HeadphonesIcon size={20} style={{ opacity: 0.5 }} />
																</motion.button>
															</div>
														</div>

														<div className="controls-row-sleek">
															<motion.button
																className="sleek-btn previous-btn"
																onClick={(e) => {
																	e.stopPropagation();
																	animatePrev();
																}}
																whileHover={{ scale: 1.2 }}
																whileTap={{ scale: 0.9 }}
																transition={{ type: "spring", stiffness: 400, damping: 25 }}
															>
																<div
																	style={{
																		position: "relative",
																		width: 32,
																		height: 16,
																		overflow: "hidden"
																	}}
																>
																	<motion.div
																		animate={prevBack}
																		style={{
																			position: "absolute",
																			inset: 0,
																			display: "flex",
																			alignItems: "center",
																			justifyContent: "center"
																		}}
																	>
																		<SkipBackIcon size={32} />
																	</motion.div>
																	<motion.div
																		animate={prevFront}
																		style={{
																			position: "absolute",
																			inset: 0,
																			display: "flex",
																			alignItems: "center",
																			justifyContent: "center"
																		}}
																	>
																		<SkipBackIcon size={32} />
																	</motion.div>
																</div>
															</motion.button>

															<motion.button
																className="sleek-btn play-pause-btn-floating"
																onClick={(e) => {
																	e.stopPropagation();
																	togglePlayPause();
																}}
																whileHover={{ scale: 1.2 }}
																whileTap={{ scale: 0.95 }}
																transition={{ type: "spring", stiffness: 400, damping: 25 }}
															>
																<AnimatePresence mode="wait" initial={false}>
																	<motion.div
																		key={isPlaying ? "pause" : "play"}
																		initial={{ opacity: 0, scale: 0.8 }}
																		animate={{ opacity: 1, scale: 1 }}
																		exit={{ opacity: 0, scale: 0.8 }}
																		transition={{ duration: 0.15 }}
																		style={{
																			display: "flex",
																			alignItems: "center",
																			justifyContent: "center"
																		}}
																	>
																		{isPlaying ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
																	</motion.div>
																</AnimatePresence>
															</motion.button>

															<motion.button
																className="sleek-btn next-btn"
																onClick={(e) => {
																	e.stopPropagation();
																	animateNext();
																}}
																whileHover={{ scale: 1.2 }}
																whileTap={{ scale: 0.9 }}
																transition={{ type: "spring", stiffness: 400, damping: 25 }}
															>
																<div
																	style={{
																		position: "relative",
																		width: 32,
																		height: 16,
																		overflow: "hidden"
																	}}
																>
																	<motion.div
																		animate={nextBack}
																		style={{
																			position: "absolute",
																			inset: 0,
																			display: "flex",
																			alignItems: "center",
																			justifyContent: "center"
																		}}
																	>
																		<SkipForwardIcon size={32} />
																	</motion.div>
																	<motion.div
																		animate={nextFront}
																		style={{
																			position: "absolute",
																			inset: 0,
																			display: "flex",
																			alignItems: "center",
																			justifyContent: "center"
																		}}
																	>
																		<SkipForwardIcon size={32} />
																	</motion.div>
																</div>
															</motion.button>
														</div>

														<div className="volume-slider-container">
															<VolumeLowIcon size={12} style={{ opacity: 0.5 }} />
															<div className="slider-track-premium">
																<input
																	type="range"
																	min="0"
																	max="1"
																	step="0.01"
																	value={displayVolume}
																	onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
																	onPointerDown={(e) => e.stopPropagation()}
																	onClick={(e) => e.stopPropagation()}
																	className="premium-slider"
																/>
																<div
																	className="slider-progress-fill"
																	style={{ width: `${displayVolume * 100}%` }}
																/>
															</div>
															<VolumeHighIcon size={14} style={{ opacity: 0.5 }} />
														</div>
													</div>
												</div>
											)}
										</motion.div>
									) : (
										<motion.div
											key="standard-view-group"
											initial={{ opacity: 0, y: -5 }}
											animate={{ opacity: 1, y: 0 }}
											exit={{ opacity: 0, y: 5, transition: { duration: 0.1 } }}
											transition={{ duration: 0.2 }}
											style={{ width: "100%" }}
										>
											<div className="main-row">
												<AnimatePresence mode="wait">
													{(showPowerPulse || showLowBatteryPulse || showUpdatePulse) &&
													!isHovered &&
													notchMode !== "peek" ? (
														showUpdatePulse ? (
															<motion.div
																key="update-pulse-view"
																initial={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
																animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
																exit={{ opacity: 0, scale: 1.05, filter: "blur(4px)" }}
																className="power-pulse-content"
															>
																<GreenDownArrowIcon />
																<span className="label" style={{ color: "#32D74B" }}>
																	{nu.updateAvailable}
																</span>
															</motion.div>
														) : (
															<motion.div
																key="pulse-view"
																initial={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
																animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
																exit={{ opacity: 0, scale: 1.05, filter: "blur(4px)" }}
																className="power-pulse-content"
															>
																{updateAvailable && <GreenDownArrowIcon />}
																<BatteryIcon
																	charging={isCharging}
																	level={batteryLevel}
																	threshold={lowBatteryThreshold}
																/>
																<span
																	className="label"
																	style={{ color: showLowBatteryPulse ? "#FF453A" : "inherit" }}
																>
																	{showLowBatteryPulse
																		? nu.lowBattery
																		: isCharging
																			? nu.charging
																			: nu.onBattery}{" "}
																	• {batteryLevel}%
																</span>
															</motion.div>
														)
													) : (
														<motion.div
															key="standard-view"
															className="main-row-inner"
															initial={{ opacity: 0 }}
															animate={{ opacity: 1 }}
															exit={{ opacity: 0 }}
														>
															{/* Left: music on hover while a paused session remains, otherwise status widgets */}
															<div className="side-content left">
																{showCompactMusicIcons && settingsVisualizerEnabled ? (
																	<AnimatePresence>
																		{settingsVisualizerEnabled && (
																			<motion.div
																				key="visualizer"
																				initial={{ scale: 0.8, opacity: 0 }}
																				animate={{ scale: 1, opacity: 1 }}
																				exit={{ scale: 0.8, opacity: 0 }}
																			>
																				<Visualizer isPlaying={isPlaying} />
																			</motion.div>
																		)}
																	</AnimatePresence>
																) : !showCompactMusicIcons && (isHovered || isOpen) && !(showFixedWings && notchWingStatus) && statusWidgets.left.length > 0 ? (
																	<motion.div
																		key="left-widgets"
																		ref={leftWidgetsRef}
																		className="passive-features-group"
																		initial={{ opacity: 0 }}
																		animate={{ opacity: 1 }}
																		exit={{ opacity: 0 }}
																		transition={{ duration: 0.2 }}
																	>
																		{statusWidgets.left.map(renderStatusWidget)}
																	</motion.div>
																) : null}
															</div>

															{/* Center - Time (always visible) */}
															<div className="time-center" ref={timeCenterRef}>
																<AnimatePresence>
																	{showPanelArrows && (
																		<motion.button
																			key="panel-prev"
																			type="button"
																			className="panel-arrow prev"
																			aria-label="Previous panel"
																			initial={{ opacity: 0, x: 4 }}
																			animate={{ opacity: 1, x: 0 }}
																			exit={{ opacity: 0, x: 4 }}
																			transition={{ duration: 0.15 }}
																			onClick={(e) => {
																				e.stopPropagation();
																				cyclePanel(-1);
																			}}
																		>
																			<ChevronLeft size={12} strokeWidth={2.5} />
																		</motion.button>
																	)}
																</AnimatePresence>
																<div
																	className="time-flip-container"
																	onClick={toggleCalendarMode}
																	onMouseEnter={() => {
																		releaseDeferredRef.current = false;
																		cancelClockHover();
																		if (isHovered) return;
																		clockHoverTimerRef.current = window.setTimeout(() => {
																			clockHoverTimerRef.current = null;
																			setIsHovered(true);
																		}, 220);
																	}}
																	onMouseLeave={cancelClockHover}
																>
																	<AnimatePresence initial={false}>
																		{timerSeconds > 0 || isTimerFinished ? (
																			<motion.span
																				key="timer"
																				className={`time compact-timer ${isTimerFinished ? "timer-finished" : ""}`}
																				initial={{ rotateX: -90, opacity: 0 }}
																				animate={{ rotateX: 0, opacity: 1 }}
																				exit={{ rotateX: 90, opacity: 0 }}
																				transition={{ type: "spring", stiffness: 600, damping: 30 }}
																			>
																				{isTimerFinished && (
																					<BellRing
																						size={13}
																						strokeWidth={2.5}
																						className="timer-bell"
																					/>
																				)}
																				{formatTimerTime(timerSeconds)}
																			</motion.span>
																		) : (
																			<motion.span
																				key="clock"
																				className="time"
																				initial={{ rotateX: -90, opacity: 0 }}
																				animate={{ rotateX: 0, opacity: 1 }}
																				exit={{ rotateX: 90, opacity: 0 }}
																				transition={{ type: "spring", stiffness: 600, damping: 30 }}
																			>
																				{time}
																			</motion.span>
																		)}
																	</AnimatePresence>
																</div>
																<AnimatePresence>
																	{showPanelArrows && (
																		<motion.button
																			key="panel-next"
																			type="button"
																			className="panel-arrow next"
																			aria-label="Next panel"
																			initial={{ opacity: 0, x: -4 }}
																			animate={{ opacity: 1, x: 0 }}
																			exit={{ opacity: 0, x: -4 }}
																			transition={{ duration: 0.15 }}
																			onClick={(e) => {
																				e.stopPropagation();
																				cyclePanel(1);
																			}}
																		>
																			<ChevronRight size={12} strokeWidth={2.5} />
																		</motion.button>
																	)}
																</AnimatePresence>
																{updateAvailable && showUpdateIndicator && (
																	<div className="update-dot" />
																)}
															</div>

															{/* Right: album art on a retained music session, otherwise status widgets */}
															<div className="side-content right">
																{showCompactMusicIcons && (settingsAlbumArtEnabled || showMusicOnStatusHover) ? (
																	<AnimatePresence mode="wait">
																		<motion.div
																			key="album-art"
																			className="album-art-glow-wrapper"
																			initial={{ opacity: 0, scale: 0.8 }}
																			animate={{ opacity: 1, scale: 1 }}
																			exit={{ opacity: 0, y: -20, scale: 0.8, filter: "blur(8px)" }}
																			transition={{ duration: 0.12 }}
																		>
																			{settingsAlbumArtEnabled && albumArtUrl && settingsCompactGlowEnabled && (
																				<img
																					src={albumArtUrl}
																					alt=""
																					className="album-art-glow-bg"
																					draggable={false}
																				/>
																			)}
																			<button
																				className={`album-art album-art-activity${!isPlaying ? " paused" : ""}`}
																				aria-label={nu.musicBubbleAria()}
																				onClick={(e) => {
																					e.stopPropagation();
																					openNotch("music");
																				}}
																				onContextMenu={(e) => {
																					e.preventDefault();
																					e.stopPropagation();
																					skipPrevious();
																				}}
																			>
																				<div className="album-art-inner">
																					<AnimatePresence mode="wait" initial={false}>
																						{settingsAlbumArtEnabled && albumArtUrl ? (
																							<motion.img
																								key={`compact-art-${albumArtKey}`}
																								src={albumArtUrl}
																								alt="Art"
																								draggable={false}
																								initial={{ rotateY: 90, opacity: 0 }}
																								animate={{ rotateY: 0, opacity: 1 }}
																								exit={{ rotateY: -90, opacity: 0 }}
																								transition={{ duration: 0.25, ease: "easeInOut" }}
																								style={{
																									width: "100%",
																									height: "100%",
																									objectFit: "cover"
																								}}
																							/>
																						) : (
																							<motion.div
																								key="compact-placeholder"
																								className="album-art-placeholder"
																								initial={{ rotateY: 90, opacity: 0 }}
																								animate={{ rotateY: 0, opacity: 1 }}
																								exit={{ rotateY: -90, opacity: 0 }}
																								transition={{ duration: 0.25, ease: "easeInOut" }}
																							>
																								<MusicNoteIcon className="music-placeholder-svg-small" />
																							</motion.div>
																						)}
																					</AnimatePresence>
																				</div>
																			</button>
																		</motion.div>
																	</AnimatePresence>
																) : !showCompactMusicIcons && (isHovered || isOpen) && !(showFixedWings && notchWingStatus) && statusWidgets.right.length > 0 ? (
																	<motion.div
																		key="right-widgets"
																		ref={rightWidgetsRef}
																		className="passive-features-group"
																		initial={{ opacity: 0 }}
																		animate={{ opacity: 1 }}
																		exit={{ opacity: 0 }}
																		transition={{ duration: 0.2 }}
																	>
																		{statusWidgets.right.map(renderStatusWidget)}
																	</motion.div>
																) : null}
															</div>
														</motion.div>
													)}
												</AnimatePresence>
											</div>
										</motion.div>
									))}
								</AnimatePresence>

								{/* Wi-Fi networks, opened from the controls panel's Wi-Fi tile */}
								<AnimatePresence>
									{!showAthanBanner && notchPanelMode === "wifi" && (
										<motion.div
											key="wifi-view"
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											<WifiPanel
												enabled={wifiEnabled}
												onToggle={toggleWifi}
												onBack={() => setNotchPanelMode("command-center")}
												onPinChange={setNotchPinned}
											/>
										</motion.div>
									)}
								</AnimatePresence>

								{/* Bluetooth devices, opened from the controls panel's Bluetooth tile */}
								<AnimatePresence>
									{!showAthanBanner && notchPanelMode === "bluetooth" && (
										<motion.div
											key="bluetooth-view"
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											<BluetoothPanel
												enabled={bluetoothEnabled}
												busy={bluetoothBusy}
												onToggle={toggleBluetooth}
												onBack={() => setNotchPanelMode("command-center")}
												onPinChange={setNotchPinned}
											/>
										</motion.div>
									)}
								</AnimatePresence>

								{/* Notifications Panel, opened from Command Center's Bell button */}
								<AnimatePresence>
									{!showAthanBanner && notchPanelMode === "notifications" && (
										<motion.div
											key="notifications-view"
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											<NotificationPanel
												onBack={() => setNotchPanelMode("command-center")}
												openSettingsWindow={openSettingsWindow}
												notificationsEnabled={notificationsEnabled}
												notificationsSilent={notificationsSilent}
												onToggleSilent={toggleNotificationsSilentSetting}
												notifications={winNotifications.notifications}
												onDismissNotification={winNotifications.dismissNotification}
												onClearAllNotifications={winNotifications.clearAllNotifications}
												onActivateNotification={winNotifications.activateNotification}
											/>
										</motion.div>
									)}
								</AnimatePresence>

								<AnimatePresence>
									{showNotificationBanner && winNotifications.activeBanner && (
										<NotchNotificationBanner
											key={`notif-slot-${winNotifications.activeBanner.id}`}
											item={winNotifications.activeBanner}
											durationMs={winNotifications.bannerDurationMs}
											remainingMs={winNotifications.bannerRemainingMs}
											isPaused={isHovered || isNotchHovered}
											onDismiss={winNotifications.dismissBanner}
											onActivate={winNotifications.activateNotification}
										/>
									)}

								</AnimatePresence>

								{/* Command Center Panel */}
								<AnimatePresence>
									{!showAthanBanner && notchPanelMode === "command-center" && (
										<NotchCommandCenterPanel
											dir={dir}
											wifiEnabled={wifiEnabled}
											wifiConnected={wifiConnected}
											wifiStatus={wifiStatus}
											toggleWifi={toggleWifi}
											handleWifiRightClick={handleWifiRightClick}
											dockMode={dockMode}
											onDockMode={chooseDockMode}
											bluetoothEnabled={bluetoothEnabled}
											bluetoothBusy={bluetoothBusy}
											btConnectedNames={btConnectedNames}
											toggleBluetooth={toggleBluetooth}
											handleBluetoothRightClick={handleBluetoothRightClick}
											notchMode={notchMode}
											onNotchMode={chooseNotchMode}
											hasNotifications={notificationsEnabled && winNotifications.notifications.length > 0}
											notificationsSilent={notificationsSilent}
											toggleNotificationsSilentSetting={toggleNotificationsSilentSetting}
											batteryDetails={batteryDetails}
											batterySaverEnabled={batterySaverEnabled}
											openBatterySaverSettings={openBatterySaverSettings}
											keepAwakeEnabled={keepAwakeEnabled}
											toggleKeepAwake={toggleKeepAwake}
											clipboardEnabled={settingsClipboardEnabled}
											openSettingsWindow={openSettingsWindow}
											setNotchPanelMode={setNotchPanelMode}
											displayVolume={displayVolume}
											handleVolumeChange={handleVolumeChange}
											currentBrightness={currentBrightness}
											handleBrightnessChange={handleBrightnessChange}
										/>
									)}

								</AnimatePresence>

								{/* Translator Card in Notch */}
								<AnimatePresence>
									{!showAthanBanner && notchPanelMode === "translator" && notchTranslation && (
										<NotchTranslatorCard
											notchTranslation={notchTranslation}
											notchTranslationCopied={notchTranslationCopied}
											setNotchTranslationCopied={setNotchTranslationCopied}
											notchTranslationRemainingPct={notchTranslationRemainingPct}
											dismissNotchTranslation={dismissNotchTranslation}
										/>
									)}

								</AnimatePresence>

								{/* Live Offline Voice-to-Text Bar */}
								<AnimatePresence>
									{!showAthanBanner && notchPanelMode === "voice" && voiceOpen && voiceState && (
										<motion.div
											key="voice-notch-view"
											initial={{ opacity: 0, scale: 0.92 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.12 } }}
											transition={{ type: "spring", stiffness: 460, damping: 32 }}
											style={{
												position: "absolute",
												inset: 0,
												display: "flex",
												alignItems: "center",
												justifyContent: "center",
												width: "100%",
												height: "100%"
											}}
										>
											<VoiceNotchBar
												state={voiceState}
												level={voiceLevel}
												onDismissError={() => {
													setVoiceState(null);
													setNotchPanelMode((prev) =>
														prev === "voice" ? restingModeRef.current : prev
													);
												}}
												onOpenNote={
													tasksConfig.enabled
														? (noteId) => {
																setVoiceState(null);
																setNewNoteId(noteId);
																setIsHovered(true);
																setIsOpen(true);
																setNotchPanelMode("tasks");
															}
														: undefined
												}
											/>
										</motion.div>
									)}
								</AnimatePresence>

								{/* Converter Completion / Failure Card in Notch */}
								<AnimatePresence>
									{!showAthanBanner && notchPanelMode === "converter" && notchConverterToast && (
										<NotchConverterCard
											dir={dir}
											notchConverterToast={notchConverterToast}
											dismissNotchConverterToast={dismissNotchConverterToast}
										/>
									)}

								</AnimatePresence>

								{/* Calendar & Timer Split View */}
								<AnimatePresence>
									{!showAthanBanner && settingsCalendarEnabled && isCalendarMode && (
										<NotchCalendarTimerPanel
											dir={dir}
											timerState={timerState}
											isEditingTimer={isEditingTimer}
											isTimerFinished={isTimerFinished}
											isTimerRunning={isTimerRunning}
											timerEndTime={timerEndTime}
											timerEditValid={timerEditValid}
											beginTimerEdit={beginTimerEdit}
											minuteDigitItems={minuteDigitItems}
											secondDigitItems={secondDigitItems}
											clockCompact={clockCompact}
											timerInputRef={timerInputRef}
											timerEditDigits={timerEditDigits}
											setTimerEditDigits={setTimerEditDigits}
											commitTimerEdit={commitTimerEdit}
											handlePrimaryTimerAction={handlePrimaryTimerAction}
											primaryTimerLabel={primaryTimerLabel}
											resetTimer={resetTimer}
											timerSeconds={timerSeconds}
											startTimer={startTimer}
											lastDurationSeconds={lastDurationSeconds}
										/>
									)}

								</AnimatePresence>

								{/* Prayer Times Split View */}
								<AnimatePresence>
									{settingsPrayerEnabled && notchPanelMode === "prayer" && !showAthanBanner && (
										<motion.div
											key="prayer-view"
											className="prayer-content-wrapper"
											onClick={(e) => e.stopPropagation()}
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											<PrayerTimesPanel timeFormat24h={timeFormat24h} prayerData={prayerTimes} />
										</motion.div>
									)}
								</AnimatePresence>

								{/* Tasks & Notes Panel */}
								<AnimatePresence>
									{tasksConfig.enabled && notchPanelMode === "tasks" && !showAthanBanner && (
										<motion.div
											key="tasks-view"
											className="tasks-notch-wrapper"
											onClick={(e) => e.stopPropagation()}
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											<TasksNotchPanel
												config={tasksConfig}
												focusNoteId={newNoteId ?? liveMeetingNoteId}
												onPinChange={setNotchPinned}
												onRememberSubTab={rememberTasksSubTab}
											/>
										</motion.div>
									)}
								</AnimatePresence>

								{/* AI Chat Panel */}
								<AnimatePresence>
									{aiChatConfig.enabled && notchPanelMode === "ai-chat" && !showAthanBanner && (
										<motion.div
											key="ai-chat-view"
											className="ai-chat-notch-wrapper"
											onClick={(e) => e.stopPropagation()}
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											<AiChatNotchPanel
												config={aiChatConfig}
												pendingDropPaths={pendingAiDropPaths}
												onConsumePendingDrop={consumePendingAiDrop}
												pendingText={pendingAiText}
												onConsumePendingText={consumePendingAiText}
												pendingCaptureScreen={pendingAiCaptureScreen}
												onConsumePendingCaptureScreen={consumePendingAiCaptureScreen}
												isDragHovering={isDragHovering}
												onPinChange={setNotchPinned}
											/>
										</motion.div>
									)}
								</AnimatePresence>

								{/* Automations Panel */}
								<AnimatePresence>
									{settingsAutomationsEnabled &&
										notchPanelMode === "automations" &&
										isOpen &&
										!showAthanBanner && (
											<motion.div
												key="automations-view"
												className="auto-notch-wrapper"
												onClick={(e) => e.stopPropagation()}
												initial={{ opacity: 0, y: 6 }}
												animate={{ opacity: 1, y: 0 }}
												exit={{ opacity: 0, y: -4 }}
												transition={{ duration: 0.16 }}
											>
												<AutomationsNotchPanel onPinChange={setNotchPinned} />
											</motion.div>
										)}
								</AnimatePresence>

								{/* Smart Clipboard History Panel */}
								<AnimatePresence>
									{settingsClipboardEnabled &&
										notchPanelMode === "clipboard" &&
										!showAthanBanner && (
											<motion.div
												key="clipboard-view"
												className="clipboard-panel-wrapper"
												onClick={(e) => e.stopPropagation()}
												initial={{ opacity: 0 }}
												animate={{ opacity: 1 }}
												exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
												transition={{ type: "spring", stiffness: 400, damping: 30 }}
											>
												<ClipboardNotchPanel
													onPinChange={setNotchPinned}
													onSendToAiText={(text) => {
														setPendingAiText(text);
														setIsOpen(true);
														setNotchPanelMode("ai-chat");
													}}
													onSendToAiImage={(path) => {
														setPendingAiDropPaths([path]);
														setIsOpen(true);
														setNotchPanelMode("ai-chat");
													}}
												/>
											</motion.div>
										)}
								</AnimatePresence>

								{/* Vortex Media Downloader Panel */}
								<AnimatePresence>
									{settingsVortexEnabled &&
										!showAthanBanner &&
										notchPanelMode === "vortex" &&
										isOpen && (
											<motion.div
												key="vortex-view"
												className="vortex-panel-wrapper"
												onClick={(e) => e.stopPropagation()}
												onWheel={(e) => e.stopPropagation()}
												initial={{ opacity: 0 }}
												animate={{ opacity: 1 }}
												exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
												transition={{ type: "spring", stiffness: 400, damping: 30 }}
											>
												<VortexNotchPanel
													dir={dir}
													query={vortex.query}
													setQuery={vortex.setQuery}
													probing={vortex.probing}
													probeResult={vortex.probeResult}
													error={vortex.error}
													mediaType={vortex.mediaType}
													setMediaType={vortex.setMediaType}
													format={vortex.format}
													setFormat={vortex.setFormat}
													quality={vortex.quality}
													setQuality={vortex.setQuality}
													downloading={vortex.downloading}
													paused={vortex.paused}
													progress={vortex.progress}
													toolStatus={vortex.toolStatus}
													completed={vortex.completed}
													history={vortex.history}
													missingPaths={vortex.missingPaths}
													missingNoticeItem={vortex.missingNoticeItem}
													dismissMissingNotice={vortex.dismissMissingNotice}
													notice={vortex.notice}
													activeTitle={vortex.activeTitle}
													onProbe={vortex.probe}
													onDownload={vortex.startDownload}
													onCancel={vortex.cancelDownload}
													onPause={vortex.pauseDownload}
													onResume={vortex.resumeDownload}
													onReset={vortex.resetToIdle}
													onOpenFile={vortex.openFile}
													onRevealFile={vortex.revealFile}
													onCopyToDesktop={vortex.copyToDesktop}
													onRedownload={vortex.redownloadItem}
													onOpenFolder={vortex.openDownloadsFolder}
													onSelectHistory={vortex.selectHistoryItem}
													onRemoveHistoryItems={vortex.removeHistoryItems}
													onAddToShelf={(filepath) => addShelfItemsRef.current([filepath], "local")}
												/>
											</motion.div>
										)}
								</AnimatePresence>

								{/* Screen Recorder Panel */}
								<AnimatePresence>
									{notchPanelMode === "screen-recorder" &&
										isOpen &&
										!showAthanBanner && (
											<motion.div
												key="screen-recorder-view"
												className="screen-rec-panel-wrapper"
												onClick={(e) => e.stopPropagation()}
												initial={{ opacity: 0, y: 6 }}
												animate={{ opacity: 1, y: 0 }}
												exit={{ opacity: 0, y: -4 }}
												transition={{ duration: 0.16 }}
											>
												<ScreenRecorderPanel
													lang={lang}
													status={screenRecordStatus}
													onStatusChange={setScreenRecordStatus}
													onClose={() => {
														setIsOpen(false);
														setNotchPanelMode("status");
													}}
												/>
											</motion.div>
										)}
								</AnimatePresence>

								{/* Meeting AI Mode Picker Panel */}
								<AnimatePresence>
									{notchPanelMode === "meeting-ai" &&
										isOpen &&
										!showAthanBanner && (
											<motion.div
												key="meeting-ai-view"
												className="meeting-ai-panel-wrapper"
												onClick={(e) => e.stopPropagation()}
												initial={{ opacity: 0, y: 6 }}
												animate={{ opacity: 1, y: 0 }}
												exit={{ opacity: 0, y: -4 }}
												transition={{ duration: 0.16 }}
											>
												<MeetingAiPanel
													lang={lang}
													status={meetingAiStatus}
													onStatusChange={setMeetingAiStatus}
													onOpenLiveNote={handleOpenLiveNote}
													onStartedBackground={() => {
														setMeetingLiveCaption("");
														setIsOpen(false);
														setNotchPanelMode("status");
													}}
													onClose={() => {
														setIsOpen(false);
														setNotchPanelMode("status");
													}}
												/>
											</motion.div>
										)}
								</AnimatePresence>

								{/* Command Palette / Quick Launcher (Alt+Space) */}
								<AnimatePresence>
									{settingsPaletteEnabled &&
										notchPanelMode === "palette" &&
										isOpen &&
										!showAthanBanner && (
											<motion.div
												key="palette-view"
												style={{ width: "100%", flex: 1, minHeight: 0, overflow: "hidden" }}
												initial={{ opacity: 0, y: -4 }}
												animate={{ opacity: 1, y: 0 }}
												exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.1 } }}
												transition={{ type: "spring", stiffness: 420, damping: 32 }}
											>
												<NotchCommandPalette
													dir={dir}
													aiChatEnabled={aiChatConfig.enabled}
													onClose={() => {
														setNotchPinned(false);
														setIsOpen(false);
														setIsHovered(false);
														setIsNotchHovered(false);
														setNotchPanelMode(restingModeRef.current);
													}}
													onOpenPanel={(panel) => {
														setNotchPinned(false);
														setIsOpen(true);
														setNotchPanelMode(panel);
													}}
													onStartTimer={startTimer}
													onToggleWifi={toggleWifi}
													onToggleBluetooth={toggleBluetooth}
													onToggleDnd={toggleNotificationsSilentSetting}
													onToggleMic={() => {
														void invoke("toggle_mic_mute_hud").catch(() => {});
													}}
													onPickColor={() => {
														setNotchPinned(false);
														setIsOpen(false);
														setIsHovered(false);
														setIsNotchHovered(false);
														setNotchPanelMode(restingModeRef.current);
														void invoke<string>("pick_screen_color")
															.then(async (hex) => {
																await writeText(hex).catch(() => {});
																showShelfNotice(t.notchUi.palette.colorCopied(hex));
																if (notchMode === "peek") triggerEventPeek(2500);
															})
															.catch(() => {});
													}}
													onOpenSettings={openSettingsWindow}
													onAskAi={(prompt) => {
														setNotchPinned(false);
														setPendingAiText(prompt);
														setIsOpen(true);
														setNotchPanelMode("ai-chat");
													}}
													onAskAboutScreen={() => {
														setNotchPinned(false);
														setPendingAiCaptureScreen(true);
														setIsOpen(true);
														setNotchPanelMode("ai-chat");
													}}
												/>
											</motion.div>
										)}
								</AnimatePresence>

								{/* Shelf Panel */}
								<AnimatePresence>
									{!showAthanBanner && notchPanelMode === "shelf" && (
										<NotchShelfPanel
											dir={dir}
											handleShelfWheel={handleShelfWheel}
											shelfNotice={shelfNotice}
											onlineShareStatus={onlineShareStatus}
											onlineShareError={onlineShareError}
											lanDropError={lanDropError}
											onlineShareResult={onlineShareResult}
											onlineShareSvg={onlineShareSvg}
											onlineShareCopied={onlineShareCopied}
											setOnlineShareCopied={setOnlineShareCopied}
											stopOnlineShare={stopOnlineShare}
											lanDropSession={lanDropSession}
											lanDropSvg={lanDropSvg}
											lanDropConnected={lanDropConnected}
											lanDropRemaining={lanDropRemaining}
											lanDropCopied={lanDropCopied}
											setLanDropCopied={setLanDropCopied}
											stopLanDrop={stopLanDrop}
											shelfShareView={shelfShareView}
											setShelfShareView={setShelfShareView}
											shelfItems={shelfItems}
											lanDropLoading={lanDropLoading}
											lanDropFirewallStatus={lanDropFirewallStatus}
											lanDropFirewallFixing={lanDropFirewallFixing}
											fixLanDropFirewall={fixLanDropFirewall}
											onlineShareLoading={onlineShareLoading}
											startLanDrop={startLanDrop}
											pickAndStartOnlineShare={pickAndStartOnlineShare}
											startOnlineShare={startOnlineShare}
											shelfOverflowing={shelfOverflowing}
											shelfGridRef={shelfGridRef}
											measureShelfOverflow={measureShelfOverflow}
											shelfThumbs={shelfThumbs}
											shelfNewIdsRef={shelfNewIdsRef}
											handleShelfPointerDown={handleShelfPointerDown}
											handleShelfPointerMove={handleShelfPointerMove}
											handleShelfPointerUp={handleShelfPointerUp}
											handleShelfTileClick={handleShelfTileClick}
											shelfDraggingId={shelfDraggingId}
											shelfCopiedOutId={shelfCopiedOutId}
											removeShelfItem={removeShelfItem}
										/>
									)}

								{showNotchNav && notchNavPosition === "integrated" && (
									<NotchNavBar
										position="integrated"
										activeMode={notchPanelMode}
										items={navItems}
										onSelect={handleNavSelect}
										dir={dir}
									/>
								)}
								</AnimatePresence>
							</motion.div>
						)}
					</AnimatePresence>
				</motion.div>
				{showNotchNav && notchNavPosition !== "integrated" && (
					<NotchNavBar
						position={notchNavPosition}
						activeMode={notchPanelMode}
						items={navItems}
						onSelect={handleNavSelect}
						dir={dir}
						railRef={navRailRef}
						onMouseEnter={() => setIsNotchHovered(true)}
						onMouseLeave={() => setIsNotchHovered(false)}
						onWheel={handleWheel}
						style={{
							top: pillTargetY + pillTargetHeight / 2,
							transform: "translateY(-50%)"
						}}
					/>
				)}
				{notchPosition === "center" ? (
					<>
						{/* The shelf's items, as a bubble on the left of the collapsed pill */}
						<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
							{renderShelfBubble(false)}
						</AnimatePresence>
						{/* Music in its own bubble while a timer holds the collapsed pill */}
						<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
							{renderMusicBubble(false)}
							{renderVortexBubble(false)}
						</AnimatePresence>
					</>
				) : (
					<div
						className={`activity-bubble-cluster ${
							notchPosition === "left" ? "is-right" : "is-left"
						} ${notchFloating ? "is-floating" : ""}`}
					>
						<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
							{renderShelfBubble(true)}
							{renderMusicBubble(true)}
							{renderVortexBubble(true)}
						</AnimatePresence>
					</div>
				)}
				</div>
			</div>
		</div>
	);
}

export default App;
