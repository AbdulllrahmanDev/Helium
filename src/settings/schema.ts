import { DEFAULT_ENABLED_FOLDERS } from "../dockExtras";
import { DEFAULT_WHEEL_CONFIG, DEFAULT_WORKSPACES } from "../radial/types";

export interface SettingDef<T> {
	readonly defaultValue: T;
	parse(raw: string | null | undefined): T;
	serialize(value: T): string;
}

function boolSetting(defaultValue: boolean): SettingDef<boolean> {
	return {
		defaultValue,
		parse: (raw) => (defaultValue ? raw !== "false" : raw === "true"),
		serialize: (value) => String(value)
	};
}

function numSetting(
	defaultValue: number,
	opts?: { int?: boolean; min?: number; max?: number }
): SettingDef<number> {
	return {
		defaultValue,
		parse: (raw) => {
			if (raw === null || raw === undefined || raw.trim() === "") return defaultValue;
			const parsed = opts?.int ? parseInt(raw, 10) : Number(raw);
			if (!Number.isFinite(parsed)) return defaultValue;
			let val = parsed;
			if (opts?.min !== undefined && val < opts.min) val = opts.min;
			if (opts?.max !== undefined && val > opts.max) val = opts.max;
			return val;
		},
		serialize: (value) => String(value)
	};
}

function strSetting(defaultValue: string): SettingDef<string> {
	return {
		defaultValue,
		parse: (raw) => (raw === null || raw === undefined ? defaultValue : raw),
		serialize: (value) => value
	};
}

function enumSetting<const T extends readonly string[]>(
	values: T,
	defaultValue: T[number],
	aliases?: Record<string, T[number]>
): SettingDef<T[number]> {
	return {
		defaultValue,
		parse: (raw) => {
			if (raw === null || raw === undefined) return defaultValue;
			const mapped = aliases?.[raw] ?? raw;
			return (values as readonly string[]).includes(mapped) ? (mapped as T[number]) : defaultValue;
		},
		serialize: (value) => value
	};
}

export const SETTINGS_SCHEMA = {
	// General / Display
	"helium-scale": numSetting(1.0, { min: 0.5, max: 2.0 }),
	"helium-corners-enabled": boolSetting(false),
	"helium-notch-enabled": boolSetting(true),
	"helium-notch-fixed-wings": boolSetting(false),
	"helium-notch-wing-active-app": boolSetting(true),
	"helium-notch-wing-window-controls": boolSetting(true),
	"helium-notch-wing-status": boolSetting(true),
	"helium-notch-floating": boolSetting(true),
	"helium-notch-color-mode": enumSetting(["theme", "custom"] as const, "theme"),
	"helium-notch-color": strSetting("#1E4F8F"),
	"helium-notch-transparency": numSetting(0.2, { min: 0, max: 1 }),
	"helium-notch-nav-position": enumSetting(
		["integrated", "right", "left", "off"] as const,
		"integrated",
		{ bottom: "integrated" }
	),
	"helium-show-update-indicator": boolSetting(true),
	"helium-time-format-24h": boolSetting(false),
	"helium-low-battery-threshold": numSetting(20, { int: true, min: 5, max: 50 }),
	"helium-notifications-muted-apps": strSetting("[]"),

	// Overlays / Side HUDs
	"helium-overlays-work-mode": boolSetting(false),
	"helium-overlays-cycle-key": enumSetting(["alt", "tab", "shift", "space", "off"] as const, "alt"),
	"helium-volume-overlay-enabled": boolSetting(true),
	"helium-volume-overlay-side": enumSetting(["left", "right"] as const, "left"),
	"helium-volume-edge-enabled": boolSetting(true),
	"helium-brightness-overlay-enabled": boolSetting(true),
	"helium-brightness-overlay-side": enumSetting(["left", "right"] as const, "right"),
	"helium-brightness-edge-enabled": boolSetting(true),
	"helium-keyboard-overlay-enabled": boolSetting(true),
	"helium-keyboard-overlay-side": enumSetting(["left", "right"] as const, "right"),
	"helium-mic-overlay-enabled": boolSetting(true),
	"helium-mic-overlay-side": enumSetting(["left", "right"] as const, "left"),
	"helium-warmth-overlay-enabled": boolSetting(true),
	"helium-warmth-overlay-side": enumSetting(["left", "right"] as const, "right"),
	"helium-excluded-apps": strSetting(""),

	// Dock
	"helium-dock-enabled": boolSetting(false),
	"helium-dock-mode": enumSetting(["fixed", "smart", "work", "peek"] as const, "smart", {
		"auto-hide": "smart"
	}),
	"helium-dock-position": enumSetting(["bottom", "left", "right"] as const, "bottom"),
	"helium-dock-preview-enabled": boolSetting(true),
	"helium-dock-icon-only": boolSetting(false),
	"helium-dock-separator-enabled": boolSetting(true),
	"helium-dock-adaptive": boolSetting(false),
	"helium-dock-fixed-wings": boolSetting(false),
	"helium-dock-wing-tray": boolSetting(true),
	"helium-dock-wing-media": boolSetting(true),
	"helium-dock-full-width": boolSetting(false),
	"helium-dock-scale": numSetting(1.0, { min: 0.75, max: 1.5 }),
	"helium-dock-icon-size": numSetting(36, { min: 24, max: 48 }),
	"helium-dock-floating": boolSetting(false),
	"helium-dock-bottom-offset": numSetting(12, { int: true, min: 0, max: 48 }),
	"helium-dock-style": enumSetting(["glass", "simple"] as const, "glass"),
	"helium-dock-shadow": boolSetting(true),
	"helium-dock-transparency": numSetting(0.5, { min: 0, max: 1 }),
	"helium-dock-tray-clock": boolSetting(true),
	"helium-dock-tray-date": boolSetting(true),
	"helium-dock-tray-apps": boolSetting(true),
	"helium-dock-tray-sound": boolSetting(true),
	"helium-dock-tray-net": boolSetting(true),
	"helium-dock-tray-battery": boolSetting(true),
	"helium-dock-tray-lang": boolSetting(true),
	"helium-dock-stacks-enabled": boolSetting(true),
	"helium-dock-drag-drop-open": boolSetting(true),
	"helium-dock-window-actions": boolSetting(true),
	"helium-dock-stacks": strSetting("[]"),
	"helium-dock-spacers": strSetting("[]"),
	"helium-dock-isolation": boolSetting(false),
	"helium-dock-task-view": boolSetting(false),
	"helium-start-icon": strSetting("default"),
	"helium-start-menu-enabled": boolSetting(true),
	"helium-dock-extras-position": strSetting("off"),
	"helium-dock-extras-drives": boolSetting(true),
	"helium-dock-extras-recycle-bin": boolSetting(true),
	"helium-dock-extras-hidden-drives": strSetting(""),
	"helium-dock-extras-folders": strSetting(DEFAULT_ENABLED_FOLDERS),
	"helium-dock-extras-custom-folders": strSetting("[]"),

	// Mouse Radial Wheel
	"helium-mouse-radial-enabled": boolSetting(true),
	"helium-mouse-trigger-mode": enumSetting(["hold", "click"] as const, "hold"),
	"helium-mouse-placement": enumSetting(["cursor", "center"] as const, "cursor"),
	"helium-mouse-selection-mode": enumSetting(["area", "cursor"] as const, "area"),
	"helium-mouse-area-wedges": boolSetting(true),
	"helium-mouse-instant-activate": enumSetting(["off", "dwell"] as const, "off"),
	"helium-mouse-instant-dwell-ms": numSetting(220, { int: true }),
	"helium-mouse-instant-sensitivity": enumSetting(["low", "medium", "high"] as const, "medium"),
	"helium-mouse-number-launch": boolSetting(true),
	"helium-mouse-number-labels": boolSetting(true),
	"helium-mouse-workspace-peek": boolSetting(true),
	"helium-mouse-workspace-peek-style": enumSetting(["fan", "ring"] as const, "fan"),
	"helium-mouse-workspace-peek-delay-ms": numSetting(220, { int: true }),
	"helium-mouse-sound-enabled": boolSetting(true),
	"helium-mouse-sound-volume": numSetting(70, { int: true, min: 0, max: 100 }),
	"helium-mouse-workspaces": strSetting(JSON.stringify(DEFAULT_WORKSPACES)),
	"helium-mouse-active-workspace": strSetting("main"),
	"helium-mouse-menu-radius": numSetting(DEFAULT_WHEEL_CONFIG.menuRadius, { int: true }),
	"helium-mouse-icon-size": numSetting(DEFAULT_WHEEL_CONFIG.iconSize, { int: true }),
	"helium-mouse-app-spacing": numSetting(DEFAULT_WHEEL_CONFIG.appSpacing, { int: true }),
	"helium-mouse-backdrop-opacity": numSetting(DEFAULT_WHEEL_CONFIG.backdropOpacity),
	"helium-mouse-hover-color": strSetting(DEFAULT_WHEEL_CONFIG.hoverColor),
	"helium-mouse-activation-threshold": numSetting(DEFAULT_WHEEL_CONFIG.activationThreshold, {
		int: true
	}),
	"helium-mouse-show-labels": boolSetting(true),
	"helium-mouse-always-show-labels": boolSetting(false),
	"helium-mouse-show-workspace-pill": boolSetting(true),
	"helium-mouse-open-sound": strSetting(DEFAULT_WHEEL_CONFIG.openSoundId),
	"helium-mouse-hover-sound": strSetting(DEFAULT_WHEEL_CONFIG.hoverSoundId),

	// Converter
	"helium-converter-enabled": boolSetting(true),
	"helium-converter-trigger-key": enumSetting(["ctrl", "alt", "shift", "right-drag"] as const, "ctrl"),
	"helium-converter-flip-key": enumSetting(
		["trigger", "tab", "space", "ctrl", "alt", "shift", "right-click", "off"] as const,
		"trigger"
	),
	"helium-converter-browser-drag": boolSetting(true),
	"helium-converter-output-mode": enumSetting(["next-to-source", "folder"] as const, "next-to-source"),
	"helium-converter-output-folder": strSetting(""),

	// Clipboard & Online Share
	"helium-clipboard-enabled": boolSetting(true),
	"helium-notch-palette-enabled": boolSetting(true),
	"helium-timer-auto-dnd": boolSetting(false),
	"helium-clipboard-max-items": strSetting("40"),
	"helium-clipboard-save-images": boolSetting(true),
	"helium-clipboard-ignore-passwords": boolSetting(true),
	"helium-clipboard-clear-on-exit": boolSetting(false),
	"helium-share-provider": strSetting("tunnel"),
	"helium-share-temp-expiry": strSetting("24h"),
	"helium-share-custom-url": strSetting(""),
	"helium-share-custom-field": strSetting("file"),
	"helium-share-custom-headers": strSetting(""),
	"helium-share-custom-json-path": strSetting(""),
	"helium-share-auto-copy": boolSetting(true),

	// Automations & Local AI Model
	"helium-automations-enabled": boolSetting(true),
	"helium-translator-local-model-id": strSetting("qwen2.5-1.5b-instruct-q4_k_m"),

	// Screen Recording & Meeting AI
	"helium-screen-rec-mode": enumSetting(["monitor", "window"] as const, "monitor"),
	"helium-screen-rec-fps": enumSetting(["30", "60"] as const, "60"),
	"helium-screen-rec-system-audio": boolSetting(true),
	"helium-screen-rec-mic": boolSetting(false),
	"helium-meeting-ai-default-mode": enumSetting(["audio_vision", "vision_only", "audio_only"] as const, "audio_vision"),
	"helium-meeting-ai-vision-interval": enumSetting(["8", "12", "20", "30"] as const, "12"),

	// Per-App Suppression Rules
	"helium-app-rules": strSetting("[]"),

	// Vortex Media Downloader
	"helium-vortex-enabled": boolSetting(true),
	"helium-vortex-auto-detect": boolSetting(true),
	"helium-vortex-download-dir": strSetting(""),
	"helium-vortex-default-type": enumSetting(["video", "audio"] as const, "video"),
	"helium-vortex-default-video-quality": enumSetting(["high", "1080p", "720p", "480p", "360p"] as const, "high"),
	"helium-vortex-default-audio-quality": enumSetting(["high", "medium", "low"] as const, "high"),
	"helium-vortex-auto-shelf": boolSetting(false)
} as const satisfies Record<string, SettingDef<any>>;

export type SettingKey = keyof typeof SETTINGS_SCHEMA;
export type SettingValue<K extends SettingKey> = ReturnType<(typeof SETTINGS_SCHEMA)[K]["parse"]>;

export function parseSetting<K extends SettingKey>(
	key: K,
	raw: string | null | undefined
): SettingValue<K> {
	return SETTINGS_SCHEMA[key].parse(raw) as SettingValue<K>;
}

export function serializeSetting<K extends SettingKey>(key: K, value: SettingValue<K>): string {
	return (SETTINGS_SCHEMA[key] as SettingDef<SettingValue<K>>).serialize(value);
}
