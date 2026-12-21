/**
 * Professional multi-tier location resolution service.
 * - Uses native Rust IPC commands (`reqwest` with rustls) to avoid WebView CORS/throttling issues.
 * - Multi-tiered fallback:
 *   1. GPS (when explicitly requested via `allowGps: true`) + reverse geocoding for city/country.
 *   2. Concurrent multi-provider IP geolocation (`ipwho.is` + `get.geojs.io`, fallback `freeipapi.com`).
 *   3. OS IANA TimeZone -> offline built-in city database -> Open-Meteo geocoding.
 *   4. Last known cached location.
 */

import { invoke } from "@tauri-apps/api/core";
import { findBuiltInCity } from "./prayerLocations";

export interface GeoLocationResult {
	latitude: number;
	longitude: number;
	city?: string;
	country?: string;
	region?: string;
	label: string;
	source: "ip" | "gps" | "timezone" | "cache" | "manual";
	timezone?: string;
}

export interface CitySearchOption {
	name: string;
	country?: string;
	region?: string;
	latitude: number;
	longitude: number;
	timezone?: string;
	label: string;
}

const STORAGE_KEY_CACHED_LOC = "helium-last-resolved-location";
export const LOCATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GPS_TIMEOUT_MS = 12_000;
const GPS_MAX_AGE_MS = 300_000;

export interface DetectLocationOptions {
	allowGps?: boolean;
	forceRefresh?: boolean;
	timeoutMs?: number;
	language?: "en" | "ar";
}

interface CachedLocationRecord extends GeoLocationResult {
	updatedAt?: number;
}

let inflightAutoDetect: Promise<GeoLocationResult | null> | null = null;

function isValidCoord(lat: unknown, lon: unknown): lat is number {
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

function normalizeSource(source: string | undefined): GeoLocationResult["source"] {
	if (source === "gps" || source === "timezone" || source === "cache" || source === "manual") {
		return source;
	}
	return "ip";
}

function normalizeResult(raw: Partial<GeoLocationResult> & { latitude?: number; longitude?: number }): GeoLocationResult | null {
	if (!isValidCoord(raw.latitude, raw.longitude)) return null;
	const latitude = raw.latitude as number;
	const longitude = raw.longitude as number;
	const city = raw.city?.trim() || undefined;
	const country = raw.country?.trim() || undefined;
	const region = raw.region?.trim() || undefined;
	const label =
		raw.label?.trim() ||
		[city, country].filter(Boolean).join(" · ") ||
		`${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`;
	return {
		latitude,
		longitude,
		city,
		country,
		region,
		label,
		source: normalizeSource(raw.source),
		timezone: raw.timezone?.trim() || undefined
	};
}

/**
 * Resolves the device location automatically using fast, reliable multi-tier methods.
 */
export async function detectLocation(
	options?: DetectLocationOptions
): Promise<GeoLocationResult | null> {
	const forceRefresh = options?.forceRefresh === true;
	const allowGps = options?.allowGps === true && forceRefresh;

	if (!forceRefresh) {
		const fresh = getFreshCachedLocation();
		if (fresh) return fresh;
		if (inflightAutoDetect) return inflightAutoDetect;
	}

	const run = resolveLocationFresh({ ...options, allowGps });
	if (!forceRefresh) {
		inflightAutoDetect = run;
		try {
			return await run;
		} finally {
			inflightAutoDetect = null;
		}
	}
	return run;
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetch(url, {
			signal: controller.signal,
			headers: { Accept: "application/json" }
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return await res.json();
	} finally {
		clearTimeout(timer);
	}
}

async function detectIpViaRustOrFetch(timeoutMs: number): Promise<GeoLocationResult | null> {
	// Prefer native Rust multi-provider concurrent lookup.
	try {
		const raw = await invoke<GeoLocationResult>("detect_location_auto");
		const normalized = normalizeResult(raw);
		if (normalized) return normalized;
	} catch {
		// Fallback to direct browser fetch below (e.g. dev/test environments without Tauri IPC).
	}

	// Browser fallback: ipwho.is -> get.geojs.io -> freeipapi.com
	try {
		const data = (await fetchJsonWithTimeout("https://ipwho.is/", timeoutMs)) as Record<string, unknown>;
		if (data?.success !== false && isValidCoord(data?.latitude, data?.longitude)) {
			const tz =
				typeof data.timezone === "object" && data.timezone !== null
					? String((data.timezone as { id?: unknown }).id ?? "")
					: undefined;
			return normalizeResult({
				latitude: data.latitude as number,
				longitude: data.longitude as number,
				city: typeof data.city === "string" ? data.city : undefined,
				country: typeof data.country === "string" ? data.country : undefined,
				region: typeof data.region === "string" ? data.region : undefined,
				timezone: tz,
				source: "ip"
			});
		}
	} catch {}

	try {
		const data = (await fetchJsonWithTimeout("https://get.geojs.io/v1/ip/geo.json", timeoutMs)) as Record<string, unknown>;
		const lat = Number(data?.latitude);
		const lon = Number(data?.longitude);
		if (isValidCoord(lat, lon)) {
			return normalizeResult({
				latitude: lat,
				longitude: lon,
				city: typeof data.city === "string" ? data.city : undefined,
				country: typeof data.country === "string" ? data.country : undefined,
				region: typeof data.region === "string" ? data.region : undefined,
				timezone: typeof data.timezone === "string" ? data.timezone : undefined,
				source: "ip"
			});
		}
	} catch {}

	try {
		const data = (await fetchJsonWithTimeout("https://freeipapi.com/api/json", timeoutMs)) as Record<string, unknown>;
		if (isValidCoord(data?.latitude, data?.longitude)) {
			return normalizeResult({
				latitude: data.latitude as number,
				longitude: data.longitude as number,
				city: typeof data.cityName === "string" ? data.cityName : undefined,
				country: typeof data.countryName === "string" ? data.countryName : undefined,
				region: typeof data.regionName === "string" ? data.regionName : undefined,
				source: "ip"
			});
		}
	} catch {}

	return null;
}

async function resolveGpsLocation(
	timeoutMs: number,
	language: "en" | "ar"
): Promise<GeoLocationResult | null> {
	if (typeof navigator === "undefined" || !("geolocation" in navigator)) return null;

	const coords = await new Promise<{ latitude: number; longitude: number } | null>((resolve) => {
		let settled = false;
		const finish = (value: { latitude: number; longitude: number } | null) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(value);
		};
		const timer = setTimeout(() => finish(null), timeoutMs);
		try {
			navigator.geolocation.getCurrentPosition(
				(pos) => {
					const { latitude, longitude } = pos.coords;
					finish(isValidCoord(latitude, longitude) ? { latitude, longitude } : null);
				},
				() => finish(null),
				{
					enableHighAccuracy: false,
					timeout: timeoutMs,
					maximumAge: GPS_MAX_AGE_MS
				}
			);
		} catch {
			finish(null);
		}
	});

	if (!coords) return null;

	// Reverse geocode via Rust IPC to obtain real city & country names.
	try {
		const resolved = await invoke<GeoLocationResult>("reverse_geocode_coords", {
			latitude: coords.latitude,
			longitude: coords.longitude,
			language
		});
		const normalized = normalizeResult({ ...resolved, source: "gps" });
		if (normalized) return normalized;
	} catch {
		// Graceful fallback to coordinates-only if reverse geocoding IPC is unavailable.
	}

	return {
		latitude: coords.latitude,
		longitude: coords.longitude,
		label: `${coords.latitude.toFixed(2)}°, ${coords.longitude.toFixed(2)}°`,
		source: "gps"
	};
}

async function resolveLocationFresh(
	options?: DetectLocationOptions
): Promise<GeoLocationResult | null> {
	const ipTimeout = options?.timeoutMs ?? 4500;
	const language: "en" | "ar" = options?.language === "ar" ? "ar" : "en";

	// 1. Try GPS if explicitly requested (generous 12s timeout so users can accept permission prompt)
	if (options?.allowGps) {
		try {
			const gpsResult = await resolveGpsLocation(GPS_TIMEOUT_MS, language);
			if (gpsResult) {
				cacheLocation(gpsResult);
				return gpsResult;
			}
		} catch {}
	}

	// 2. Concurrent multi-provider IP geolocation via native Rust backend (with browser fallback)
	const ipResult = await detectIpViaRustOrFetch(ipTimeout);
	if (ipResult) {
		cacheLocation(ipResult);
		return ipResult;
	}

	// 3. Fallback: OS System IANA TimeZone -> offline city DB -> Open-Meteo geocoding
	try {
		const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (tz && tz.includes("/")) {
			const cityCandidate = tz.split("/").pop()?.replace(/_/g, " ");
			if (cityCandidate) {
				const offline = findBuiltInCity(cityCandidate);
				if (offline) {
					const tzLoc: GeoLocationResult = {
						latitude: offline.city.lat,
						longitude: offline.city.lon,
						city: offline.city.name,
						country: offline.country.country,
						label: `${offline.city.name} · ${offline.country.country}`,
						source: "timezone",
						timezone: tz
					};
					cacheLocation(tzLoc);
					return tzLoc;
				}
				const geocoded = await geocodeCity(cityCandidate, language);
				if (geocoded) {
					geocoded.source = "timezone";
					geocoded.timezone = geocoded.timezone || tz;
					cacheLocation(geocoded);
					return geocoded;
				}
			}
		}
	} catch {}

	// 4. Fallback: Last known successfully cached location
	const cached = getCachedLocation();
	if (cached) return cached;

	return null;
}

/**
 * Searches cities worldwide in English or Arabic using native Rust IPC (with browser fallback).
 */
export async function searchCities(
	query: string,
	language: "en" | "ar" = "en",
	count = 6
): Promise<CitySearchOption[]> {
	const trimmed = query.trim();
	if (!trimmed) return [];

	try {
		const res = await invoke<CitySearchOption[]>("search_cities", {
			query: trimmed,
			language,
			count
		});
		if (Array.isArray(res)) return res;
	} catch {
		// Browser fallback below.
	}

	try {
		const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=${Math.min(10, Math.max(1, count))}&language=${language}&format=json`;
		const data = (await fetchJsonWithTimeout(url, 4500)) as { results?: Array<Record<string, unknown>> };
		const results = Array.isArray(data?.results) ? data.results : [];
		return results
			.filter((top) => isValidCoord(top.latitude, top.longitude) && typeof top.name === "string")
			.map((top) => {
				const name = String(top.name);
				const country = typeof top.country === "string" ? top.country : undefined;
				const region = typeof top.admin1 === "string" ? top.admin1 : undefined;
				const parts = [name];
				if (region && region.toLowerCase() !== name.toLowerCase()) parts.push(region);
				if (country) parts.push(country);
				return {
					name,
					country,
					region,
					latitude: top.latitude as number,
					longitude: top.longitude as number,
					timezone: typeof top.timezone === "string" ? top.timezone : undefined,
					label: parts.join(" · ")
				};
			});
	} catch {
		return [];
	}
}

/**
 * Geocodes a city or place name into coordinates.
 * Checks the offline built-in database first for instant resolution, then queries Open-Meteo.
 */
export async function geocodeCity(
	query: string,
	language: "en" | "ar" = "en"
): Promise<GeoLocationResult | null> {
	const trimmed = query?.trim();
	if (!trimmed) return null;

	const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
	const builtIn = findBuiltInCity(parts[0] || trimmed, parts[1]);
	if (builtIn) {
		const city = language === "ar" ? builtIn.city.nameAr : builtIn.city.name;
		const country = language === "ar" ? builtIn.country.countryAr : builtIn.country.country;
		return {
			latitude: builtIn.city.lat,
			longitude: builtIn.city.lon,
			city: builtIn.city.name,
			country: builtIn.country.country,
			label: `${city} · ${country}`,
			source: "manual"
		};
	}

	const hits = await searchCities(parts[0] || trimmed, language, 1);
	const top = hits[0];
	if (!top) return null;

	return {
		latitude: top.latitude,
		longitude: top.longitude,
		city: top.name,
		country: top.country,
		region: top.region,
		label: [top.name, top.country].filter(Boolean).join(" · ") || top.label,
		source: "manual",
		timezone: top.timezone
	};
}

export function cacheLocation(loc: GeoLocationResult) {
	try {
		const record: CachedLocationRecord = { ...loc, updatedAt: Date.now() };
		localStorage.setItem(STORAGE_KEY_CACHED_LOC, JSON.stringify(record));
	} catch {}
}

export function getFreshCachedLocation(
	maxAgeMs = LOCATION_CACHE_TTL_MS
): GeoLocationResult | null {
	try {
		const raw = localStorage.getItem(STORAGE_KEY_CACHED_LOC);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as CachedLocationRecord;
		if (
			isValidCoord(parsed?.latitude, parsed?.longitude) &&
			typeof parsed?.updatedAt === "number" &&
			Date.now() - parsed.updatedAt < maxAgeMs
		) {
			return {
				latitude: parsed.latitude,
				longitude: parsed.longitude,
				city: parsed.city,
				country: parsed.country,
				region: parsed.region,
				label: parsed.label,
				source: "cache",
				timezone: parsed.timezone
			};
		}
	} catch {}
	return null;
}

export function getCachedLocation(): GeoLocationResult | null {
	try {
		const raw = localStorage.getItem(STORAGE_KEY_CACHED_LOC);
		if (!raw) return null;
		const parsed = JSON.parse(raw);
		if (isValidCoord(parsed?.latitude, parsed?.longitude)) {
			return { ...parsed, source: "cache" };
		}
	} catch {}
	return null;
}
