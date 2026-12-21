import { useState, useEffect, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { useSettingsSync } from "./useSettingsSync";
import { getStoredLanguage, getTranslations } from "../i18n";
import { detectLocation, geocodeCity } from "../utils/locationService";
import { findBuiltInCity } from "../utils/prayerLocations";
import { resolveAthanSoundUrl, type AthanSoundId } from "../utils/athanSounds";
import {
	PRE_ALERT_MINUTES,
	buildTimingsUrl,
	cacheKeyFor,
	computePrayerState,
	dueAlerts,
	formatPrayerTime,
	parseTimingsResponse,
	rememberFired,
	resolveAlertPolicy,
	type AlertKind,
	type DueAlert,
	type HijriDateInfo,
	type Place,
	type PrayerKey,
	type PrayerTimesData
} from "../utils/prayerSchedule";

export type { PrayerKey, PrayerTimesData, HijriDateInfo } from "../utils/prayerSchedule";
export { PRAYER_NAMES_AR, PRAYER_REMINDERS } from "../utils/prayerContent";
export { formatPrayerTime } from "../utils/prayerSchedule";

export type PrayerError = "location" | "network" | "invalid";
export type LoadingPhase = "idle" | "locating" | "fetching";
export type BannerVariant = "athan" | "reminder";

interface PrayerRefreshPayload {
	reDetect?: boolean;
	force?: boolean;
	latitude?: number;
	longitude?: number;
	city?: string;
	country?: string;
	label?: string;
}

const EVT_PRAYER_REFRESH = "prayer-refresh";

const STORAGE_KEY_TIMINGS = "helium-prayer-timings-cache";
const STORAGE_KEY_DATE = "helium-prayer-date-cache";
const STORAGE_KEY_HIJRI = "helium-prayer-hijri-cache";
const STORAGE_KEY_CACHE_KEY = "helium-prayer-cache-key";
const STORAGE_KEY_PLACE = "helium-prayer-resolved-location";
const STORAGE_KEY_FIRED = "helium-prayer-fired";

// Banner and audio state is shared between the notch windows with these events.
// Only the owner window (the main notch) schedules alerts and plays audio.
const EVT_BANNER = "helium-athan-banner";
const EVT_STATE = "helium-athan-state";
const EVT_STOP = "helium-athan-stop";
const EVT_TEST_ATHAN = "helium-test-athan";
const EVT_TEST_NOTIFICATION = "helium-test-notification";

const REMINDER_VISIBLE_MS = 20_000;
const RETRY_AFTER_ERROR_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

interface BannerPayload {
	key: PrayerKey;
	name: string;
	variant: BannerVariant;
}

interface TestPayload {
	prayerKey?: PrayerKey;
}

// One audio element for the whole window so it can be stopped from anywhere.
let activeAthanAudio: HTMLAudioElement | null = null;

const readBool = (key: string, fallback: boolean): boolean => {
	const value = localStorage.getItem(key);
	return value === null ? fallback : value !== "false";
};

function readJson<T>(key: string): T | null {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : null;
	} catch {
		return null;
	}
}

async function fetchJson(url: string): Promise<unknown> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
	try {
		const response = await fetch(url, { signal: controller.signal });
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return await response.json();
	} finally {
		clearTimeout(timer);
	}
}

function parseOptionalCoord(value: unknown): number | null {
	if (value === null || value === undefined) return null;
	if (typeof value === "string" && value.trim() === "") return null;
	const n = typeof value === "number" ? value : Number(String(value).trim());
	if (!Number.isFinite(n) || n === 0) return null;
	return n;
}

function isValidLatLon(lat: unknown, lon: unknown): lat is number {
	return (
		typeof lat === "number" &&
		typeof lon === "number" &&
		Number.isFinite(lat) &&
		Number.isFinite(lon) &&
		lat >= -90 &&
		lat <= 90 &&
		lon >= -180 &&
		lon <= 180 &&
		!(lat === 0 && lon === 0)
	);
}

/** Manual place when set, otherwise detected location, otherwise the last one that worked. */
async function resolvePlace(
	mode: "auto" | "manual",
	city: string,
	country: string,
	options?: {
		forceGps?: boolean;
		forceRefresh?: boolean;
		savedLat?: number | null;
		savedLon?: number | null;
	}
): Promise<Place | null> {
	const lang = getStoredLanguage();
	const trimmedCity = city.trim();
	const trimmedCountry = country.trim();

	if (mode === "manual") {
		if (!trimmedCity && !isValidLatLon(options?.savedLat, options?.savedLon)) {
			return null;
		}

		// 1. Offline built-in city database (instant, zero network)
		if (trimmedCity) {
			const offline = findBuiltInCity(trimmedCity, trimmedCountry || undefined);
			if (offline) {
				const resolvedCountry = trimmedCountry || offline.country.country;
				const place: Place = {
					city: offline.city.name,
					country: resolvedCountry,
					latitude: offline.city.lat,
					longitude: offline.city.lon,
					label: [trimmedCity, resolvedCountry].filter(Boolean).join(" · ")
				};
				localStorage.setItem(STORAGE_KEY_PLACE, JSON.stringify(place));
				return place;
			}
		}

		// 2. Reuse saved coordinates if they match the currently selected manual city
		const storedPlace = readJson<Place>(STORAGE_KEY_PLACE);
		if (
			isValidLatLon(options?.savedLat, options?.savedLon) &&
			(!trimmedCity ||
				(storedPlace?.city &&
					storedPlace.city.trim().toLowerCase() === trimmedCity.toLowerCase()))
		) {
			const label =
				storedPlace?.label ||
				[trimmedCity, trimmedCountry].filter(Boolean).join(" · ") ||
				`${options!.savedLat!.toFixed(2)}°, ${options!.savedLon!.toFixed(2)}°`;
			const place: Place = {
				city: trimmedCity || storedPlace?.city,
				country: trimmedCountry || storedPlace?.country,
				latitude: options!.savedLat!,
				longitude: options!.savedLon!,
				label
			};
			localStorage.setItem(STORAGE_KEY_PLACE, JSON.stringify(place));
			return place;
		}

		// 3. Geocode manual city name
		if (trimmedCity) {
			const geocoded = await geocodeCity(
				[trimmedCity, trimmedCountry].filter(Boolean).join(", "),
				lang
			);
			if (geocoded) {
				const finalCountry = trimmedCountry || geocoded.country || "";
				const place: Place = {
					city: trimmedCity,
					country: finalCountry,
					latitude: geocoded.latitude,
					longitude: geocoded.longitude,
					label: [trimmedCity, finalCountry].filter(Boolean).join(" · ")
				};
				localStorage.setItem(STORAGE_KEY_PLACE, JSON.stringify(place));
				return place;
			}

			return {
				city: trimmedCity,
				country: trimmedCountry,
				label: [trimmedCity, trimmedCountry].filter(Boolean).join(" · ")
			};
		}

		return null;
	}

	// Auto mode:
	// 1. If not explicitly forcing a refresh, reuse valid saved coordinates immediately.
	if (!options?.forceRefresh && !options?.forceGps && isValidLatLon(options?.savedLat, options?.savedLon)) {
		const storedPlace = readJson<Place>(STORAGE_KEY_PLACE);
		const placeCity = trimmedCity || storedPlace?.city;
		const placeCountry = trimmedCountry || storedPlace?.country;
		const label =
			storedPlace?.label ||
			[placeCity, placeCountry].filter(Boolean).join(" · ") ||
			`${options!.savedLat!.toFixed(2)}°, ${options!.savedLon!.toFixed(2)}°`;
		const place: Place = {
			latitude: options!.savedLat!,
			longitude: options!.savedLon!,
			city: placeCity,
			country: placeCountry,
			label
		};
		localStorage.setItem(STORAGE_KEY_PLACE, JSON.stringify(place));
		return place;
	}

	// 2. Multi-tier detection (GPS when requested -> concurrent Rust IP providers -> TimeZone -> Cache)
	const detected = await detectLocation({
		allowGps: options?.forceGps,
		forceRefresh: options?.forceRefresh || options?.forceGps,
		language: lang
	});
	if (detected) {
		const place: Place = {
			city: detected.city,
			country: detected.country,
			latitude: detected.latitude,
			longitude: detected.longitude,
			label: detected.label
		};
		localStorage.setItem(STORAGE_KEY_PLACE, JSON.stringify(place));
		return place;
	}

	// 3. Fallback to saved coordinates from settings
	if (isValidLatLon(options?.savedLat, options?.savedLon)) {
		const label = trimmedCity
			? [trimmedCity, trimmedCountry].filter(Boolean).join(" · ")
			: `${options!.savedLat!.toFixed(2)}°, ${options!.savedLon!.toFixed(2)}°`;
		const place: Place = {
			latitude: options!.savedLat!,
			longitude: options!.savedLon!,
			city: trimmedCity || undefined,
			country: trimmedCountry || undefined,
			label
		};
		localStorage.setItem(STORAGE_KEY_PLACE, JSON.stringify(place));
		return place;
	}

	// 4. Fall through to last known place
	return readJson<Place>(STORAGE_KEY_PLACE);
}

async function showNativeNotification(title: string, body: string): Promise<void> {
	if (!("Notification" in window)) return;
	let permission = Notification.permission;
	if (permission === "default") {
		permission = await Notification.requestPermission();
	}
	if (permission === "granted") {
		new Notification(title, { body, icon: "/helium-white.svg" });
	}
}

export interface UsePrayerTimesOptions {
	/**
	 * True in exactly one window. The owner fetches times, schedules alerts and plays
	 * the athan. Other windows follow its state through events and the shared cache.
	 */
	owner?: boolean;
}

export function usePrayerTimes({ owner = false }: UsePrayerTimesOptions = {}) {
	const [enabled, setEnabled] = useState<boolean>(() => readBool("helium-prayer-enabled", true));
	const [locationMode, setLocationMode] = useState<"auto" | "manual">(() =>
		localStorage.getItem("helium-prayer-location-mode") === "manual" ? "manual" : "auto"
	);
	const [city, setCity] = useState<string>(() => localStorage.getItem("helium-prayer-city") || "");
	const [country, setCountry] = useState<string>(() => localStorage.getItem("helium-prayer-country") || "");
	const [latitude, setLatitude] = useState<number | null>(() => {
		const val = localStorage.getItem("helium-prayer-lat") || localStorage.getItem("bloom-prayer-lat");
		return parseOptionalCoord(val);
	});
	const [longitude, setLongitude] = useState<number | null>(() => {
		const val = localStorage.getItem("helium-prayer-lon") || localStorage.getItem("bloom-prayer-lon");
		return parseOptionalCoord(val);
	});
	const [hydrated, setHydrated] = useState<boolean>(false);
	const [resolvedPlace, setResolvedPlace] = useState<Place | null>(() => readJson<Place>(STORAGE_KEY_PLACE));
	const [method, setMethod] = useState<string>(() => localStorage.getItem("helium-prayer-method") || "5");
	const [timeOffset, setTimeOffset] = useState<number>(() => {
		const value = localStorage.getItem("helium-prayer-time-offset");
		return value ? parseInt(value, 10) || 0 : 0;
	});
	const [alertType, setAlertType] = useState<string>(
		() => localStorage.getItem("helium-prayer-alert-type") || "sound_notification"
	);
	const [preAlertEnabled, setPreAlertEnabled] = useState<boolean>(() => readBool("helium-prayer-pre-alert", true));
	const [timeFormat24h, setTimeFormat24h] = useState<boolean>(
		() => localStorage.getItem("helium-time-format-24h") === "true"
	);

	const [timings, setTimings] = useState<PrayerTimesData | null>(() => readJson(STORAGE_KEY_TIMINGS));
	const [hijri, setHijri] = useState<HijriDateInfo | null>(() => readJson(STORAGE_KEY_HIJRI));
	const [cachedKey, setCachedKey] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY_CACHE_KEY));
	const [today, setToday] = useState<Date>(() => new Date());

	const [activePrayer, setActivePrayer] = useState<PrayerKey | null>(null);
	const [nextPrayerKey, setNextPrayerKey] = useState<PrayerKey | null>(null);
	const [isPlayingAthan, setIsPlayingAthan] = useState(false);
	const [athanPrayerName, setAthanPrayerName] = useState<string | null>(null);
	const [athanPrayerKey, setAthanPrayerKey] = useState<PrayerKey | null>(null);
	const [athanVariant, setAthanVariant] = useState<BannerVariant>("athan");
	const [athanBannerVisible, setAthanBannerVisible] = useState(false);
	const [loading, setLoading] = useState(false);
	const [loadingPhase, setLoadingPhase] = useState<LoadingPhase>("idle");
	const [error, setError] = useState<PrayerError | null>(null);

	const lastTickRef = useRef<Date | null>(null);
	const firedRef = useRef<string[]>(readJson<string[]>(STORAGE_KEY_FIRED) ?? []);
	const requestSeqRef = useRef(0);

	const wantedKey = cacheKeyFor({ date: today, locationMode, city, country, latitude, longitude, method });
	// Times from another day, place or method are shown only until fresh ones arrive.
	const stale = timings !== null && cachedKey !== wantedKey;

	// --- audio -------------------------------------------------------------

	const setPlaying = useCallback(
		(playing: boolean) => {
			setIsPlayingAthan(playing);
			if (owner) emit(EVT_STATE, { playing }).catch(() => {});
		},
		[owner]
	);

	const [previewingSoundId, setPreviewingSoundId] = useState<AthanSoundId | null>(null);

	const stopAudio = useCallback(() => {
		if (activeAthanAudio) {
			activeAthanAudio.pause();
			activeAthanAudio.currentTime = 0;
			activeAthanAudio = null;
		}
		setPlaying(false);
		setPreviewingSoundId(null);
	}, [setPlaying]);

	const startAthanAudio = useCallback(
		(prayerKey?: PrayerKey, explicitSoundId?: AthanSoundId) => {
			stopAudio();
			try {
				const audio = new Audio(resolveAthanSoundUrl(prayerKey, explicitSoundId));
				audio.volume = 0.85;
				activeAthanAudio = audio;
				if (explicitSoundId) {
					setPreviewingSoundId(explicitSoundId);
				} else {
					setPlaying(true);
				}
				audio.onended = () => {
					activeAthanAudio = null;
					setPlaying(false);
					setPreviewingSoundId(null);
				};
				audio.play().catch((err) => {
					console.warn("Athan audio did not start:", err);
					activeAthanAudio = null;
					setPlaying(false);
					setPreviewingSoundId(null);
				});
			} catch (err) {
				console.error("Athan audio error:", err);
				setPlaying(false);
				setPreviewingSoundId(null);
			}
		},
		[stopAudio, setPlaying]
	);

	const previewAthanSound = useCallback(
		(soundId: AthanSoundId) => {
			if (previewingSoundId === soundId) {
				stopAudio();
				return;
			}
			startAthanAudio(undefined, soundId);
		},
		[previewingSoundId, stopAudio, startAthanAudio]
	);

	/** Stops the athan wherever it is playing. */
	const stopAthan = useCallback(() => {
		if (owner) stopAudio();
		emit(EVT_STOP).catch(() => {});
	}, [owner, stopAudio]);

	// --- alerts ------------------------------------------------------------

	const deliver = useCallback(
		(kind: AlertKind, key: PrayerKey) => {
			const policy = resolveAlertPolicy({
				alertType: localStorage.getItem("helium-prayer-alert-type") || "sound_notification",
				notificationsEnabled: readBool("helium-notifications-enabled", true),
				silent: localStorage.getItem("helium-notifications-silent") === "true",
				notchEnabled: readBool("helium-notifications-notch-enabled", true)
			});
			if (!policy.show) return;

			const lang = getStoredLanguage();
			const pt = getTranslations(lang).prayer;
			const name = pt.names[key];
			if (policy.channel === "notch") {
				const payload: BannerPayload = { key, name, variant: kind === "exact" ? "athan" : "reminder" };
				emit(EVT_BANNER, payload).catch(() => {});
			} else if (kind === "exact") {
				showNativeNotification(pt.notifications.exactTitle(name), pt.notifications.exactBody(name)).catch(
					() => {}
				);
			} else {
				const at = timings ? formatPrayerTime(timings[key], timeFormat24h, timeOffset, lang) : "";
				showNativeNotification(
					pt.notifications.preTitle(name),
					pt.notifications.preBody(name, PRE_ALERT_MINUTES, at)
				).catch(() => {});
			}

			if (kind === "exact" && policy.sound) startAthanAudio(key);
		},
		[timings, timeFormat24h, timeOffset, startAthanAudio]
	);

	/** Each alert is delivered once per day, even across restarts and remounts. */
	const deliverOnce = useCallback(
		(alert: DueAlert) => {
			if (firedRef.current.includes(alert.id)) return;
			firedRef.current = rememberFired(firedRef.current, alert.id);
			localStorage.setItem(STORAGE_KEY_FIRED, JSON.stringify(firedRef.current));
			deliver(alert.kind, alert.key);
		},
		[deliver]
	);

	// Hydrate prayer settings from backend settings.json once on mount.
	useEffect(() => {
		let cancelled = false;
		invoke<Record<string, unknown>>("load_settings")
			.then((settings) => {
				if (cancelled || !settings) return;
				const has = (k: string) =>
					Object.prototype.hasOwnProperty.call(settings, k) &&
					settings[k] !== null &&
					settings[k] !== undefined;

				if (has("helium-prayer-enabled")) {
					const v = settings["helium-prayer-enabled"];
					setEnabled(v !== false && v !== "false");
				}
				if (has("helium-prayer-location-mode")) {
					setLocationMode(settings["helium-prayer-location-mode"] === "manual" ? "manual" : "auto");
				}
				if (has("helium-prayer-city")) {
					setCity(String(settings["helium-prayer-city"]));
				}
				if (has("helium-prayer-country")) {
					setCountry(String(settings["helium-prayer-country"]));
				}
				if (has("helium-prayer-lat") || has("bloom-prayer-lat")) {
					const rawLat = settings["helium-prayer-lat"] ?? settings["bloom-prayer-lat"];
					const parsedLat = parseOptionalCoord(rawLat);
					setLatitude(parsedLat);
					if (parsedLat !== null) localStorage.setItem("helium-prayer-lat", String(parsedLat));
				}
				if (has("helium-prayer-lon") || has("bloom-prayer-lon")) {
					const rawLon = settings["helium-prayer-lon"] ?? settings["bloom-prayer-lon"];
					const parsedLon = parseOptionalCoord(rawLon);
					setLongitude(parsedLon);
					if (parsedLon !== null) localStorage.setItem("helium-prayer-lon", String(parsedLon));
				}
				if (has("helium-prayer-method")) {
					const m = String(settings["helium-prayer-method"]).trim();
					if (m) setMethod(m);
				}
				if (has("helium-prayer-time-offset")) {
					const off = parseInt(String(settings["helium-prayer-time-offset"]), 10);
					if (!isNaN(off)) setTimeOffset(off);
				}
				if (has("helium-prayer-alert-type")) {
					setAlertType(String(settings["helium-prayer-alert-type"]));
				}
				if (has("helium-prayer-pre-alert")) {
					const v = settings["helium-prayer-pre-alert"];
					setPreAlertEnabled(v !== false && v !== "false");
				}
				if (has("helium-time-format-24h")) {
					const v = settings["helium-time-format-24h"];
					setTimeFormat24h(v === true || v === "true");
				}
			})
			.catch(() => {})
			.finally(() => {
				if (!cancelled) setHydrated(true);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	// --- fetching (owner only) --------------------------------------------

	const fetchTimings = useCallback(
		async (options?: { force?: boolean; reDetect?: boolean; placeOverride?: Place }) => {
			if (!enabled) return;
			const seq = ++requestSeqRef.current;
			setLoading(true);
			setLoadingPhase(options?.placeOverride ? "fetching" : "locating");
			setError(null);
			try {
				const place =
					options?.placeOverride ??
					(await resolvePlace(locationMode, city, country, {
						forceGps: options?.reDetect,
						forceRefresh: options?.force || options?.reDetect,
						savedLat: latitude,
						savedLon: longitude
					}));
				if (seq !== requestSeqRef.current) return;

				if (!place) {
					setError("location");
					return;
				}
				setResolvedPlace(place);
				localStorage.setItem(STORAGE_KEY_PLACE, JSON.stringify(place));

				if (
					typeof place.latitude === "number" &&
					typeof place.longitude === "number" &&
					isValidLatLon(place.latitude, place.longitude)
				) {
					setLatitude(place.latitude);
					setLongitude(place.longitude);
					localStorage.setItem("helium-prayer-lat", String(place.latitude));
					localStorage.setItem("helium-prayer-lon", String(place.longitude));
				}

				const requestKey = cacheKeyFor({
					date: new Date(),
					locationMode,
					city: place.city ?? city,
					country: place.country ?? country,
					latitude: place.latitude ?? latitude,
					longitude: place.longitude ?? longitude,
					method
				});

				setLoadingPhase("fetching");

				let rawJson: unknown;
				try {
					rawJson = await invoke<unknown>("fetch_prayer_timings", {
						latitude: isValidLatLon(place.latitude, place.longitude) ? place.latitude : null,
						longitude: isValidLatLon(place.latitude, place.longitude) ? place.longitude : null,
						city: place.city ?? null,
						country: place.country ?? null,
						method
					});
				} catch {
					rawJson = await fetchJson(buildTimingsUrl(place, method));
				}
				if (seq !== requestSeqRef.current) return;

				const parsed = parseTimingsResponse(rawJson);
				if (!parsed) {
					setError("invalid");
					return;
				}
				setTimings(parsed.timings);
				setHijri(parsed.hijri);
				setCachedKey(requestKey);
				localStorage.setItem(STORAGE_KEY_TIMINGS, JSON.stringify(parsed.timings));
				localStorage.setItem(STORAGE_KEY_DATE, new Date().toDateString());
				localStorage.setItem(STORAGE_KEY_CACHE_KEY, requestKey);
				if (parsed.hijri) localStorage.setItem(STORAGE_KEY_HIJRI, JSON.stringify(parsed.hijri));
			} catch (err) {
				if (seq !== requestSeqRef.current) return;
				console.error("Prayer times request failed:", err);
				setError("network");
			} finally {
				if (seq === requestSeqRef.current) {
					setLoading(false);
					setLoadingPhase("idle");
				}
			}
		},
		[enabled, locationMode, city, country, method, latitude, longitude]
	);

	// Fetch when there is nothing cached for this day, place and method (after hydration).
	useEffect(() => {
		if (!owner || !enabled || !hydrated) return;
		if (timings && cachedKey === wantedKey) return;
		void fetchTimings();
	}, [owner, enabled, hydrated, timings, cachedKey, wantedKey, fetchTimings]);

	// Try again later after a failure.
	useEffect(() => {
		if (!owner || !error || !hydrated) return;
		const timer = setTimeout(() => void fetchTimings(), RETRY_AFTER_ERROR_MS);
		return () => clearTimeout(timer);
	}, [owner, error, hydrated, fetchTimings]);

	// Instant refresh triggered from Settings window.
	useEffect(() => {
		if (!owner) return;
		const unlisten = listen<PrayerRefreshPayload | boolean>(EVT_PRAYER_REFRESH, (event) => {
			const payload = event.payload;
			if (payload && typeof payload === "object") {
				if (
					typeof payload.latitude === "number" &&
					typeof payload.longitude === "number" &&
					isValidLatLon(payload.latitude, payload.longitude)
				) {
					const label =
						payload.label ||
						[payload.city, payload.country].filter(Boolean).join(" · ") ||
						`${payload.latitude.toFixed(2)}°, ${payload.longitude.toFixed(2)}°`;
					void fetchTimings({
						force: true,
						placeOverride: {
							latitude: payload.latitude,
							longitude: payload.longitude,
							city: payload.city,
							country: payload.country,
							label
						}
					});
					return;
				}
				void fetchTimings({
					force: payload.force !== false,
					reDetect: payload.reDetect === true
				});
				return;
			}
			void fetchTimings({ force: true, reDetect: payload === true });
		});
		return () => {
			unlisten.then((fn) => fn()).catch(() => {});
		};
	}, [owner, fetchTimings]);

	// --- settings ----------------------------------------------------------

	useSettingsSync({
		"helium-prayer-enabled": (val) => setEnabled(val !== false && val !== "false"),
		"helium-prayer-location-mode": (val) => setLocationMode(val === "manual" ? "manual" : "auto"),
		"helium-prayer-city": (val) => setCity(typeof val === "string" ? val : ""),
		"helium-prayer-country": (val) => setCountry(typeof val === "string" ? val : ""),
		"helium-prayer-lat": (val) => setLatitude(parseOptionalCoord(val)),
		"helium-prayer-lon": (val) => setLongitude(parseOptionalCoord(val)),
		"helium-prayer-method": (val) =>
			setMethod(val != null && String(val).trim() !== "" ? String(val) : "5"),
		"helium-prayer-time-offset": (val) => setTimeOffset(typeof val === "number" ? val : parseInt(String(val), 10) || 0),
		"helium-prayer-alert-type": (val) => setAlertType(typeof val === "string" ? val : "sound_notification"),
		"helium-prayer-pre-alert": (val) => setPreAlertEnabled(val !== false && val !== "false"),
		"helium-time-format-24h": (val) => setTimeFormat24h(val === true || val === "true")
	});

	// Changes made in another window, including fresh times fetched by the owner.
	useEffect(() => {
		const handler = () => {
			setEnabled(readBool("helium-prayer-enabled", true));
			setLocationMode(localStorage.getItem("helium-prayer-location-mode") === "manual" ? "manual" : "auto");
			setCity(localStorage.getItem("helium-prayer-city") || "");
			setCountry(localStorage.getItem("helium-prayer-country") || "");
			const latVal = localStorage.getItem("helium-prayer-lat") || localStorage.getItem("bloom-prayer-lat");
			const lonVal = localStorage.getItem("helium-prayer-lon") || localStorage.getItem("bloom-prayer-lon");
			setLatitude(latVal ? parseFloat(latVal) : null);
			setLongitude(lonVal ? parseFloat(lonVal) : null);
			setResolvedPlace(readJson<Place>(STORAGE_KEY_PLACE));
			setMethod(localStorage.getItem("helium-prayer-method") || "5");
			const offset = localStorage.getItem("helium-prayer-time-offset");
			setTimeOffset(offset ? parseInt(offset, 10) || 0 : 0);
			setAlertType(localStorage.getItem("helium-prayer-alert-type") || "sound_notification");
			setPreAlertEnabled(readBool("helium-prayer-pre-alert", true));
			setTimeFormat24h(localStorage.getItem("helium-time-format-24h") === "true");
			if (!owner) {
				setTimings(readJson(STORAGE_KEY_TIMINGS));
				setHijri(readJson(STORAGE_KEY_HIJRI));
				setCachedKey(localStorage.getItem(STORAGE_KEY_CACHE_KEY));
			}
		};
		window.addEventListener("storage", handler);
		return () => window.removeEventListener("storage", handler);
	}, [owner]);

	// --- clock -------------------------------------------------------------

	// The owner checks alerts every second. State only changes when the prayer
	// changes, so this does not re-render the app each second.
	useEffect(() => {
		if (!timings) {
			setActivePrayer(null);
			setNextPrayerKey(null);
			return;
		}
		const tick = () => {
			const now = new Date();
			setToday((prev) => (prev.toDateString() === now.toDateString() ? prev : now));

			const state = computePrayerState(now, timings, timeOffset);
			setActivePrayer(state?.active ?? null);
			setNextPrayerKey(state?.next ?? null);

			const previous = lastTickRef.current;
			lastTickRef.current = now;
			if (owner && enabled && previous) {
				for (const alert of dueAlerts(previous, now, timings, timeOffset, preAlertEnabled)) {
					deliverOnce(alert);
				}
			}
		};
		tick();
		const id = setInterval(tick, 1000);
		return () => clearInterval(id);
	}, [timings, timeOffset, preAlertEnabled, owner, enabled, deliverOnce]);

	// --- events ------------------------------------------------------------

	// Every window shows the banner and the playing state the owner announces.
	useEffect(() => {
		let hideTimer: ReturnType<typeof setTimeout> | undefined;
		const subscriptions = [
			listen<BannerPayload>(EVT_BANNER, (event) => {
				const { key, name, variant } = event.payload;
				setAthanPrayerKey(key);
				setAthanPrayerName(name);
				setAthanVariant(variant);
				setAthanBannerVisible(true);
				clearTimeout(hideTimer);
				if (variant === "reminder") {
					hideTimer = setTimeout(() => setAthanBannerVisible(false), REMINDER_VISIBLE_MS);
				}
			}),
			listen<{ playing: boolean }>(EVT_STATE, (event) => setIsPlayingAthan(event.payload.playing))
		];
		return () => {
			clearTimeout(hideTimer);
			subscriptions.forEach((s) => s.then((unlisten) => unlisten()).catch(() => {}));
		};
	}, []);

	// Only the owner reacts to stop and test requests, so nothing plays twice.
	useEffect(() => {
		if (!owner) return;
		const subscriptions = [
			listen(EVT_STOP, () => stopAudio()),
			listen<TestPayload>(EVT_TEST_ATHAN, (event) => deliver("exact", event.payload?.prayerKey || "Asr")),
			listen<TestPayload>(EVT_TEST_NOTIFICATION, (event) => deliver("pre", event.payload?.prayerKey || "Asr"))
		];
		return () => {
			subscriptions.forEach((s) => s.then((unlisten) => unlisten()).catch(() => {}));
		};
	}, [owner, stopAudio, deliver]);

	return {
		enabled,
		locationMode,
		city,
		country,
		latitude,
		longitude,
		resolvedPlace,
		method,
		timeOffset,
		alertType,
		preAlertEnabled,
		timeFormat24h,
		timings,
		hijri,
		activePrayer,
		nextPrayerKey,
		isPlayingAthan,
		athanPrayerName,
		athanPrayerKey,
		athanVariant,
		athanBannerVisible,
		setAthanBannerVisible,
		loading,
		loadingPhase,
		error,
		stale,
		stopAthan,
		fetchTimings,
		previewAthanSound,
		previewingSoundId
	};
}

export type PrayerTimesState = ReturnType<typeof usePrayerTimes>;

/** Settings window: ask the owner to play the full athan alert. */
export function triggerTestAthan(prayerKey: PrayerKey = "Asr") {
	emit(EVT_TEST_ATHAN, { prayerKey } satisfies TestPayload).catch(() => {});
}

/** Settings window: stop an active athan test/playback in the owner window. */
export function stopTestAthan() {
	emit(EVT_STOP).catch(() => {});
}

/** Settings window: ask the owner to show the 15-minute reminder (no sound). */
export function triggerTestNotification(prayerKey: PrayerKey = "Asr") {
	emit(EVT_TEST_NOTIFICATION, { prayerKey } satisfies TestPayload).catch(() => {});
}