import { invoke } from "@tauri-apps/api/core";

// Keys that live only in localStorage by design and never in settings.json.
const LOCAL_ONLY_KEYS = new Set([
	"helium-first-run",
	"helium-app-version",
	"helium-timer-last-duration",
	"helium-announcement-cache",
	"helium-announcement-cache-at",
	// Notch shelf contents; persisted only when helium-shelf-persist is on.
	"helium-shelf-items",
	// Legacy name, only read as a fallback for helium-media-visualizer-enabled.
	"helium-visualizer-enabled",
	"helium-prayer-date-cache",
	"helium-prayer-hijri-cache",
	"helium-prayer-timings-cache",
	"helium-prayer-cache-key",
	"helium-prayer-resolved-location",
	"helium-prayer-fired",
	"helium-prayer-lat",
	"helium-prayer-lon",
	"bloom-prayer-lat",
	"bloom-prayer-lon",
	"helium-weather-city",
	"helium-last-resolved-location",
	"helium-language",
	"zenith-first-run",
	"zenith-app-version",
	"zenith-language"
]);

let reloadTriggered = false;
const MIRROR_RELOAD_COOLDOWN_KEY = "helium-mirror-last-reload";
const MIRROR_RELOAD_COOLDOWN_MS = 10_000;

// What this window's first render saw: useState initializers read localStorage.
const mirroredAtStartup =
	typeof localStorage !== "undefined"
		? Object.keys(localStorage).filter(
				(key) =>
					key.startsWith("helium-") ||
					key.startsWith("zenith-") ||
					key.startsWith("bloom-")
			)
		: [];

function getAlternateKeys(key: string): string[] {
	if (key.startsWith("helium-")) {
		const suffix = key.slice("helium-".length);
		return ["zenith-" + suffix, "bloom-" + suffix];
	}
	if (key.startsWith("zenith-")) {
		const suffix = key.slice("zenith-".length);
		return ["helium-" + suffix, "bloom-" + suffix];
	}
	if (key.startsWith("bloom-")) {
		const suffix = key.slice("bloom-".length);
		return ["helium-" + suffix, "zenith-" + suffix];
	}
	return [];
}

/**
 * localStorage mirrors settings.json so windows can paint before settings
 * load. A key that settings.json no longer has (edited while Helium was closed,
 * or dropped by an import) would otherwise keep coming back from the mirror.
 * If this window started from such a stale value, the stale keys are removed
 * and the window reloads once, so it starts from the defaults. Resolves to
 * true when a reload was triggered.
 */
export function isSensitiveSettingKey(key: string): boolean {
	return (
		key.endsWith("-api-key") ||
		key.endsWith("-bot-token") ||
		key.endsWith("-secret") ||
		key.endsWith("-token")
	);
}

export async function reloadIfMirrorWasStale(settings: Record<string, unknown> | null | undefined) {
	if (settings) {
		for (const [k, v] of Object.entries(settings)) {
			if (isSensitiveSettingKey(k)) {
				try {
					localStorage.removeItem(k);
					for (const alt of getAlternateKeys(k)) {
						localStorage.removeItem(alt);
					}
				} catch {}
				continue;
			}
			if (!LOCAL_ONLY_KEYS.has(k) && v !== null && v !== undefined) {
				try {
					localStorage.setItem(k, String(v));
					if (k.startsWith("helium-")) {
						localStorage.setItem("zenith-" + k.slice("helium-".length), String(v));
					}
				} catch {}
			}
		}
	}
	const fileKeys = new Set(
		Object.keys(settings ?? {}).filter(
			(key) =>
				key.startsWith("helium-") ||
				key.startsWith("zenith-") ||
				key.startsWith("bloom-")
		)
	);
	const stale = mirroredAtStartup.filter((key) => {
		if (LOCAL_ONLY_KEYS.has(key)) return false;
		if (fileKeys.has(key)) return false;
		if (getAlternateKeys(key).some((alt) => fileKeys.has(alt))) return false;
		return true;
	});
	if (stale.length === 0) return false;
	// A missing or unreadable settings.json also loads as {}. Then localStorage
	// is still the only copy (installs from before settings.json), so keep it.
	if (
		fileKeys.size === 0 &&
		!(await invoke<boolean>("settings_file_readable").catch(() => false))
	) {
		return false;
	}
	stale.forEach((key) => {
		try {
			localStorage.removeItem(key);
		} catch {}
	});
	if (reloadTriggered) return false;
	try {
		const lastReloadRaw = sessionStorage.getItem(MIRROR_RELOAD_COOLDOWN_KEY);
		const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
		if (Number.isFinite(lastReload) && Date.now() - lastReload < MIRROR_RELOAD_COOLDOWN_MS) {
			return false;
		}
		sessionStorage.setItem(MIRROR_RELOAD_COOLDOWN_KEY, String(Date.now()));
	} catch {}
	reloadTriggered = true;
	location.reload();
	return true;
}