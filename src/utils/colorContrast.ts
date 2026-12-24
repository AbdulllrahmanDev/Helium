export type Rgb = [number, number, number];

export function toRgb(hex: string): Rgb {
	let h = hex.replace("#", "");
	if (h.length === 3) h = [...h].map((c) => c + c).join("");
	return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0) as Rgb;
}

export function luminance(rgb: Rgb): number {
	const [r, g, b] = rgb.map((v) => {
		const c = v / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
	const [hi, lo] = [luminance(toRgb(a)), luminance(toRgb(b))].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** Dark ink or white, whichever reads better on the given color. */
export function inkOn(color: string): string {
	return contrastRatio(color, "#0D1220") >= contrastRatio(color, "#FFFFFF") ? "#0D1220" : "#FFFFFF";
}

/** Lightens or darkens an accent just enough for controls to stand out on the background. */
export function visibleAccent(accent: string, background: string, min = 3): string {
	const target = luminance(toRgb(background)) > 0.18 ? 0 : 255;
	const base = toRgb(accent);
	for (let step = 0; step <= 10; step++) {
		const hex = `#${base
			.map((v) => Math.round(v + ((target - v) * step) / 10).toString(16).padStart(2, "0"))
			.join("")}`;
		if (contrastRatio(hex, background) >= min) return hex;
	}
	return target ? "#ffffff" : "#000000";
}
