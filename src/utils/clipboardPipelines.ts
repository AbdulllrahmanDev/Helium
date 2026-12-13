const TRACKING_PARAM_PREFIXES = ["utm_"];
const TRACKING_PARAMS = new Set([
	"fbclid",
	"gclid",
	"yclid",
	"mc_cid",
	"mc_eid",
	"ref",
	"ref_src",
	"si",
	"igshid"
]);

export function cleanTrackingUrl(text: string): string | null {
	const trimmed = text.trim();
	if (!/^https?:\/\//i.test(trimmed)) return null;
	try {
		const url = new URL(trimmed);
		let removed = false;
		for (const key of Array.from(url.searchParams.keys())) {
			const lower = key.toLowerCase();
			if (
				TRACKING_PARAMS.has(lower) ||
				TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix))
			) {
				url.searchParams.delete(key);
				removed = true;
			}
		}
		return removed ? url.toString() : null;
	} catch {
		return null;
	}
}

export function formatJsonText(text: string): string | null {
	const trimmed = text.trim();
	if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
	try {
		const parsed = JSON.parse(trimmed);
		const formatted = JSON.stringify(parsed, null, 2);
		return formatted !== trimmed ? formatted : null;
	} catch {
		return null;
	}
}

export function normalizeWhitespace(text: string): string | null {
	const cleaned = text
		.replace(/\r\n/g, "\n")
		.split("\n")
		.map((line) => line.replace(/[ \t]+/g, " ").trim())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	if (!cleaned || cleaned === text) return null;
	return cleaned;
}
